/**
 * Sending an approved merge back to the project's source (F-A5, PRD 0.74, design option B, 23 Dec 2026). A project copied
 * from a folder on this computer or from GitHub gets main sent back after each merge; Start empty and projects made
 * before New project have no source and send nothing. The engine is untouched: this job runs after the engine's step,
 * under the run's session lock, and writes one line in the run's log (`pushEntry`), which is also its done marker.
 *
 * To GitHub nothing goes by itself (Alvien, 29 Dec 2026): the job after the merge only asks, "push or hold", and a person's
 * Push or Hold on the run's page queues the job that does it. A folder on this computer still gets its merge at once.
 *
 * Never forced: the source's main is fetched first. The run's own merge commit already there is recorded as reached
 * (a crash between the push and its line, or a later run's send that took it along) and nothing is sent; a source that
 * has commits this project's main doesn't is "moved"; a folder with uncommitted changes is "dirty". Otherwise the commit
 * checked, never whatever main is by then, goes to the source's main without --force. GitHub only with the server's
 * AIDLC_GITHUB_PUSH on, on this machine's sign-in for SIGN_IN_OWNER only, never a prompt. Git's output never reaches a
 * log or a screen: each outcome is a fixed sentence.
 */
import { BRAND } from "@starterkit/shared/brand";
import { mayPushAgain, needsPush, PROJECT_SETTINGS, pushEntry, pushOutcome, type PushAsked, type PushKey, SEND_DAYS, settingsAskedAgain, takeEntry, type TakeKey } from "@starterkit/shared/aidlc/source-push";
import { recordWith, StaleWrite } from "@starterkit/shared/aidlc/store";
import { and, eq, gte, inArray, isNotNull, or } from "drizzle-orm";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { aidlcGithubPush } from "../../kernel/config";
import { db, type InTx, type Tx } from "../../kernel/db";
import { notFound } from "../../kernel/errors";
import { enqueue, type JobHandler, QUEUES } from "../../kernel/jobs";
import { trySessionLock } from "../../kernel/locks";
import { recordActivity } from "../audit";
import type { Ctx } from "../auth";
import { spaces as spaceTable, withSpace } from "../spaces";
import { gitEnv, SAFE_GIT, SIGN_IN_OWNER, type Source } from "./new-project-check";
import { STARTER_MESSAGE } from "./new-project-setup";
import { refuse } from "./refuse";
import { resolveRepo } from "./repos";
import { aidlcProjects as p, aidlcRuns as r } from "./schema";
import { APP_ROOT, inSpace, manager, reposRoot } from "./service";
import { PgRunStore } from "./store";
import { runChanged } from "./stream";

const GIT_MS = 120_000;
/** One deadline for a whole send or take, under the job's expiry (900 s), so a retry never runs beside it (review M3). */
const BUDGET_MS = 10 * 60_000;
/** A job that finds the run held by the engine's step comes back this much later instead of failing (review I1). */
const BUSY_MS = 15_000;
/** A take holds the engine's merge lock, which others treat as stale after 10 minutes. */
const TAKE_MS = 5 * 60_000;
const SOURCE_REF = "refs/aidlc/source-main";
const IDENTITY = ["-c", "user.name=aidlc-orchestrator", "-c", "user.email=orchestrator@aidlc.local"];
const ORCHESTRATOR = "aidlc-orchestrator";
const Data = z.object({ spaceId: z.uuid(), runId: z.uuid(), again: z.boolean().optional(), hold: z.string().max(200).optional(), asked: z.number().optional(), busy: z.number().int().min(0).optional() });
/** Busy comebacks before a job gives up waiting (10 minutes); the minute's sweep queues the send again later (review 9). */
const BUSY_TRIES = 40;

export type PushDeps = {
  /** The server's GitHub switch; read from AIDLC_GITHUB_PUSH unless a test sets it. */
  githubPush?: boolean;
  now?: () => number;
  /** Test hooks: after the commit to send is chosen, and before each try to write the line. */
  afterCheck?: () => Promise<void>;
  beforeWrite?: () => Promise<void>;
};

