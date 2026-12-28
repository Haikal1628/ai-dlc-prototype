import { existsSync } from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { and, eq, inArray, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { LIVE_LOOK_MS, type LiveCheck } from "@starterkit/shared/aidlc/live-check";
import type { LiveAppBody } from "@starterkit/shared/contracts/aidlc";
import type { db, InTx } from "../../kernel/db";
import { ApiError, errorDetail } from "../../kernel/errors";
import { enqueue, type JobHandler, QUEUES } from "../../kernel/jobs";
import { trySessionLock } from "../../kernel/locks";
import { log } from "../../kernel/log";
import { recordActivity } from "../audit";
import type { Ctx } from "../auth";
import { withSpace } from "../spaces";
import { allProjectSpaces } from "./app-admin";
import { deployKeyValues } from "./deploy-keys";
import { resolveRepo } from "./repos";
import { aidlcProjects as p, aidlcRuns as r } from "./schema";
import { APP_ROOT, deployHome, inSpace, liveSlot, manager, projectDto, projectRow, reposRoot } from "./service";

/**
 * The worker's look at every live app (PRD 8.6): at its start, so an app that ended with the computer is up again, then
 * every LIVE_LOOK_MS, those of archived projects too: archiving leaves the app people use as it is. What it saw stays with
 * the project; the run page and the notice (`notice-sweep.ts`) read it there. A person turns an app off and on with
 * `switchLive`, and the worker looks at that one right away (`aidlc.live`): the API never stops or starts a program.
 * The look itself is the engine's (`checkLive`), handed over by the one file that imports the engine (`worker.ts`).
 */
export type Look = (x: { repo: string; home: string; keys: Map<string, string>; off: boolean; was: LiveCheck | null; signal: AbortSignal }) => Promise<LiveCheck | null>;
/** What stays the same is written this often, so the page can say when it was last looked at. */
const WRITE_MS = LIVE_LOOK_MS * 2 - 5_000;
const failedOnce = new Set<string>();

/** A release, a rollback, or one left unfinished: production is that request's until it is done. */
export async function changesProduction(tx: InTx, projectId: string): Promise<boolean> {
  const run = sql`${r.record}->'run'`;
  const [x] = await tx.select({ id: r.id }).from(r).where(and(eq(r.projectId, projectId), ne(r.source, "recorded"), or(
    eq(r.stage, "releasing"), inArray(sql`${run}->'applying'->>'kind'`, ["release", "rollback"]),
    and(eq(r.stage, "parked"), sql`${run}->>'parkCause' = 'rollbackFailed'`)))).limit(1);
  return Boolean(x);
}

export async function lookAtLive(on: typeof db, look: Look, signal: AbortSignal): Promise<void> {
  const spaceIds = await allProjectSpaces(on);
  if (!spaceIds.length) return;
  const all = await withSpace({ spaceIds, userId: null }, (tx) => tx.select({ id: p.id, spaceId: p.spaceId, repoPath: p.repoPath }).from(p)
    .where(inArray(p.spaceId, spaceIds)), on);
  // One after another: a computer that was just started starts its apps one at a time.
  for (const x of all) {
    if (signal.aborted) return;
    try { await one(on, x, look, signal); failedOnce.delete(x.id); }
    catch (e) { if (!failedOnce.has(x.id)) log.error({ projectId: x.id, err: errorDetail(e) }, "aidlc: the live app could not be looked at; tried again shortly"); failedOnce.add(x.id); }
  }
}

/** False: a release, a rollback or another look has production now. */
async function one(on: typeof db, x: { id: string; spaceId: string; repoPath: string }, look: Look, signal: AbortSignal): Promise<boolean> {
  const home = deployHome(x.id), at = { spaceIds: [x.spaceId], userId: null };
  if (!existsSync(path.join(home, "deploy", "production.json"))) return true;
  // The step that releases or rolls back holds the same lock (`worker.ts`): never both at once.
  return (await trySessionLock(on.$client, "aidlcProduction", x.id, async () => {
    const [busy, row, keys] = await withSpace(at, async (tx) => [await changesProduction(tx, x.id), (await tx.select({ was: p.liveCheck, off: p.liveOff }).from(p).where(eq(p.id, x.id)))[0], await deployKeyValues(tx, x.id)] as const, on);
    const repo = resolveRepo(x.repoPath, reposRoot(), APP_ROOT);
    // Deleted since it was read: its app is off already (`deleteProject`), and nothing of it is touched.
    if (busy || !row || "problem" in repo) return;
    const { was } = row, now = await look({ repo: repo.path, home, keys, off: row.off !== null, was, signal });
    if (now && was && now.at - was.at < WRITE_MS && isDeepStrictEqual({ ...now, at: 0 }, { ...was, at: 0 })) return;
    if (now === null && was === null) return;
    await withSpace(at, (tx) => tx.update(p).set({ liveCheck: now }).where(eq(p.id, x.id)), on);
    if (now?.restartedAt && now.restartedAt !== was?.restartedAt) log.warn({ projectId: x.id, run: now.run }, "aidlc: the live app had stopped; started again");
    if (now && !now.ok && now.why !== "off" && (!was || was.ok || was.why !== now.why)) log.warn({ projectId: x.id, run: now.run, why: now.why }, "aidlc: the live app is down");
  })).held;
}

/**
 * Turn the live app off, or on again (PRD 8.6): whoever manages the project, with a reason to turn it off. Only what is
 * wanted is written here; the worker does it. Off holds until a person turns it on or decides a release or a rollback
 * (`decideRun`). An archived project's app can be turned off, never on: nothing in it starts.
 */
export function switchLive(ctx: Ctx, b: LiveAppBody) {
  return inSpace(ctx, async (tx) => {
    const actor = await manager(tx, ctx, "aidlc.manage", { archivedToo: !b.on });
    const x = await projectRow(tx, ctx.space!.id, true);
    if (b.on === (x.liveOff === null)) return projectDto(tx, x);
    if (await changesProduction(tx, x.id)) throw new ApiError("invalid_state", "A release or a rollback of this project is under way. Try again once it is done.");
    if (!b.on) {
      const slot = liveSlot(x.id);
      if (!slot) throw new ApiError("invalid_state", "No version of this project is live, so there is nothing to turn off.");
      if (slot.pid === null) throw new ApiError("invalid_state", "This project's own deploy script put the app live, so it can't be turned off here. Stop it where that script put it.");
    }
    const [y] = await tx.update(p).set({ liveOff: b.on ? null : { by: actor.user.id, at: Date.now(), reason: b.reason } }).where(eq(p.id, x.id)).returning();
    await recordActivity(tx, actor, { action: "aidlc.project_live", target: { type: "aidlc_project", id: x.id, label: x.name }, before: { on: !b.on }, after: { on: b.on, ...(b.on ? {} : { reason: b.reason }) } });
    await enqueue(QUEUES.aidlcLive, { spaceId: x.spaceId, projectId: x.id }, { key: x.id, tx });
    return projectDto(tx, y!);
  });
}

const LiveJob = z.object({ spaceId: z.uuid(), projectId: z.uuid() });
/** While something else has production (a look that is starting the app, too), the job comes back this soon. */
const AGAIN_MS = 2_000;
export const liveHandlers = (on: typeof db, look: Look): Record<typeof QUEUES.aidlcLive, JobHandler> => ({
  [QUEUES.aidlcLive]: async (job) => {
    const at = LiveJob.parse(job.data);
    const [x] = await withSpace({ spaceIds: [at.spaceId], userId: null }, (tx) => tx.select({ id: p.id, spaceId: p.spaceId, repoPath: p.repoPath }).from(p).where(eq(p.id, at.projectId)), on);
    if (x && !(await one(on, x, look, job.signal ?? new AbortController().signal))) await enqueue(QUEUES.aidlcLive, at, { key: x.id, startAfter: new Date(Date.now() + AGAIN_MS) });
  },
});

/** Now and every `everyMs`, one round at a time. Returns stop: a start under way is ended with what it started. */
export function liveWatch(on: typeof db, look: Look, everyMs = LIVE_LOOK_MS): () => Promise<void> {
  const cut = new AbortController();
  let running: Promise<void> | null = null;
  const tick = () => {
    running ??= lookAtLive(on, look, cut.signal).catch((e: unknown) => log.error({ err: errorDetail(e) }, "aidlc: the look at the live apps failed")).finally(() => (running = null));
  };
  tick();
  const timer = setInterval(tick, everyMs);
  return async () => {
    cut.abort();
    clearInterval(timer);
    await running;
  };
}
