/**
 * The security check itself (PRD 19.9), as a job of its own: it takes none of the agent slots and no turn, so no request of
 * the project waits for it. The engine copies the repository, runs its scanners on the copy, lets the Security Engineer weigh
 * what they found and removes the copy; this keeps the row, the steps and the terminal of the check up to date meanwhile.
 *
 * AI stopped, everywhere or in the project: a check that has not begun waits, one under way goes on without its agent and its
 * report says so. The worker's live switch off, or the Security Engineer turned off by an Admin: the same report, without the agent.
 * A failed check is tried again by a person only, since each costs money. A check deleted meanwhile stops within seconds.
 */
import { and, eq, inArray, isNull, lt, or } from "drizzle-orm";
import { existsSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { z } from "zod";
import type { AgentSetting } from "@starterkit/shared/aidlc/model";
import { FINDING_KINDS } from "@starterkit/shared/aidlc/security-check";
import type { CheckActivity, CheckFailure, CheckLanguage, CheckStep, SecurityReport, StepState } from "@starterkit/shared/aidlc/security-check";
import { aidlcLive } from "../../kernel/config";
import type { db, InTx, Tx } from "../../kernel/db";
import { enqueue, type JobHandler, QUEUES } from "../../kernel/jobs";
import { trySessionLock } from "../../kernel/locks";
import { log } from "../../kernel/log";
import { isSpaceArchived, spaces as spaceTable, withSpace } from "../spaces";
import { ACTIVITY } from "./activity";
import { checkFolder } from "./new-project-check";
import { latestOrgPolicy } from "./org-policy";
import { resolveRepo } from "./repos";
import { aidlcProjects as p, aidlcSecurityActivity as act, aidlcSecurityChecks as c } from "./schema";
import { summaryOf } from "./security-checks";
import { APP_ROOT, orgKilled, reposRoot } from "./service";

/** The engine's side, handed over by the worker (the only file that imports it); tests pass one that runs nothing. */
export interface SecurityTools {
  check: (j: {
    source: { kind: "folder" | "github"; from: string; branch?: string; signIn?: boolean }; dir: string; language: CheckLanguage;
    /** false: the report holds the scanners' word alone. */
    agent: boolean;
    /** What the Security Engineer thinks with, as an Admin set it (PRD 19.7). */
    setting?: AgentSetting;
    onStep: (step: CheckStep, state: StepState) => Promise<void>; onActivity: (step: CheckStep, a: CheckActivity) => void; signal: AbortSignal; aiOff: AbortSignal;
  }) => Promise<({ report: SecurityReport } | { failure: CheckFailure }) & { cost: number; ms: number; costLowerBound: boolean }>;
}
export type SecurityDeps = { tools: SecurityTools; live?: boolean; signal?: AbortSignal; pollMs?: number };
type Check = typeof c.$inferSelect;

const Data = z.object({ checkId: z.uuid(), spaceId: z.uuid().nullable() });
const POLL_MS = 5_000, FLUSH_MS = 500;
/** What one check's terminal keeps at most; far more than a check says, so a runaway agent can't fill the table. */
export const KEPT_MAX = 5_000;
const at = (spaceId: string | null) => ({ spaceIds: spaceId ? [spaceId] : [], userId: null });
/** The copies, in a folder of their own outside every repository. */
export const copiesRoot = () => path.join(tmpdir(), "aidlc-checks");

/** Whether AI may work on this check now: null for a project that is gone or archived. */
async function aiMay(tx: InTx, x: Pick<Check, "projectId" | "spaceId">): Promise<boolean | null> {
  if (await orgKilled(tx)) return false;
  if (!x.projectId) return true;
  const [own] = await tx.select({ killedAt: p.killedAt }).from(p).where(eq(p.id, x.projectId));
  return !own || (await isSpaceArchived(tx, x.spaceId!)) ? null : !own.killedAt;
}

/** The terminal's lines, written in batches; one that fails is logged and dropped, never failing the check. */
function terminal(on: Tx, x: Pick<Check, "id" | "spaceId">) {
  let waiting: { step: CheckStep; what: CheckActivity }[] = [], seq = 0, chain = Promise.resolve(), timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    clearTimeout(timer); timer = undefined;
    const take = waiting.map((w) => ({ id: Bun.randomUUIDv7(), spaceId: x.spaceId, checkId: x.id, seq: ++seq, ...w }));
    waiting = [];
    if (take.length) chain = chain.then(() => withSpace(at(x.spaceId), async (tx) => { await tx.insert(act).values(take); }, on)).catch((e: unknown) => { log.warn({ error: e instanceof Error ? e.name : "unknown" }, "aidlc: the terminal of a security check was not written"); });
  };
  return {
    push(step: CheckStep, what: CheckActivity) {
      const n = seq + waiting.length;
      if (n >= KEPT_MAX) return;
      waiting.push({ step, what: n === KEPT_MAX - 1 ? { kind: "shortened" } : what });
      if (waiting.length >= ACTIVITY.batchBlocks) flush(); else timer ??= setTimeout(flush, FLUSH_MS);
    },
    async close() { flush(); await chain; },
  };
}