export type Target = { kind: "folder"; path: string; shown: string } | { kind: "github"; url: string; owner: string; shown: string };
/** Where a project's merges go: the folder or GitHub repository it was copied from; nothing for Start empty. */
export function targetOf(setup: unknown): Target | null {
  const s = setup as Source | null;
  if (s?.kind === "folder") return { kind: "folder", path: s.path, shown: s.path };
  // An empty GitHub repository too: its first send has nothing to compare with (`emptyThere`).
  if (s?.kind === "github") return { kind: "github", url: s.url, owner: s.owner, shown: s.url };
  return null;
}
/** GitHub owners compare without letter case (review I5). */
const signedIn = (t: Target) => t.kind === "github" && t.owner.toLowerCase() === SIGN_IN_OWNER.toLowerCase();

type Git = (cwd: string, args: string[], t?: Target | null, env?: Record<string, string>) => Promise<{ ok: boolean; out: string }>;
/** Git calls that all end by one deadline, with the setup's safe settings and no prompt; their output stays here. */
function gitUntil(until: number): Git {
  return async (cwd, args, t = null, env = {}) => {
    const left = Math.min(GIT_MS, until - Date.now());
    if (left <= 0) return { ok: false, out: "" };
    // The machine's GitHub sign-in only for the one owner it may use (PRD 0.74); an empty helper clears every other one.
    const helper = t && signedIn(t) ? [] : ["-c", "credential.helper="];
    const proto: Record<string, string> = t ? { GIT_ALLOW_PROTOCOL: t.kind === "folder" ? "file" : "https" } : {};
    const p = Bun.spawn(["git", ...SAFE_GIT, ...IDENTITY, ...helper, ...args], { cwd, windowsHide: true, env: gitEnv({ ...proto, ...env }), stdin: "ignore", stdout: "pipe", stderr: "ignore", timeout: left });
    const done = Promise.all([new Response(p.stdout).text(), p.exited]).then(([out, exit]) => ({ ok: exit === 0, out: out.trim() }));
    return Promise.race([done, Bun.sleep(left + 1_000).then(() => { p.kill(); return { ok: false, out: "" }; })]);
  };
}
const remoteOf = (t: Target) => (t.kind === "folder" ? t.path : t.url);
/** The source's main, fetched into a private ref of the project's folder; null when it can't be read. */
async function fetchTheirs(git: Git, dir: string, t: Target): Promise<string | null> {
  if (t.kind === "folder" && !existsSync(path.join(t.path, ".git"))) return null;
  const f = await git(dir, ["fetch", "-q", "--no-tags", "--no-recurse-submodules", "--no-write-fetch-head", "--", remoteOf(t), `+refs/heads/main:${SOURCE_REF}`], t);
  return f.ok ? (await git(dir, ["rev-parse", "--verify", "--quiet", SOURCE_REF])).out || null : null;
}
/**
 * The source folder's work: tracked changes before a send (`untracked` false), and after a refusal untracked files too,
 * which updateInstead refuses when they'd be overwritten (review I4). A status that fails counts as changes (review M1).
 * The source's own config is read by status; hooks and the file-system monitor stay off (SAFE_GIT).
 */
async function folderBusy(git: Git, t: Target, untracked: boolean): Promise<boolean> {
  if (t.kind !== "folder") return false;
  const s = await git(t.path, ["--no-optional-locks", `--git-dir=${path.join(t.path, ".git")}`, `--work-tree=${t.path}`, "status", "--porcelain", `--untracked-files=${untracked ? "normal" : "no"}`]);
  return !s.ok || s.out !== "";
}

