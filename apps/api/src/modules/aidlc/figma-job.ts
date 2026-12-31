/**
 * Bringing a project's design in Figma up to date after a merge (PRD Figma section, an existing app; rancangan-figma.md,
 * step 4). Its own job after the engine's step: it never holds up or undoes a merge, and says nothing in the run's log,
 * since the run may have ended. What happens is in `aidlc_designs`: a row waits (`pending`), is drawn, and ends `done`,
 * `skipped` (the merge changed no screen, or Figma or its agent was off then) or `failed` with a reason; only a person tries a failed one again, as each try
 * costs money.
 *
 * One design at a time per project, since two would write one file: the queue's key is the project, and a session lock is
 * held for the whole drawing. Whoever holds that lock knows a row still `running` was left by a worker that died. The
 * kill switches, an archived space, Figma turned off and the UI/UX Designer turned off (in the project or by an Admin
 * everywhere) hold a waiting design back and stop the one being drawn. It takes
 * none of the two agent slots, so it never makes a run wait. Figma's file key, its answers and the calls stay out of the
 * server's log.
 */
import { DESIGN_LIMITS, DESIGN_OFF, designKeys, type DesignBasis, type DesignCall, type DesignCheck, type DesignScreen, keptVersionName } from "@starterkit/shared/aidlc/figma";
import { ARTIFACTS, runDir } from "@starterkit/shared/aidlc/events";
import type { AgentSetting } from "@starterkit/shared/aidlc/model";
import type { RunState } from "@starterkit/shared/aidlc/run";
import { and, asc, desc, eq, exists, gt, gte, inArray, isNull, ne, or } from "drizzle-orm";
import { mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { aidlcFigmaPlan, aidlcLive } from "../../kernel/config";
import type { db, InTx, Tx } from "../../kernel/db";
import { enqueue, type JobHandler, QUEUES } from "../../kernel/jobs";
import { trySessionLock } from "../../kernel/locks";
import { log } from "../../kernel/log";
import { isSpaceArchived, spaces as spaceTable, withSpace } from "../spaces";
import { recordActivity } from "../audit";
import type { Ctx } from "../auth";
import { approvedDesign, designBegun, designerOn, designsRoot, mergedAs, mergeOf, pictureFile, planDesign, planRound } from "./designs";
import { gitEnv, SAFE_GIT } from "./new-project-check";
import { orgPoliciesOf } from "./org-policy";
import { refuse } from "./refuse";
import { resolveRepo } from "./repos";
import { aidlcDecisions as dec, aidlcDesignPictures as pic, aidlcDesigns as g, aidlcProjects as p, aidlcRuns as r } from "./schema";
import { APP_ROOT, deployHome, inSpace, manager, orgKilled, reposRoot, runRow } from "./service";
import { AFTER_MERGE, SWEEP_DAYS } from "./source-push";

type Spent = { cost: number; ms: number; costLowerBound: boolean };
/** The engine's side, handed over by the worker (the only file that imports it); tests pass agents that call nothing. */
export interface FigmaTools {
  /** A clean copy of the project at `sha`, apart from its working folder, and its removal. */
  checkout: (repo: string, dir: string, sha: string) => Promise<void>;
  release: (repo: string, dir: string) => Promise<void>;
  screens: (j: { setting?: AgentSetting; dir: string; files: string[]; planned?: string; brief: string; known: DesignScreen[]; signal: AbortSignal }) => Promise<Spent & ({ ok: true; screens: DesignScreen[] } | { ok: false; reason: string })>;
  /** What it costs is told call by call (`onCall`). */
  draw: (j: {
    /** What the UI/UX Designer thinks with, as the run's own version of the rules has it (PRD 19.7). */
    setting?: AgentSetting; dir: string; runDir: string; outDir: string; project: string; file: { key: string } | { planKey: string; name: string }; screens: DesignScreen[]; brief: string;
    basis: DesignBasis; onCall: (call: DesignCall) => Promise<void>; version: { now: string; before: string | null }; frames?: Record<string, string>; notInCode?: string[]; onFile: (key: string) => Promise<void>; signal: AbortSignal;
  }) => Promise<
    | { ok: true; pictures: { key: string; file: string; nodeId: string; width: number; height: number }[]; check: DesignCheck; notInCode: string[] }
    | { ok: false; reason: string; frames?: Record<string, string>; notInCode?: string[] }
  >;
}
export type FigmaDeps = { tools: FigmaTools; live?: boolean; plan?: string; signal?: AbortSignal; pollMs?: number };
type Design = typeof g.$inferSelect;

const Data = z.object({ spaceId: z.uuid(), projectId: z.uuid() });
const POLL_MS = 5_000;
const at = (spaceId: string) => ({ spaceIds: [spaceId], userId: null });

/**
 * Where a design made before its plan's approval stands: `draw` while the plan waits for it, `hold` while its run is
 * parked there, `gone` once the plan was changed, decided or ended. One drawn after a merge has no such wait.
 */
async function planWaits(tx: InTx, d: Pick<Design, "basis" | "round" | "runId">): Promise<"draw" | "hold" | "gone"> {
  if (d.basis !== "design") return "draw";
  const [run] = d.runId ? await tx.select({ record: r.record }).from(r).where(eq(r.id, d.runId)) : [];
  const x = run && (run.record as { run: RunState }).run;
  if (!x || x.designRound !== d.round) return "gone";
  return planRound(x) === d.round ? "draw" : x.stage === "parked" && x.from === "g1" ? "hold" : "gone";
}

/** Whether Figma work may go on in this project now: on, its agent on, and nothing stopped it. */
async function mayDraw(tx: InTx, spaceId: string, projectId: string): Promise<boolean> {
  const [x] = await tx.select({ figma: p.figma, agentRoles: p.agentRoles, killedAt: p.killedAt }).from(p).where(and(eq(p.spaceId, spaceId), eq(p.id, projectId)));
  return x?.figma === "on" && !x.killedAt && (await designerOn(tx, x)) && !(await orgKilled(tx)) && !(await isSpaceArchived(tx, spaceId));
}

/**
 * A merged run sent while the project worked with Figma gets its one row, and its project's job, in one transaction. With
 * Figma or its agent off by now the row only says so (`skipped`, "off"): turning it on again must not draw, and pay for,
 * every merge made meanwhile. Returns whether a design was asked for.
 */
export async function designAfterMerge(on: Tx, spaceId: string, runId: string): Promise<boolean> {
  return withSpace(at(spaceId), async (tx) => {
    const [run] = await tx.select().from(r).where(and(eq(r.spaceId, spaceId), eq(r.id, runId))).for("update");
    if (!run?.figma || run.source === "recorded" || !mergeOf((run.record as { run: RunState }).run)) return false;
    const [x] = await tx.select({ figma: p.figma, agentRoles: p.agentRoles }).from(p).where(eq(p.id, run.projectId));
    // The design approved with the plan stands for the app built from it; one of an earlier plan, or never finished, does not.
    const approved = await approvedDesign(tx, spaceId, runId);
    const [had] = await tx.select({ id: g.id }).from(g).where(and(eq(g.spaceId, spaceId), eq(g.runId, runId), or(eq(g.basis, "app"), approved ? eq(g.id, approved) : undefined))).limit(1);
    if (!x || had) return false;
    const row = { id: Bun.randomUUIDv7(), spaceId, projectId: run.projectId, runId, screens: [] };
    if (x.figma !== "on" || !(await designerOn(tx, x))) {
      const now = new Date();
      await tx.insert(g).values({ ...row, state: "skipped", reason: DESIGN_OFF, startedAt: now, finishedAt: now });
      return false;
    }
    await tx.insert(g).values({ ...row, attempts: 1 });
    await enqueue(QUEUES.aidlcFigma, { spaceId, projectId: run.projectId }, { key: run.projectId, tx });
    return true;
  }, on);
}

/**
 * A new app's plan that waits for its approval gets the drawing of its design (step 6), once per round: the approval needs
 * its pictures. With Figma or its agent off nothing is asked for, and the plan does not wait. Returns whether one was asked.
 */
export async function designBeforePlan(on: Tx, spaceId: string, runId: string): Promise<boolean> {
  return withSpace(at(spaceId), async (tx) => {
    const [run] = await tx.select().from(r).where(and(eq(r.spaceId, spaceId), eq(r.id, runId))).for("update");
    const waits = run && run.source !== "recorded" ? await planDesign(tx, run) : null;
    if (!run || !waits || waits.design) return false;
    await tx.insert(g).values({ id: Bun.randomUUIDv7(), spaceId, projectId: run.projectId, runId, screens: [], basis: "design", round: planRound((run.record as { run: RunState }).run)!, attempts: 1 });
    await enqueue(QUEUES.aidlcFigma, { spaceId, projectId: run.projectId }, { key: run.projectId, tx });
    return true;
  }, on);
}

/**
 * The minute's sweep: a plan that waits for its design (its worker stopped before asking, or Figma was turned on since), a
 * recent merge whose worker stopped before its design was asked for (also while Figma is off, so it is written down as not
 * drawn), and every project with a design that waits (a kill switch was on) or was left half way. One queued job per project, so asking again is free.
 */
export async function designSweep(on: Tx, now: () => number = Date.now): Promise<void> {
  const ids = (await on.select({ id: spaceTable.id }).from(spaceTable).where(ne(spaceTable.status, "archived"))).map((x) => x.id);
  if (!ids.length) return;
  const scope = { spaceIds: ids, userId: null };
  const due = await withSpace(scope, (tx) => tx.select({ id: r.id, spaceId: r.spaceId, projectId: r.projectId }).from(r)
    .leftJoin(g, and(eq(g.spaceId, r.spaceId), eq(g.runId, r.id), or(eq(g.basis, "app"), exists(tx.select({ id: dec.id }).from(dec).where(and(eq(dec.spaceId, r.spaceId), eq(dec.runId, r.id), eq(dec.designId, g.id)))))))
    .where(and(inArray(r.spaceId, ids), eq(r.figma, true), isNull(g.id), inArray(r.stage, [...AFTER_MERGE]), gte(r.updatedAt, new Date(now() - SWEEP_DAYS * 86_400_000)))).orderBy(r.updatedAt), on);
  const asked = new Set<string>();
  for (const x of due) if (await designAfterMerge(on, x.spaceId, x.id)) asked.add(x.projectId);
  const plans = await withSpace(scope, (tx) => tx.select({ id: r.id, spaceId: r.spaceId, projectId: r.projectId }).from(r).where(and(inArray(r.spaceId, ids), eq(r.figma, true), eq(r.stage, "g1"))).orderBy(r.updatedAt), on);
  for (const x of plans) if (await designBeforePlan(on, x.spaceId, x.id)) asked.add(x.projectId);
  const waiting = await withSpace(scope, (tx) => tx.selectDistinct({ spaceId: g.spaceId, projectId: g.projectId }).from(g).where(and(inArray(g.spaceId, ids), inArray(g.state, ["pending", "running"]))), on);
  for (const x of waiting) if (!asked.has(x.projectId)) await enqueue(QUEUES.aidlcFigma, x, { key: x.projectId });
}

/**
 * Try again (the Product Owner's, `aidlc.manage`, since it costs money): a new design for a run whose newest one failed.
 * It keeps the screens already read, and the frames already drawn when only their pictures were missing, unless another
 * design of the project came after: that one may have used the same page of the file.
 */
export function designAgain(ctx: Ctx, runId: string) {
  return inSpace(ctx, async (tx) => {
    const actor = await manager(tx, ctx);
    const run = await runRow(tx, ctx.space!.id, runId);
    // The run's row is held, as a merge's own design holds it: two presses make one design.
    await tx.select({ id: r.id }).from(r).where(eq(r.id, run.id)).for("update");
    const mine = and(eq(g.spaceId, run.spaceId), eq(g.projectId, run.projectId));
    const [last] = await tx.select().from(g).where(and(mine, eq(g.runId, run.id))).orderBy(desc(g.createdAt), desc(g.id)).limit(1);
    if (last?.state === "pending" || last?.state === "running") throw refuse("invalid_state", "refusal.designGoing");
    if (last?.state !== "failed") throw refuse("invalid_state", "refusal.designNotFailed");
    const [x] = await tx.select({ figma: p.figma, agentRoles: p.agentRoles }).from(p).where(eq(p.id, run.projectId));
    if (x?.figma !== "on") throw refuse("invalid_state", "refusal.designFigmaOff");
    if (!(await designerOn(tx, x))) throw refuse("invalid_state", "refusal.designAgentOff");
    if ((await planWaits(tx, last)) !== "draw") throw refuse("invalid_state", "refusal.designPassed");
    // Not itself: the database's time is finer than the one read here, so its own row would count as later.
    const later = await tx.select({ state: g.state, calls: g.calls }).from(g).where(and(mine, ne(g.id, last.id), gt(g.createdAt, last.createdAt)));
    const reused = later.some((y) => y.state === "pending" || y.state === "running" || designBegun(y.calls));
    await tx.insert(g).values({
      id: Bun.randomUUIDv7(), spaceId: run.spaceId, projectId: run.projectId, runId: run.id, basis: last.basis, round: last.round, screens: last.screens, attempts: last.attempts + 1, requestedBy: ctx.user.id,
      ...(reused ? {} : { frames: last.frames, notInCode: last.notInCode, commit: last.frames ? last.commit : null }),
    });
    await recordActivity(tx, actor, { action: "aidlc.run_design", target: { type: "aidlc_run", id: run.id, label: `#${run.number} ${run.title}` }, after: { attempt: last.attempts + 1 } });
    await enqueue(QUEUES.aidlcFigma, { spaceId: run.spaceId, projectId: run.projectId }, { key: run.projectId, tx });
  });
}

/** Git reading the project's folder; its words never reach a log. */
async function git(dir: string, ...a: string[]): Promise<string | null> {
  const c = Bun.spawn(["git", ...SAFE_GIT, ...a], { cwd: dir, windowsHide: true, env: gitEnv(), stdin: "ignore", stdout: "pipe", stderr: "ignore", timeout: 60_000 });
  const [out, exit] = await Promise.all([new Response(c.stdout).text(), c.exited]);
  return exit === 0 ? out : null;
}
/** The run's own merge commit, by what the engine wrote when it made it, and the files it changed. */
async function mergedFiles(repo: string, run: RunState): Promise<{ sha: string; files: string[] } | null> {
  const short = mergedAs(run);
  const sha = short && (await git(repo, "rev-parse", "--verify", "--quiet", `${short}^{commit}`))?.trim();
  const files = sha ? await git(repo, "diff", "--name-only", "-z", `${sha}^1`, sha) : null;
  return sha && files !== null ? { sha, files: files.split("\0").filter(Boolean) } : null;
}
/** The first design is v1.0.0, each later one the next patch (docs/standards/figma-versioning.md). */
export function nextVersion(done: readonly string[]): { now: string; before: string | null } {
  const last = done.map((v) => v.split(".").map(Number) as [number, number, number]).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).at(-1);
  return last ? { now: `${last[0]}.${last[1]}.${last[2] + 1}`, before: last.join(".") } : { now: "1.0.0", before: null };
}

