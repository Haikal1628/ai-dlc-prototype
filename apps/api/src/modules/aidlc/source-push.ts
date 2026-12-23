/**
 * Sending an approved merge back to the project's source (F-A5, PRD 0.74, design option B, 23 Dec 2026). A project copied
 * from a folder on this computer or from GitHub gets main sent back after each merge; Start empty and projects made
 * before New project have no source and send nothing. The engine is untouched: this job runs after the engine's step,
 * under the run's session lock, and writes one line in the run's log (`pushEntry`), which is also its done marker.
 *
 * Never forced: the source's main is fetched first. The run's own merge commit already there is recorded as reached
 * (a crash between the push and its line, or a later run's send that took it along) and nothing is sent; a source that
 * has commits this project's main doesn't is "moved"; a folder with uncommitted changes is "dirty". Otherwise the commit
 * checked, never whatever main is by then, goes to the source's main without --force. GitHub only with the server's
 * AIDLC_GITHUB_PUSH on, on this machine's sign-in for SIGN_IN_OWNER only, never a prompt. Git's output never reaches a
 * log or a screen: each outcome is a fixed sentence.
 */
import { BRAND } from "@starterkit/shared/brand";
import { mayPushAgain, needsPush, pushEntry, type PushKey } from "@starterkit/shared/aidlc/source-push";
import { recordWith, StaleWrite } from "@starterkit/shared/aidlc/store";
import { and, eq, inArray } from "drizzle-orm";
import { existsSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { aidlcGithubPush } from "../../kernel/config";
import { db } from "../../kernel/db";
import { ApiError } from "../../kernel/errors";
import { enqueue, type JobHandler, QUEUES } from "../../kernel/jobs";
import { trySessionLock } from "../../kernel/locks";
import { recordActivity } from "../audit";
import type { Ctx } from "../auth";
import { withSpace } from "../spaces";
import { gitEnv, SAFE_GIT, SIGN_IN_OWNER, type Source } from "./new-project-check";
import { resolveRepo } from "./repos";
import { aidlcProjects as p, aidlcRuns as r } from "./schema";
import { APP_ROOT, inSpace, manager, reposRoot } from "./service";
import { PgRunStore } from "./store";

const GIT_MS = 120_000;
const SOURCE_REF = "refs/aidlc/source-main";
const IDENTITY = ["-c", "user.name=aidlc-orchestrator", "-c", "user.email=orchestrator@aidlc.local"];
const Data = z.object({ spaceId: z.uuid(), runId: z.uuid(), again: z.boolean().optional() });

export type PushDeps = {
  /** The server's GitHub switch; read from AIDLC_GITHUB_PUSH unless a test sets it. */
  githubPush?: boolean;
  now?: () => number;
  /** Test hooks: after the commit to send is chosen, and before each try to write the line. */
  afterCheck?: () => Promise<void>;
  beforeWrite?: () => Promise<void>;
};

type Target = { kind: "folder"; path: string; shown: string } | { kind: "github"; url: string; owner: string; shown: string };
/** Where a project's merges go: the folder or GitHub repository it was copied from; nothing for Start empty. */
function targetOf(setup: unknown): Target | null {
  const s = setup as Source | null;
  if (s?.kind === "folder") return { kind: "folder", path: s.path, shown: s.path };
  // An empty GitHub repository too: its first send has nothing to compare with (`emptyThere`).
  if (s?.kind === "github") return { kind: "github", url: s.url, owner: s.owner, shown: s.url };
  return null;
}

/** One git call in the project's folder, with the setup's safe settings, no prompt and a deadline; its output stays here. */
async function git(cwd: string, args: string[], t: Target | null = null): Promise<{ ok: boolean; out: string }> {
  // The machine's GitHub sign-in only for the one owner it may use (PRD 0.74); an empty helper clears every other one.
  const helper = t?.kind === "github" && t.owner === SIGN_IN_OWNER ? [] : ["-c", "credential.helper="];
  const proto: Record<string, string> = t ? { GIT_ALLOW_PROTOCOL: t.kind === "folder" ? "file" : "https" } : {};
  const p = Bun.spawn(["git", ...SAFE_GIT, ...IDENTITY, ...helper, ...args], { cwd, env: gitEnv(proto), stdin: "ignore", stdout: "pipe", stderr: "ignore", timeout: GIT_MS });
  const done = Promise.all([new Response(p.stdout).text(), p.exited]).then(([out, exit]) => ({ ok: exit === 0, out: out.trim() }));
  return Promise.race([done, Bun.sleep(GIT_MS + 1_000).then(() => { p.kill(); return { ok: false, out: "" }; })]);
}
const isAncestor = async (dir: string, a: string, b: string) => (await git(dir, ["merge-base", "--is-ancestor", a, b])).ok;

/** What happened to the source; `sha` the commit sent or found there. */
async function send(dir: string, number: number, t: Target, deps: PushDeps): Promise<{ key: PushKey; sha?: string }> {
  const remote = t.kind === "folder" ? t.path : t.url;
  if (t.kind === "folder" && !existsSync(path.join(t.path, ".git"))) return { key: "unreachable" };
  // The run's own merge commit, by the subject the engine gives it; main's head when it can't be found.
  const own = (await git(dir, ["log", "-1", "--format=%H", `--grep=^Merge run ${number}: `, "refs/heads/main"])).out || null;
  const fetch = () => git(dir, ["fetch", "-q", "--no-tags", "--no-recurse-submodules", "--no-write-fetch-head", "--", remote, `+refs/heads/main:${SOURCE_REF}`], t);
  const there = async (): Promise<string | null> => ((await fetch()).ok ? (await git(dir, ["rev-parse", "--verify", "--quiet", SOURCE_REF])).out || null : null);
  const theirs = await there();
  // An empty GitHub repository has no main yet: everything is new there.
  const emptyThere = theirs === null && t.kind === "github" && (await git(dir, ["ls-remote", "--heads", "--", remote], t)).ok;
  if (theirs === null && !emptyThere) return { key: "unreachable" };
  if (theirs && own && (await isAncestor(dir, own, theirs))) return { key: "reached", sha: own };
  const sha = (await git(dir, ["rev-parse", "--verify", "--quiet", "refs/heads/main"])).out;
  if (!sha) return { key: "unreachable" };
  if (theirs && !(await isAncestor(dir, theirs, sha))) return { key: "moved" };
  const dirty = async () => t.kind === "folder" && (await git(t.path, [`--git-dir=${path.join(t.path, ".git")}`, `--work-tree=${t.path}`, "status", "--porcelain", "--untracked-files=no"])).out !== "";
  if (await dirty()) return { key: "dirty" };
  await deps.afterCheck?.();
  if ((await git(dir, ["push", "-q", "--no-verify", "--", remote, `${sha}:refs/heads/main`], t)).ok) return { key: "sent", sha };
  // Refused: read the source again to say why (or that the commit got there after all).
  const now = await there();
  if (now && own && (await isAncestor(dir, own, now))) return { key: "reached", sha: own };
  if (now && !(await isAncestor(dir, now, sha))) return { key: "moved" };
  return { key: (await dirty()) ? "dirty" : "unreachable" };
}

/**
 * One job (`aidlc.push`): the run's merge to its project's source, once. Returns the outcome written, or null when there
 * is nothing to send (no source, no merge, already sent; `again` only after an outcome that didn't reach the source).
 */
export async function pushToSource(on: typeof db, data: unknown, deps: PushDeps = {}): Promise<PushKey | null> {
  const { spaceId, runId, again } = Data.parse(data);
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
  const due = (log: Parameters<typeof needsPush>[0]) => (again ? mayPushAgain(log) : needsPush(log));
  const held = await trySessionLock(on.$client, "aidlcRun", runId, async () => {
    const rec = await store.load(run.number);
    if (!rec || !due(rec.run.log)) return null;
    let out: { key: PushKey; sha?: string };
    if (t.kind === "github" && !(deps.githubPush ?? aidlcGithubPush())) out = { key: "githubOff" };
    else {
      const repo = resolveRepo(project.repoPath, reposRoot(), APP_ROOT);
      // The project's folder is gone: the run already parks for that elsewhere; nothing to send from.
      if ("problem" in repo) return null;
      out = await send(repo.path, run.number, t, deps);
    }
    const vars = { source: t.shown, app: BRAND.name, ...(out.sha ? { sha: out.sha.slice(0, 7) } : {}) };
    // The log has a sequence check: an engine save meanwhile means read again and write the line on the new log. The
    // push itself is never repeated here.
    for (let i = 0; i < 5; i++) {
      await deps.beforeWrite?.();
      const now = await store.load(run.number);
      // Another job wrote this merge's line meanwhile: nothing more to write.
      if (!now || !due(now.run.log)) return null;
      const next = recordWith(now, { ...now.run, log: [...now.run.log, pushEntry(out.key, vars, (deps.now ?? Date.now)(), out.sha)] });
      try {
        await store.save(next.record, next.events, now.seq);
        return out.key;
      } catch (e) {
        if (!(e instanceof StaleWrite)) throw e;
      }
    }
    throw new Error("The run's log kept changing while its send was written.");
  });
  // Another job holds the run: this one tries again (pg-boss retries a throw); the line is its done marker.
  if (!held.held) throw new Error("Another job is working on this run.");
  return held.value;
}

/** After an engine step: the run's merge needs sending when its project has a source. */
export async function enqueuePushIfDue(spaceId: string, runId: string, log: Parameters<typeof needsPush>[0], setup: unknown): Promise<void> {
  if (targetOf(setup) && needsPush(log)) await enqueue(QUEUES.aidlcPush, { spaceId, runId }, { key: runId });
}

/**
 * The minute's sweep: every merge of a project with a source that has no line yet gets its job again (a worker that
 * stopped between the merge and the job, a job that gave up). Returns the runs found.
 */
export async function pushSweep(on: typeof db, o: { enqueue?: boolean } = {}): Promise<string[]> {
  const rows = await on.transaction(async (tx) => {
    const projects = (await tx.select({ id: p.id, spaceId: p.spaceId, setup: p.setupSource }).from(p)).filter((x) => targetOf(x.setup));
    if (!projects.length) return [];
    const ids = projects.map((x) => x.spaceId);
    return withSpace({ spaceIds: ids, userId: null }, (s) =>
      s.select({ id: r.id, spaceId: r.spaceId, record: r.record }).from(r).where(and(inArray(r.spaceId, ids), inArray(r.projectId, projects.map((x) => x.id)))), tx);
  });
  const due = rows.filter((x) => needsPush(((x.record as { run?: { log?: [] } }).run?.log ?? [])));
  if (o.enqueue !== false) for (const x of due) await enqueue(QUEUES.aidlcPush, { spaceId: x.spaceId, runId: x.id }, { key: x.id });
  return due.map((x) => x.id);
}

/** Send again (the Product Owner's, `aidlc.manage`): only after an outcome that didn't reach the source. */
export function pushAgain(ctx: Ctx, id: string) {
  return inSpace(ctx, async (tx) => {
    const actor = await manager(tx, ctx);
    const [x] = await tx.select().from(r).where(and(eq(r.spaceId, ctx.space!.id), eq(r.id, id)));
    if (!x) throw new ApiError("not_found", "This run doesn't exist.");
    const log = (x.record as { run?: { log?: [] } }).run?.log ?? [];
    if (!mayPushAgain(log)) throw new ApiError("invalid_state", "This run's merge has nothing to send again: it reached its source, or it was never sent.");
    await recordActivity(tx, actor, { action: "aidlc.run_push", target: { type: "aidlc_run", id: x.id, label: `#${x.number} ${x.title}` }, after: { again: true } });
    await enqueue(QUEUES.aidlcPush, { spaceId: x.spaceId, runId: x.id, again: true }, { key: x.id, tx });
  });
}

export const pushHandlers = (on: typeof db): Record<typeof QUEUES.aidlcPush, JobHandler> => ({
  [QUEUES.aidlcPush]: async (job) => { await pushToSource(on, job.data); },
});