/** What happened to the source; `sha` the commit sent or found there. */
async function send(dir: string, number: number, t: Target, deps: PushDeps, onlyOwn = false): Promise<{ key: PushKey; sha?: string }> {
  const git = gitUntil(Date.now() + BUDGET_MS);
  const isAncestor = async (a: string, b: string) => (await git(dir, ["merge-base", "--is-ancestor", a, b])).ok;
  // Without the machine's sign-in a GitHub repository of another owner never takes a send: say so, try nothing (review I5).
  if (t.kind === "github" && !signedIn(t)) return { key: "noAccess" };
  // The run's own merge commit, by the subject the engine gives it; main's head when it can't be found.
  const own = (await git(dir, ["log", "-1", "--format=%H", `--grep=^Merge run ${number}: `, "refs/heads/main"])).out || null;
  const theirs = await fetchTheirs(git, dir, t);
  // An empty GitHub repository has no main yet: everything is new there (review M2: read, and no main in the answer).
  const heads = theirs === null && t.kind === "github" ? await git(dir, ["ls-remote", "--heads", "--", t.url], t) : null;
  const emptyThere = !!heads?.ok && !/\trefs\/heads\/main$/m.test(heads.out);
  if (theirs === null && !emptyThere) return { key: "unreachable" };
  if (theirs && own && (await isAncestor(own, theirs))) return { key: "reached", sha: own };
  // The newest run's merge on main, never main's head: a take's own merge on top of it was never checked by a run, and
  // waits for the next run's merge, which is built and checked on it (review 1).
  // Pushed by a person: up to the merge they pushed, so a later request still waiting for its own answer stays here.
  const sha = onlyOwn && own ? own : (await git(dir, ["log", "-1", "--first-parent", "--format=%H", "-E", "--grep=^Merge run [0-9]+: ", "refs/heads/main"])).out;
  if (!sha) return { key: "unreachable" };
  if (theirs && !(await isAncestor(theirs, sha))) return { key: "moved" };
  if (await folderBusy(git, t, false)) return { key: "dirty" };
  await deps.afterCheck?.();
  if ((await git(dir, ["push", "-q", "--no-verify", "--", remoteOf(t), `${sha}:refs/heads/main`], t)).ok) return { key: "sent", sha };
  // Refused: read the source again to say why (or that the commit got there after all).
  const now = await fetchTheirs(git, dir, t);
  if (now && own && (await isAncestor(own, now))) return { key: "reached", sha: own };
  if (now && !(await isAncestor(now, sha))) return { key: "moved" };
  return { key: (await folderBusy(git, t, true)) ? "dirty" : "unreachable" };
}

const slash = (p: string) => p.replaceAll("\\", "/");
/** The project's own folder as a person types it in a shell: quoted when it has a space. */
const copyShown = (dir: string) => (/\s/.test(dir) ? `"${slash(dir)}"` : slash(dir));

type Log = Parameters<typeof needsPush>[0];
/** The merge needs its job: no outcome yet, or GitHub's switch was off when it was merged and is on now, so it is asked. */
const dueNow = (log: Log, t: Target, on: boolean) => needsPush(log) || (on && signedIn(t) && pushOutcome(log)?.key === "githubOff");

/**
 * One job (`aidlc.push`): the run's merge to its project's source, once. Returns the outcome written, or null when there
 * is nothing to do (no source, no merge, already sent; `again`, a person's Push, only after an outcome that
 * didn't reach the source; `hold`, the name of who held it, only while it is asked). `asked`: the press it does, by its time;
 * once that one is done, with a line or with nothing left to do, a second job for it does nothing.
 */