/**
 * One job (`aidlc.figma`): the project's oldest waiting design. Returns how it ended, or null when there is none to draw
 * now. A failure of the work itself is the row's, never the job's, so pg-boss never spends money on its own.
 */
export async function drawNext(on: typeof db, data: unknown, deps: FigmaDeps): Promise<"done" | "skipped" | "failed" | null> {
  const { spaceId, projectId } = Data.parse(data);
  const held = await trySessionLock(on.$client, "aidlcDesign", projectId, async () => {
    const mine = and(eq(g.spaceId, spaceId), eq(g.projectId, projectId));
    await withSpace(at(spaceId), (tx) => tx.update(g).set({ state: "failed", reason: "interrupted", costLowerBound: true, finishedAt: new Date() }).where(and(mine, eq(g.state, "running"))), on);
    if (!(deps.live ?? aidlcLive())) return null;
    const next = await withSpace(at(spaceId), async (tx) => {
      // Closed also while nothing may be drawn: a design whose plan moved on is not waiting for anything.
      const may = await mayDraw(tx, spaceId, projectId);
      let d: Design | undefined;
      for (const x of await tx.select().from(g).where(and(mine, eq(g.state, "pending"))).orderBy(asc(g.createdAt), asc(g.id)).for("update")) {
        const waits = await planWaits(tx, x), now = new Date();
        if (waits === "draw" && may) { d = x; break; }
        if (waits === "gone") await tx.update(g).set({ state: "skipped", startedAt: now, finishedAt: now }).where(eq(g.id, x.id));
      }
      if (!d) return null;
      const [row] = await tx.update(g).set({ state: "running", startedAt: new Date() }).where(eq(g.id, d.id)).returning();
      return row!;
    }, on);
    if (!next) return null;
    const out = await drawOne(on, next, deps);
    const [more] = await withSpace(at(spaceId), (tx) => tx.select({ id: g.id }).from(g).where(and(mine, eq(g.state, "pending"))).limit(1), on);
    if (more) await enqueue(QUEUES.aidlcFigma, { spaceId, projectId }, { key: projectId });
    return out;
  });
  // Held: another worker draws for this project. The minute's sweep comes back for what waits.
  return held.held ? held.value : null;
}