/** Where the check reads from; null: a folder that is gone or not the one it was. A project's code is what is approved on its main. */
async function sourceOf(on: typeof db, x: Check): Promise<Parameters<SecurityTools["check"]>[0]["source"] | null> {
  if (x.kind === "github") return { kind: "github", from: x.location!, signIn: x.signIn };
  if (x.kind === "folder") {
    const seen = await checkFolder(x.location!, reposRoot() ?? "", APP_ROOT, undefined, true);
    return seen.ok && seen.source.kind === "folder" && seen.source.path === x.location ? { kind: "folder", from: x.location! } : null;
  }
  const [own] = await withSpace(at(x.spaceId), (tx) => tx.select({ repoPath: p.repoPath }).from(p).where(eq(p.id, x.projectId!)), on);
  const repo = own && resolveRepo(own.repoPath, reposRoot(), APP_ROOT);
  return repo && !("problem" in repo) ? { kind: "folder", from: repo.path, branch: "main" } : null;
}

/** One job (`aidlc.security`). Returns how the check ended, or null when there is nothing to do now. */
export async function checkNext(on: typeof db, data: unknown, deps: SecurityDeps): Promise<"done" | "failed" | null> {
  const { checkId, spaceId } = Data.parse(data), scope = at(spaceId);
  const held = await trySessionLock(on.$client, "aidlcSecurity", checkId, async () => {
    // Whoever holds the lock knows that a check still running was left by a worker that died.
    const left = await withSpace(scope, (tx) => tx.update(c).set({ state: "failed", failure: "interrupted", costLowerBound: true, finishedAt: new Date() }).where(and(eq(c.id, checkId), eq(c.state, "running"))).returning({ id: c.id }), on);
    if (left.length) return "failed" as const;
    const x = await withSpace(scope, async (tx) => {
      const [row] = await tx.select().from(c).where(and(eq(c.id, checkId), eq(c.state, "pending"))).for("update");
      if (!row || !(await aiMay(tx, row))) return null;
      return (await tx.update(c).set({ state: "running", startedAt: new Date(), kinds: [...FINDING_KINDS] }).where(eq(c.id, checkId)).returning())[0]!;
    }, on);
    return x ? run(on, x, deps) : null;
  });
  return held.held ? held.value : null;
}