export async function pushToSource(on: typeof db, data: unknown, deps: PushDeps = {}): Promise<PushKey | null> {
  const { spaceId, runId, again, hold, asked, busy = 0 } = Data.parse(data);
  const at = { spaceIds: [spaceId], userId: null };
  const found = await withSpace(at, async (tx) => {
    const [run] = await tx.select().from(r).where(and(eq(r.spaceId, spaceId), eq(r.id, runId)));
    const [project] = run ? await tx.select().from(p).where(eq(p.id, run.projectId)) : [];
    return run && project ? { run, project } : null;
  }, on);
  if (!found) return null;
  const { run, project } = found;
  const t = targetOf(project.setupSource);
  if (!t) return null;
  const store = new PgRunStore({ spaceId, projectId: project.id, on });
  const github = t.kind === "github" && (deps.githubPush ?? aidlcGithubPush());
  const due = (log: Log) => (hold ? pushOutcome(log)?.key === "asking" : again ? mayPushAgain(log) : dueNow(log, t, github));
  /** The press is done: no page shows it as under way any more. An automatic job never clears a person's press. */
  const done = async (tx: InTx) => {
    if (!again && !hold) return;
    const [x] = await tx.update(r).set({ pushAsked: null }).where(and(eq(r.id, runId), isNotNull(r.pushAsked))).returning({ seq: r.seq });
    if (x) await runChanged(tx, spaceId, runId, x.seq);
  };
  const nothing = async () => { await withSpace(at, done, on); return null; };
  const held = await trySessionLock(on.$client, "aidlcRun", runId, async () => {
    if (asked !== undefined) {
      const [now] = await withSpace(at, (tx) => tx.select({ pushAsked: r.pushAsked }).from(r).where(eq(r.id, runId)), on);
      if (now?.pushAsked?.at !== asked) return null;
    }
    const rec = await store.load(run.number);
    if (!rec || !due(rec.run.log)) return nothing();
    let out: { key: PushKey; sha?: string };
    const repo = resolveRepo(project.repoPath, reposRoot(), APP_ROOT);
    if (hold) out = { key: "held" };
    else if (t.kind === "github" && !github) out = { key: "githubOff" };
    // The project's folder is gone: nothing to send from. Said once, so the sweep stops coming back (review I3).
    else if ("problem" in repo) out = { key: "noCopy" };
    else if (github && signedIn(t) && !again) out = { key: "asking" };
    else out = await send(repo.path, run.number, t, deps, github);
    const vars = { source: t.shown, app: BRAND.name, owner: SIGN_IN_OWNER, ...(hold ? { who: hold } : {}), copy: "problem" in repo ? "" : copyShown(repo.path), ...(out.sha ? { sha: out.sha.slice(0, 7) } : {}) };
    // The log has a sequence check: an engine save meanwhile means read again and write the line on the new log. The
    // push itself is never repeated here.
    for (let i = 0; i < 5; i++) {
      await deps.beforeWrite?.();
      const now = await store.load(run.number);
      // Another job wrote this merge's line meanwhile: nothing more to write.
      if (!now || !due(now.run.log)) return nothing();
      const next = recordWith(now, { ...now.run, log: [...now.run.log, pushEntry(out.key, vars, (deps.now ?? Date.now)(), out.sha)] });
      try {
        await withSpace(at, async (tx) => {
          await new PgRunStore({ spaceId, projectId: project.id, on: tx }).save(next.record, next.events, now.seq);
          await done(tx);
        }, on);
        return out.key;
      } catch (e) {
        if (!(e instanceof StaleWrite)) throw e;
      }
    }
    throw new Error("The run's log kept changing while its send was written.");
  });
  // The engine's step holds the run: come back shortly, as a new job, so no retry budget is spent waiting (review I1).
  if (!held.held) {
    if (busy < BUSY_TRIES) await enqueue(QUEUES.aidlcPush, { spaceId, runId, busy: busy + 1, ...(again ? { again } : {}), ...(hold ? { hold } : {}), ...(asked !== undefined ? { asked } : {}) }, { key: runId, startAfter: new Date(Date.now() + BUSY_MS) });
    return null;
  }
  return held.value;
}

/** After an engine step: the run's merge needs sending when its project has a source. */
export async function enqueuePushIfDue(spaceId: string, runId: string, log: Parameters<typeof needsPush>[0], setup: unknown): Promise<void> {
  // A few seconds later: the step that merged still holds the run's lock when it calls this.
  if (targetOf(setup) && needsPush(log)) await enqueue(QUEUES.aidlcPush, { spaceId, runId }, { key: runId, startAfter: new Date(Date.now() + 5_000) });
}

/** What the job of a person's press is told. */
const jobOf = (a: PushAsked) => ({ ...(a.what === "hold" ? { hold: a.who } : { again: true }), asked: a.at });

/** How far back the sweep looks: a merge older than this with no line was never this feature's to send (review I2, I3). */
export const SWEEP_DAYS = SEND_DAYS;
export const AFTER_MERGE = ["merged", "staging", "g3", "releasing", "live", "rolledBack", "rejected", "parked", "killed"] as const;
/**
 * The minute's sweep: a recent merge of a project with a source that has no line yet gets its job again (a worker that
 * stopped between the merge and the job, a job that gave up). Read in every space's scope like the setup sweep, since
 * row level security shows nothing outside it (review C1); only runs past a merge that changed in the last SWEEP_DAYS.
 * A person's Push or Hold that is not done gets its job again too, however old the run: its page says it goes on by itself.
 */
