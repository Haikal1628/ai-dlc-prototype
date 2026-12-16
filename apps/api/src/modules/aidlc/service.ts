import path from "node:path";
import { and, eq, sql } from "drizzle-orm";
import type { AidlcEventListQuery, AidlcProjectDto, AidlcRunListQuery, CreateAidlcProjectBody, KillSwitchBody, UpdateAidlcProjectBody } from "@starterkit/shared/contracts/aidlc";
import { SUPERADMIN_ROLE } from "@starterkit/shared/permissions";
import type { InTx } from "../../kernel/db";
import { ApiError, isUniqueViolation, notFound } from "../../kernel/errors";
import { one, pageQuery, sortSql } from "../../kernel/pagination";
import { recordActivity } from "../audit";
import { currentMutationActor, type Ctx } from "../auth";
import { fullSpaceAccess, isSpaceArchived, spaceAccessOf, withSpace } from "../spaces";
import { aidlcConfig } from "../../kernel/config";
import { resolveRepo } from "./repos";
import { aidlcProjects as p, aidlcRunEvents as ev, aidlcRuns as r } from "./schema";

/** This repository's root: a target repository must lie outside it (`repoPathProblem`). */
const APP_ROOT = path.resolve(import.meta.dir, "../../../../..");
/** AIDLC_REPOS_ROOT, else in development the gitignored scratch area (AGENTS §1); none in production. */
export function reposRoot(): string | null {
  const c = aidlcConfig();
  return c.AIDLC_REPOS_ROOT ?? (c.NODE_ENV === "production" ? null : path.join(APP_ROOT, ".superpowers", "scratch"));
}
type Project = typeof p.$inferSelect;
type Run = typeof r.$inferSelect;

const inSpace = <T>(ctx: Ctx, f: (tx: InTx) => Promise<T>) => withSpace({ spaceIds: [ctx.space!.id], userId: ctx.user.id }, f);
const iso = (d: Date) => d.toISOString();
const dto = (x: Project): AidlcProjectDto => ({
  id: x.id, name: x.name, repoPath: x.repoPath, highRiskApprovals: x.highRiskApprovals as 1 | 2, slaHours: x.slaHours, live: x.live,
  killed: x.killedAt ? { at: iso(x.killedAt), by: x.killedBy, reason: x.killReason ?? "" } : null, createdAt: iso(x.createdAt),
});
const row = (x: Run) => ({ id: x.id, number: x.number, title: x.title, requester: x.requester, stage: x.stage, seq: x.seq, createdAt: iso(x.createdAt), updatedAt: iso(x.updatedAt) });
const target = (x: Project) => ({ type: "aidlc_project", id: x.id, label: x.name });

/**
 * The actor of a settings change, read inside the transaction (AGENTS §12): a live session, `aidlc.manage` in this space
 * now (a role removed meanwhile counts), a space that is not archived.
 */
async function manager(tx: InTx, ctx: Ctx): Promise<Ctx> {
  const actor = await currentMutationActor(tx, ctx, null, "request");
  const access = actor.user.roles.includes(SUPERADMIN_ROLE) ? await fullSpaceAccess(tx) : await spaceAccessOf(tx, actor.user.id, ctx.space!.id);
  if (!access.can.has("aidlc.manage")) throw new ApiError("forbidden");
  if (await isSpaceArchived(tx, ctx.space!.id)) throw new ApiError("space_archived");
  return actor;
}
async function projectRow(tx: InTx, spaceId: string, lock = false): Promise<Project> {
  const q = tx.select().from(p).where(eq(p.spaceId, spaceId));
  const [x] = lock ? await q.for("update") : await q;
  if (!x) throw notFound("AI-DLC project");
  return x;
}

export function projectOf(ctx: Ctx) {
  return inSpace(ctx, async (tx) => dto(await projectRow(tx, ctx.space!.id)));
}

