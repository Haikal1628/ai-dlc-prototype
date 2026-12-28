import { existsSync } from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { and, eq, inArray, ne, or, sql } from "drizzle-orm";
import { LIVE_LOOK_MS, type LiveCheck } from "@starterkit/shared/aidlc/live-check";
import type { db, InTx } from "../../kernel/db";
import { errorDetail } from "../../kernel/errors";
import { trySessionLock } from "../../kernel/locks";
import { log } from "../../kernel/log";
import { spaces, withSpace } from "../spaces";
import { allProjectSpaces } from "./app-admin";
import { resolveRepo } from "./repos";
import { aidlcProjects as p, aidlcRuns as r } from "./schema";
import { APP_ROOT, deployHome, reposRoot } from "./service";

/**
 * The worker's look at every live app (PRD 8.6): at its start, so an app that ended with the computer is up again, then
 * every LIVE_LOOK_MS. What it saw stays with the project; the run page and the notice (`notice-sweep.ts`) read it there.
 * The look itself is the engine's (`checkLive`), handed over by the one file that imports the engine (`worker.ts`).
 */
export type Look = (x: { repo: string; home: string; was: LiveCheck | null; signal: AbortSignal }) => Promise<LiveCheck | null>;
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
    .innerJoin(spaces, eq(spaces.id, p.spaceId)).where(and(inArray(p.spaceId, spaceIds), ne(spaces.status, "archived"))), on);
  // One after another: a computer that was just started starts its apps one at a time.
  for (const x of all) {
    if (signal.aborted) return;
    try { await one(on, x, look, signal); failedOnce.delete(x.id); }
    catch (e) { if (!failedOnce.has(x.id)) log.error({ projectId: x.id, err: errorDetail(e) }, "aidlc: the live app could not be looked at; tried again shortly"); failedOnce.add(x.id); }
  }
}

async function one(on: typeof db, x: { id: string; spaceId: string; repoPath: string }, look: Look, signal: AbortSignal): Promise<void> {
  const home = deployHome(x.id), at = { spaceIds: [x.spaceId], userId: null };
  if (!existsSync(path.join(home, "deploy", "production.json"))) return;
  // The step that releases or rolls back holds the same lock (`worker.ts`): never both at once.
  await trySessionLock(on.$client, "aidlcProduction", x.id, async () => {
    const [busy, was] = await withSpace(at, async (tx) => [await changesProduction(tx, x.id), (await tx.select({ c: p.liveCheck }).from(p).where(eq(p.id, x.id)))[0]?.c ?? null] as const, on);
    const repo = resolveRepo(x.repoPath, reposRoot(), APP_ROOT);
    if (busy || "problem" in repo) return;
    const now = await look({ repo: repo.path, home, was, signal });
    if (now && was && now.at - was.at < WRITE_MS && isDeepStrictEqual({ ...now, at: 0 }, { ...was, at: 0 })) return;
    if (now === null && was === null) return;
    await withSpace(at, (tx) => tx.update(p).set({ liveCheck: now }).where(eq(p.id, x.id)), on);
    if (now?.restartedAt && now.restartedAt !== was?.restartedAt) log.warn({ projectId: x.id, run: now.run }, "aidlc: the live app had stopped; started again");
    if (now && !now.ok && (!was || was.ok || was.why !== now.why)) log.warn({ projectId: x.id, run: now.run, why: now.why }, "aidlc: the live app is down");
  });
}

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