export async function pushSweep(on: Tx = db, o: { enqueue?: boolean; now?: () => number; githubPush?: boolean } = {}): Promise<string[]> {
  const ids = (await on.select({ id: spaceTable.id }).from(spaceTable)).map((x) => x.id);
  if (!ids.length) return [];
  const since = new Date((o.now ?? Date.now)() - SWEEP_DAYS * 86_400_000);
  const rows = await withSpace({ spaceIds: ids, userId: null }, async (tx) => {
    const projects = (await tx.select({ id: p.id, setup: p.setupSource }).from(p).where(and(inArray(p.spaceId, ids), isNotNull(p.setupSource)))).flatMap((x) => { const t = targetOf(x.setup); return t ? [{ id: x.id, t }] : []; });
    if (!projects.length) return [];
    const to = new Map(projects.map((x) => [x.id, x.t])), github = o.githubPush ?? aidlcGithubPush();
    const runs = await tx.select({ id: r.id, spaceId: r.spaceId, projectId: r.projectId, record: r.record, pushAsked: r.pushAsked }).from(r)
      .where(and(inArray(r.spaceId, ids), inArray(r.projectId, projects.map((x) => x.id)), or(isNotNull(r.pushAsked), and(inArray(r.stage, [...AFTER_MERGE]), gte(r.updatedAt, since)))));
    return runs.filter((x) => x.pushAsked !== null || dueNow((x.record as { run?: { log?: [] } }).run?.log ?? [], to.get(x.projectId)!, github));
  }, on);
  if (o.enqueue !== false) for (const x of rows) await enqueue(QUEUES.aidlcPush, { spaceId: x.spaceId, runId: x.id, ...(x.pushAsked ? jobOf(x.pushAsked) : {}) }, { key: x.id });
  return rows.map((x) => x.id);
}

/**
 * Push, or send again (the Product Owner's, `aidlc.manage`): only after an outcome that didn't reach the source. `hold`: Hold,
 * only while the run asks. The job writes the outcome, so the two pressed at once end as the first one. The press itself is
 * written here, so everyone's page says it is under way until that outcome is there (Alvien, 29 Dec 2026).
 */
export function pushAgain(ctx: Ctx, id: string, hold = false) {
  return inSpace(ctx, async (tx) => {
    const actor = await manager(tx, ctx);
    const [x] = await tx.select().from(r).where(and(eq(r.spaceId, ctx.space!.id), eq(r.id, id))).for("update");
    if (!x) throw notFound("request");
    if (x.pushAsked) throw refuse("invalid_state", "refusal.pushWaiting");
    const log = (x.record as { run?: { log?: [] } }).run?.log ?? [];
    if (hold ? pushOutcome(log)?.key !== "asking" : !mayPushAgain(log)) throw refuse("invalid_state", "refusal.pushNothing");
    await recordActivity(tx, actor, { action: hold ? "aidlc.run_hold" : "aidlc.run_push", target: { type: "aidlc_run", id: x.id, label: `#${x.number} ${x.title}` }, after: hold ? { held: true } : { again: true } });
    const pushAsked: PushAsked = { what: hold ? "hold" : "push", who: actor.user.name, at: Date.now() };
    // One queued send per run: a second press while one waits is refused in words, never a silent 202 (review M5).
    if (!(await enqueue(QUEUES.aidlcPush, { spaceId: x.spaceId, runId: x.id, ...jobOf(pushAsked) }, { key: x.id, tx }))) {
      throw refuse("invalid_state", "refusal.pushWaiting");
    }
    await tx.update(r).set({ pushAsked }).where(eq(r.id, x.id));
    await runChanged(tx, x.spaceId, x.id, x.seq);
  });
}

export const pushHandlers = (on: typeof db): Record<typeof QUEUES.aidlcPush, JobHandler> => ({
  [QUEUES.aidlcPush]: async (job) => { await pushToSource(on, job.data); },
});

/**
 * Taking the source's changes (design, 23 Dec 2026): before a run's start step and before an approved merge is applied,
 * under the engine's merge lock (`lock`, from the worker), the project's main moves on to the source's main when that is a
 * fast-forward. Never a merge commit, nothing sent. The engine then syncs a run waiting to merge and checks it again.
 * `starter` (a run's start only): when the only commits the source lacks are the app's own starter commit and no run has
 * a branch yet, main restarts from the source's main and the starter is made again on top, or dropped when the source has
 * its own settings now; nothing of a person's is lost and nothing was sent. GitHub only with the switch on. A source that
 * can't be read takes nothing and stops nothing.
 */