export function createProject(ctx: Ctx, b: CreateAidlcProjectBody) {
  const repo = resolveRepo(b.repoPath, reposRoot(), APP_ROOT);
  if ("problem" in repo) throw new ApiError("bad_request", repo.problem);
  return inSpace(ctx, async (tx) => {
    const actor = await manager(tx, ctx);
    const made = await tx.insert(p).values({ id: Bun.randomUUIDv7(), spaceId: ctx.space!.id, ...b }).returning().catch((e: unknown) => {
      if (isUniqueViolation(e)) throw new ApiError("duplicate", "This space already has an AI-DLC project.");
      throw e;
    });
    const x = made[0]!;
    await recordActivity(tx, actor, { action: "aidlc.project_create", target: target(x), after: { name: x.name, repoPath: x.repoPath, highRiskApprovals: x.highRiskApprovals, slaHours: x.slaHours } });
    return dto(x);
  });
}

export function updateProject(ctx: Ctx, b: UpdateAidlcProjectBody) {
  return inSpace(ctx, async (tx) => {
    const actor = await manager(tx, ctx);
    const x = await projectRow(tx, ctx.space!.id, true);
    const keys = (Object.keys(b) as (keyof UpdateAidlcProjectBody)[]).filter((k) => b[k] !== undefined && b[k] !== x[k]);
    if (!keys.length) return dto(x);
    const before = Object.fromEntries(keys.map((k) => [k, x[k]])), after = Object.fromEntries(keys.map((k) => [k, b[k]]));
    const [y] = await tx.update(p).set(after).where(eq(p.id, x.id)).returning();
    await recordActivity(tx, actor, { action: "aidlc.project_update", target: target(x), before, after });
    return dto(y!);
  });
}

/** The kill switch (PRD §4.3): on, no agent step runs and no run starts in this project until the Admin turns it off. */
export function setKillSwitch(ctx: Ctx, b: KillSwitchBody) {
  return inSpace(ctx, async (tx) => {
    const actor = await manager(tx, ctx);
    const x = await projectRow(tx, ctx.space!.id, true);
    if (Boolean(x.killedAt) === b.on) return dto(x);
    const set = b.on ? { killedAt: new Date(), killedBy: actor.user.id, killReason: b.reason } : { killedAt: null, killedBy: null, killReason: null };
    const [y] = await tx.update(p).set(set).where(eq(p.id, x.id)).returning();
    await recordActivity(tx, actor, { action: b.on ? "aidlc.kill" : "aidlc.kill_lift", target: target(x), after: { reason: b.reason } });
    return dto(y!);
  });
}

export function runPage(ctx: Ctx, q: AidlcRunListQuery) {
  return inSpace(ctx, (tx) => {
    const where = and(eq(r.spaceId, ctx.space!.id), q.stage ? eq(r.stage, q.stage) : undefined, q.q ? sql`${r.title} ilike ${"%" + q.q.replace(/[\\%_]/g, "\\$&") + "%"}` : undefined);
    return pageQuery({
      rows: tx.select().from(r).where(where).$dynamic(),
      count: tx.select(one).from(r).where(where).$dynamic(),
      orderBy: sortSql(q.sort, { number: r.number, updatedAt: r.updatedAt }, "-number", r.id),
      query: q,
      map: row,
      on: tx,
    });
  });
}

async function runRow(tx: InTx, spaceId: string, id: string): Promise<Run> {
  const [x] = await tx.select().from(r).where(and(eq(r.spaceId, spaceId), eq(r.id, id)));
  if (!x) throw notFound("run");
  return x;
}

export function runDetail(ctx: Ctx, id: string) {
  return inSpace(ctx, async (tx) => {
    const x = await runRow(tx, ctx.space!.id, id);
    return { ...row(x), run: (x.record as { run: Record<string, unknown> }).run };
  });
}

export function eventPage(ctx: Ctx, id: string, q: AidlcEventListQuery) {
  return inSpace(ctx, async (tx) => {
    const x = await runRow(tx, ctx.space!.id, id);
    const where = eq(ev.runId, x.id);
    return pageQuery({
      rows: tx.select().from(ev).where(where).$dynamic(),
      count: tx.select(one).from(ev).where(where).$dynamic(),
      orderBy: sortSql(q.sort, { seq: ev.seq }, "seq", ev.seq),
      query: q,
      map: (e) => ({ seq: e.seq, at: iso(e.at), event: e.event as Record<string, unknown> }),
      on: tx,
    });
  });
}