async function drawOne(on: typeof db, d: Design, deps: FigmaDeps): Promise<"done" | "skipped" | "failed"> {
  const scope = at(d.spaceId), folder = path.join(designsRoot(), d.spaceId, d.id);
  const calls: DesignCall[] = [], cut = { any: false };
  const total = (k: "cost" | "ms") => calls.reduce((n, c) => n + c[k], 0);
  // Only while this job still owns the row: one marked as left behind, or deleted, takes nothing more.
  const save = (tx: InTx, x: Partial<Design>) => tx.update(g).set({ ...x, calls, costUsd: total("cost"), ms: Math.round(total("ms")), costLowerBound: cut.any || calls.some((c) => c.costLowerBound) }).where(and(eq(g.id, d.id), eq(g.state, "running"))).returning({ id: g.id });
  const end = async (state: "skipped" | "failed", x: Partial<Design> = {}) => {
    rmSync(folder, { recursive: true, force: true });
    await withSpace(scope, (tx) => save(tx, { state, finishedAt: new Date(), ...x }), on);
    if (x.reason) log.warn({ design: d.id, reason: x.reason }, "aidlc: a design in Figma was not updated");
    return state;
  };
  const stop = new AbortController(), signal = deps.signal ? AbortSignal.any([deps.signal, stop.signal]) : stop.signal;
  const watch = setInterval(() => {
    void withSpace(scope, async (tx) => (await mayDraw(tx, d.spaceId, d.projectId)) && (await planWaits(tx, d)) === "draw", on).then((ok) => { if (!ok) stop.abort(); }, () => { /* read again next time */ });
  }, deps.pollMs ?? POLL_MS);
  let called = false, copy: { repo: string; dir: string } | null = null;
  try {
    const x = await withSpace(scope, async (tx) => {
      const [project] = await tx.select().from(p).where(eq(p.id, d.projectId));
      const [run] = d.runId ? await tx.select().from(r).where(eq(r.id, d.runId)) : [];
      const done = await tx.select({ version: g.version, screens: g.screens }).from(g).where(and(eq(g.spaceId, d.spaceId), eq(g.projectId, d.projectId), eq(g.state, "done"))).orderBy(desc(g.createdAt), desc(g.id));
      if (!project || !run) return null;
      const version = (run.record as { run: RunState }).run.policyVersion;
      return { project, run, done, setting: (await orgPoliciesOf(tx, [version]))(version)?.agentModels.Designer };
    }, on);
    const repo = x && resolveRepo(x.project.repoPath, reposRoot(), APP_ROOT);
    const state = x && (x.run.record as { run: RunState }).run;
    const planned = d.basis === "design";
    const merge = repo && !("problem" in repo) && state && !planned ? await mergedFiles(repo.path, state) : null;
    // Before its code a design lies on the run's own branch, as the UI/UX Designer left it with the plan.
    const made = repo && !("problem" in repo) && x && planned ? (await git(repo.path, "rev-parse", "--verify", "--quiet", `refs/heads/aidlc/run-${x.run.number}^{commit}`))?.trim() : null;
    if (!x || !state || !repo || "problem" in repo || !(merge || made)) return await end("failed", { reason: planned ? "noDesign" : "noMerge" });
    const think = x.setting ? { setting: x.setting } : {};
    // Before anything that costs money: a new file needs the plan to make it in.
    const plan = deps.plan ?? aidlcFigmaPlan(), key = x.project.figmaFileKey;
    if (!key && !plan) return await end("failed", { reason: "noPlan" });

    copy = { repo: repo.path, dir: path.join(deployHome(d.projectId), "design") };
    const frames = key ? (d.frames as Record<string, string> | null) : null;
    // Frames taken again show the commit they were drawn from. Drawn anew on a second try: later merges may have been drawn
    // meanwhile, so the app as it is now, never the file back to an older look.
    const sha = frames && d.commit ? d.commit : made ?? (d.attempts > 1 ? (await git(repo.path, "rev-parse", "--verify", "--quiet", "refs/heads/main"))?.trim() || merge!.sha : merge!.sha);
    await deps.tools.checkout(copy.repo, copy.dir, sha);
    await withSpace(scope, (tx) => save(tx, { commit: sha }), on);
    const brief = `${state.title}\n\n${state.text}`;
    // A second try keeps the list the first one read.
    let screens = d.screens as DesignScreen[];
    if (!screens.length) {
      const known = new Map<string, DesignScreen>();
      for (const one of x.done.flatMap((y) => y.screens as DesignScreen[])) if (!known.has(one.id)) known.set(one.id, one);
      called = true;
      const read = await deps.tools.screens({ ...think, dir: copy.dir, files: merge?.files ?? [], ...(planned ? { planned: `${runDir(x.run.number)}${ARTIFACTS.design}` } : {}), brief, known: [...known.values()], signal });
      calls.push({ step: "screens", cost: read.cost, ms: read.ms, costLowerBound: read.costLowerBound });
      called = false;
      if (!read.ok) return await end("failed", { reason: read.reason });
      if (!read.screens.length) return await (planned ? end("failed", { reason: "noDesign" }) : end("skipped"));
      screens = read.screens;
      await withSpace(scope, (tx) => save(tx, { screens }), on);
    }
    const version = nextVersion(x.done.map((y) => y.version!)), outDir = path.join(folder, "new");
    called = true;
    const out = await deps.tools.draw({
      ...think, dir: copy.dir, runDir: runDir(x.run.number), outDir, project: x.project.name, file: key ? { key } : { planKey: plan!, name: x.project.name }, screens, brief, basis: d.basis as DesignBasis, version, signal,
      ...(frames ? { frames, notInCode: d.notInCode ?? [] } : {}),
      // Kept call by call: a worker that dies half way still leaves what was spent, and the name of the version to go back to.
      onCall: async (c) => { calls.push(c); await withSpace(scope, (tx) => save(tx, c.step === "version" ? { keptVersion: keptVersionName(version.now) } : {}), on); },
      onFile: async (made) => { await withSpace(scope, (tx) => tx.update(p).set({ figmaFileKey: made }).where(and(eq(p.id, d.projectId), isNull(p.figmaFileKey))), on); },
    });
    called = false;
    if (!out.ok) return await end("failed", { reason: out.reason, frames: out.frames ?? null, notInCode: out.notInCode ?? null });
    const order = designKeys(screens);
    const rows = out.pictures.map((y) => {
      const file = path.join(outDir, y.file), bytes = readFileSync(file), id = Bun.randomUUIDv7();
      const row = { id, spaceId: d.spaceId, designId: d.id, position: order.indexOf(y.key), key: y.key, size: bytes.length, sha256: new Bun.CryptoHasher("sha256").update(bytes).digest("hex"), width: y.width, height: y.height };
      mkdirSync(folder, { recursive: true });
      renameSync(file, pictureFile(row));
      return row;
    });
    if (rows.length !== order.length || rows.some((y) => y.position < 0 || y.size > DESIGN_LIMITS.bytes)) return await end("failed", { reason: "pictures" });
    rmSync(outDir, { recursive: true, force: true });
    const kept = await withSpace(scope, async (tx) => {
      const [still] = await tx.select({ id: g.id }).from(g).where(and(eq(g.id, d.id), eq(g.state, "running"))).for("update");
      if (!still) return false;
      await tx.insert(pic).values(rows);
      return (await save(tx, { state: "done", version: version.now, checked: out.check, frames: Object.fromEntries(out.pictures.map((y) => [y.key, y.nodeId])), notInCode: out.notInCode, finishedAt: new Date() })).length > 0;
    }, on);
    if (kept) return "done";
    rmSync(folder, { recursive: true, force: true });
    return "failed";
  } catch (e) {
    // A call that ended this way never said what it cost.
    if (called) cut.any = true;
    log.error({ design: d.id, error: e instanceof Error ? e.name : "unknown" }, "aidlc: a design in Figma failed");
    return await end("failed", { reason: "failed" });
  } finally {
    clearInterval(watch);
    if (copy) await deps.tools.release(copy.repo, copy.dir).catch(() => { /* made again, clean, by the next design */ });
  }
}

export const figmaHandlers = (on: typeof db, tools: FigmaTools): Record<typeof QUEUES.aidlcFigma, JobHandler> => ({
  [QUEUES.aidlcFigma]: async (job) => { await drawNext(on, job.data, { tools, ...(job.signal ? { signal: job.signal } : {}) }); },
});