export type Taken = { n: number; settings: boolean; sha: string; starter?: "redone" | "dropped" };
export async function takeSource(dir: string, setup: unknown, o: { lock: <T>(f: () => Promise<T>) => Promise<T>; starter: boolean; githubPush?: boolean }): Promise<Taken | null> {
  const t = targetOf(setup);
  if (!t || (t.kind === "github" && !(o.githubPush ?? aidlcGithubPush()))) return null;
  return o.lock(async () => {
    // Counted from the lock, not the wait for it, and well under the lock's 10 minutes before others call it stale (review 6).
    const git = gitUntil(Date.now() + TAKE_MS);
    const isAncestor = async (a: string, b: string) => (await git(dir, ["merge-base", "--is-ancestor", a, b])).ok;
    const theirs = await fetchTheirs(git, dir, t);
    const ours = (await git(dir, ["rev-parse", "--verify", "--quiet", "refs/heads/main"])).out;
    if (!theirs || !ours || theirs === ours || (await isAncestor(theirs, ours))) return null;
    const count = async (from: string, to: string) => Number((await git(dir, ["rev-list", "--count", `${from}..${to}`])).out) || 0;
    const settings = async (from: string, to: string) => !(await git(dir, ["diff", "--quiet", from, to, "--", PROJECT_SETTINGS])).ok;
    /** The starter restart (a run's start only): main again from the source's main, the starter made again or dropped. */
    const restart = async (): Promise<{ next: string; starter: NonNullable<Taken["starter"]> } | null> => {
      if (!o.starter) return null;
      // Only the app's own starter commit(s) are ours alone, and no run has a branch.
      const mine = (await git(dir, ["log", "--format=%an%x1f%s", `${theirs}..${ours}`])).out.split("\n").filter(Boolean);
      const onlyStarter = mine.length > 0 && mine.every((l) => l === `${ORCHESTRATOR}\u001f${STARTER_MESSAGE}`);
      const branches = (await git(dir, ["for-each-ref", "--count=1", "--format=%(refname)", "refs/heads/aidlc/"])).out;
      if (!onlyStarter || branches) return null;
      if ((await git(dir, ["cat-file", "-e", `${theirs}:${PROJECT_SETTINGS}`])).ok) return { next: theirs, starter: "dropped" };
      const blob = (await git(dir, ["rev-parse", "--verify", "--quiet", `${ours}:${PROJECT_SETTINGS}`])).out;
      if (!blob) return null;
      // The starter made again on top of the source's main, through a private index: the folder's files are untouched here.
      const index = { GIT_INDEX_FILE: path.join(dir, ".git", "aidlc-take.index") };
      const tree = (await git(dir, ["read-tree", theirs], null, index)).ok
        && (await git(dir, ["update-index", "--add", "--cacheinfo", `100644,${blob},${PROJECT_SETTINGS}`], null, index)).ok
        ? (await git(dir, ["write-tree"], null, index)).out : "";
      rmSync(index.GIT_INDEX_FILE, { force: true });
      const made = tree ? (await git(dir, ["commit-tree", tree, "-p", theirs, "-m", STARTER_MESSAGE])).out : "";
      return made ? { next: made, starter: "redone" } : null;
    };
    /**
     * Both changed (design, 23 Dec 2026): the source's main merged into the project's with a commit the app makes, ours
     * first, only when git finds no conflict; the source untouched, nothing forced or rewritten. A conflict takes nothing,
     * and the send says "moved" as before. Nothing unchecked reaches the source: a send takes a run's merge, never this
     * commit, and a run is built on the merged main or, waiting to merge, syncs with it and is checked again. The subject
     * names no folder of this computer: it goes to the source's history.
     */
    const mergeIn = async (): Promise<string | null> => {
      const trial = await git(dir, ["merge-tree", "--write-tree", "--no-messages", ours, theirs]);
      const tree = trial.ok ? trial.out.split("\n")[0]!.trim() : "";
      if (!/^[0-9a-f]{40,64}$/.test(tree)) return null;
      return (await git(dir, ["commit-tree", tree, "-p", ours, "-p", theirs, "-m", `Took the source's main into ${BRAND.name}'s copy`])).out || null;
    };
    let next: string, starter: Taken["starter"];
    const ff = await isAncestor(ours, theirs);
    const back = ff ? null : await restart();
    if (ff) next = theirs;
    else if (back) ({ next, starter } = back);
    else {
      const m = await mergeIn();
      if (!m) return null;
      next = m;
    }
    // A run's start makes its branch from main outside this lock: checked again just before main restarts (review 4).
    if (starter && (await git(dir, ["for-each-ref", "--count=1", "--format=%(refname)", "refs/heads/aidlc/"])).out) return null;
    // Only from the main just read: a merge that moved it meanwhile wins, and nothing is taken.
    if (!(await git(dir, ["update-ref", "-m", "aidlc: take the source's main", "refs/heads/main", next, ours])).ok) return null;
    // The folder has main checked out: its files follow, as the engine does after a merge.
    if ((await git(dir, ["symbolic-ref", "-q", "HEAD"])).out === "refs/heads/main") {
      await git(dir, ["update-index", "-q", "--refresh"]);
      await git(dir, ["read-tree", "-m", "-u", ours, next]);
    }
    return { n: await count(ours, theirs), settings: await settings(ours, next), sha: next, ...(starter ? { starter } : {}) };
  });
}