async function run(on: typeof db, x: Check, deps: SecurityDeps): Promise<"done" | "failed" | null> {
  const scope = at(x.spaceId), steps: Partial<Record<CheckStep, StepState>> = {}, lines = terminal(on, x);
  // Only while the row is there and still this job's: one deleted meanwhile takes nothing more.
  const save = async (set: Partial<Check>) => (await withSpace(scope, (tx) => tx.update(c).set(set).where(and(eq(c.id, x.id), eq(c.state, "running"))).returning({ id: c.id }), on)).length > 0;
  const gone = new AbortController(), aiOff = new AbortController(), signal = deps.signal ? AbortSignal.any([deps.signal, gone.signal]) : gone.signal;
  const look = () => withSpace(scope, async (tx) => {
    const [row] = await tx.select({ state: c.state }).from(c).where(eq(c.id, x.id));
    if (row?.state !== "running") gone.abort(); else if (!(await aiMay(tx, x))) aiOff.abort();
  }, on).catch(() => { /* read again next time */ });
  const watch = setInterval(() => void look(), deps.pollMs ?? POLL_MS);
  const end = async (state: "done" | "failed", set: Partial<Check>) => ((await save({ state, steps, finishedAt: new Date(), ...set })) ? state : null);
  try {
    const org = await withSpace(scope, (tx) => latestOrgPolicy(tx), on), off = org?.agentsOff.includes("Security") ?? false, setting = org?.agentModels.Security;
    const source = await sourceOf(on, x);
    if (!source) return await end("failed", { failure: "copy" });
    const out = await deps.tools.check({
      source, dir: path.join(copiesRoot(), x.id), language: x.language as CheckLanguage, agent: (deps.live ?? aidlcLive()) && !off, signal, aiOff: aiOff.signal, ...(setting ? { setting } : {}),
      onStep: async (step, state) => { steps[step] = state; if (!(await save({ steps }))) gone.abort(); }, onActivity: (step, a) => lines.push(step, a),
    });
    const spent = { costUsd: out.cost, ms: Math.round(out.ms), costLowerBound: out.costLowerBound };
    await lines.close();
    return await ("report" in out ? end("done", { report: out.report, ...summaryOf(out.report), ...spent }) : end("failed", { failure: out.failure, ...spent }));
  } catch (e) {
    if (gone.signal.aborted) return null;
    log.error({ check: x.id, error: e instanceof Error ? e.name : "unknown" }, "aidlc: a security check failed");
    // A call that ended this way never said what it cost.
    return await end("failed", { failure: deps.signal?.aborted ? "interrupted" : "failed", costLowerBound: true });
  } finally {
    clearInterval(watch);
    await lines.close();
  }
}

/** The minute's sweep: a check that waited (AI was stopped) or was left half way gets its job, and a copy no check works on goes. */
export async function securitySweep(on: Tx, copies = copiesRoot()): Promise<void> {
  // Read before the rows: a folder there now belongs to a check that is going, unless the rows read after say otherwise.
  const folders = existsSync(copies) ? readdirSync(copies) : [];
  const ids = (await on.select({ id: spaceTable.id }).from(spaceTable)).map((x) => x.id);
  const rows = await withSpace({ spaceIds: ids, userId: null }, (tx) => tx.select({ id: c.id, spaceId: c.spaceId }).from(c)
    .where(and(ids.length ? or(isNull(c.spaceId), inArray(c.spaceId, ids)) : isNull(c.spaceId), inArray(c.state, ["pending", "running"]))).orderBy(c.createdAt), on);
  for (const x of rows) await enqueue(QUEUES.aidlcSecurity, { checkId: x.id, spaceId: x.spaceId }, { key: x.id });
  const going = new Set(rows.map((x) => x.id));
  // Only folders this file made: named by a check's id.
  for (const name of folders) {
    if (!z.uuid().safeParse(name).success || going.has(name)) continue;
    try { rmSync(path.join(copies, name), { recursive: true, force: true, maxRetries: 3 }); } catch { /* a program still holds it: the next sweep */ }
  }
}

/** The janitor's share: a terminal's lines go after as long as a run's do. The report stays. */
export async function purgeSecurityActivity(on: Tx, now = new Date()): Promise<number> {
  const ids = (await on.select({ id: spaceTable.id }).from(spaceTable)).map((x) => x.id), cutoff = new Date(now.getTime() - ACTIVITY.days * 86_400_000);
  return withSpace({ spaceIds: ids, userId: null }, async (tx) => {
    const old = tx.select({ id: act.id }).from(act).where(lt(act.at, cutoff)).limit(ACTIVITY.purgeMax);
    return (await tx.delete(act).where(inArray(act.id, old)).returning({ id: act.id })).length;
  }, on);
}

export const securityHandlers = (on: typeof db, tools: SecurityTools): Record<typeof QUEUES.aidlcSecurity, JobHandler> => ({
  [QUEUES.aidlcSecurity]: async (job) => { await checkNext(on, job.data, { tools, ...(job.signal ? { signal: job.signal } : {}) }); },
});