/** The run's line for what was taken, written on its log with the sequence check, read again on a concurrent save. */
export async function noteTaken(store: PgRunStore, number: number, taken: Taken, point: "start" | "merge", setup: unknown, now: number): Promise<void> {
  const t = targetOf(setup);
  if (!t) return;
  const key: TakeKey = taken.starter === "redone" ? "tookStarter" : taken.starter === "dropped" ? "tookTheirs" : point === "merge" && taken.settings ? "tookSettings" : "took";
  for (let i = 0; i < 5; i++) {
    const rec = await store.load(number);
    if (!rec) return;
    const next = recordWith(rec, { ...rec.run, log: [...rec.run.log, takeEntry(key, { source: t.shown, n: String(taken.n), app: BRAND.name }, now, taken.sha)] });
    try {
      await store.save(next.record, next.events, rec.seq);
      return;
    } catch (e) {
      if (!(e instanceof StaleWrite)) throw e;
    }
  }
}

/**
 * Before and after every step of a run waiting on a sync (review 1, 2): when the engine's sync merge brought a change of
 * `.aidlc/project.json` from main, whoever put it there (a take, another run), the final approval is asked again
 * (`settingsAskedAgain`). Read from git each time, so a crash or a throw between the sync and this call loses nothing.
 * A git call that fails counts as changed: asking again is the safe side.
 */
export async function guardSyncedSettings(store: PgRunStore, number: number, dir: string): Promise<void> {
  const rec = await store.load(number);
  const s = rec?.run.synced;
  if (!s || s.overlap.includes(PROJECT_SETTINGS)) return;
  const git = gitUntil(Date.now() + GIT_MS);
  const merges = (await git(dir, ["log", "--merges", "--format=%H %P", `refs/heads/aidlc/run-${number}`])).out.split("\n");
  // The run's own sync: the merge whose second parent is the main it took.
  const sync = merges.map((l) => l.split(" ")).find((x) => x[2] === s.sha)?.[0];
  if (!sync) return;
  if ((await git(dir, ["diff", "--quiet", `${sync}^1`, sync, "--", PROJECT_SETTINGS])).ok) return;
  await askAgainForSettings(store, number);
}

/** Settings taken from main ask the final approval again (`settingsAskedAgain`), written with the sequence check. */
export async function askAgainForSettings(store: PgRunStore, number: number): Promise<void> {
  for (let i = 0; i < 5; i++) {
    const rec = await store.load(number);
    if (!rec) return;
    const next = settingsAskedAgain(rec.run);
    if (next === rec.run) return;
    // The engine's own sync line said nothing of the settings: the record changes, the log keeps its lines.
    try {
      await store.save({ ...rec, run: next }, [], rec.seq);
      return;
    } catch (e) {
      if (!(e instanceof StaleWrite)) throw e;
    }
  }
  // Never left silently: the job's retry asks again (review 1).
  throw new Error("The run kept changing while its final approval was asked again.");
}
