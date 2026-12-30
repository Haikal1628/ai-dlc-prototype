import { and, eq, ilike, ne, sql } from "drizzle-orm";
import type { InTx } from "../../kernel/db";
import type { AidlcMemberPermissionsBody, AidlcMemberPermissionsDto, AidlcMemberPermissionsListQuery } from "@starterkit/shared/contracts/aidlc";
import { notFound } from "../../kernel/errors";
import { likeEscape, one, pageQuery, sortSql } from "../../kernel/pagination";
import { recordActivity } from "../audit";
import type { Ctx } from "../auth";
import { mayActOn } from "../rbac";
import { spaceMembers, withSpace } from "../spaces";
import { users } from "../users";
import { refuse } from "./refuse";
import { aidlcMemberFlags as fl } from "./schema";
import { inSpace, manager } from "./service";

/**
 * Q17 (PRD 1.18): a Member's two permissions, "Can send requests" and "Can approve own requests". Both on by default (no
 * row). The project's Product Owner or the app's Admin sets them (aidlc.manage, read again in the transaction); each
 * change writes one activity entry with before and after; a change that changes nothing writes none.
 */
const cols = {
  userId: spaceMembers.userId, name: users.name,
  canRequest: sql<boolean>`coalesce(${fl.canRequest}, true)`, canApproveOwn: sql<boolean>`coalesce(${fl.canApproveOwn}, true)`,
};
/** The space's Members; `activeOnly` for a change, since a deactivated user's permissions are read but never set. */
const members = (spaceId: string, activeOnly = true) =>
  and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.role, "aidlc_member"), activeOnly ? eq(users.isActive, true) : undefined);

/**
 * The space's Members with their two permissions, for the Members tab (every project member reads them). A deactivated
 * Member is listed too, as the tab lists them from the space's members, so their cells are never blank.
 */
export function memberPermissionsPage(ctx: Ctx, q: AidlcMemberPermissionsListQuery) {
  return inSpace(ctx, async (tx) => {
    const like = q.q?.trim() ? `%${likeEscape(q.q.trim())}%` : null;
    const where = and(members(ctx.space!.id, false), like ? ilike(users.name, like) : undefined);
    return pageQuery({
      rows: tx.select(cols).from(spaceMembers).innerJoin(users, eq(users.id, spaceMembers.userId))
        .leftJoin(fl, and(eq(fl.spaceId, spaceMembers.spaceId), eq(fl.userId, spaceMembers.userId))).where(where).$dynamic(),
      count: tx.select(one).from(spaceMembers).innerJoin(users, eq(users.id, spaceMembers.userId)).where(where).$dynamic(),
      orderBy: sortSql(q.sort, { name: users.name }, "name", spaceMembers.userId),
      query: q,
      map: (x): AidlcMemberPermissionsDto => x,
      on: tx,
    });
  });
}

/** Set one or both of a Member's permissions. Someone who is not a Member of this space is 404. */
export function setMemberPermissions(ctx: Ctx, userId: string, b: AidlcMemberPermissionsBody): Promise<AidlcMemberPermissionsDto> {
  return inSpace(ctx, async (tx) => {
    const actor = await manager(tx, ctx);
    const read = async () => (await tx.select(cols).from(spaceMembers).innerJoin(users, eq(users.id, spaceMembers.userId))
      .leftJoin(fl, and(eq(fl.spaceId, spaceMembers.spaceId), eq(fl.userId, spaceMembers.userId)))
      .where(and(members(ctx.space!.id), eq(spaceMembers.userId, userId))))[0];
    // Two changes to one Member run one after the other: the membership row is locked first.
    const [row] = await tx.select({ u: spaceMembers.userId }).from(spaceMembers)
      .where(and(eq(spaceMembers.spaceId, ctx.space!.id), eq(spaceMembers.userId, userId), eq(spaceMembers.role, "aidlc_member"))).for("update");
    const before = row ? await read() : undefined;
    if (!before) throw notFound("Member");
    const after = { canRequest: b.canRequest ?? before.canRequest, canApproveOwn: b.canApproveOwn ?? before.canApproveOwn };
    if (after.canRequest === before.canRequest && after.canApproveOwn === before.canApproveOwn) return before;
    if (!(await mayActOn(tx, actor.user.id, userId))) throw refuse("forbidden", "refusal.superadminOnly");
    await tx.insert(fl).values({ spaceId: ctx.space!.id, userId, ...after })
      .onConflictDoUpdate({ target: [fl.spaceId, fl.userId], set: after });
    await recordActivity(tx, actor, {
      action: "aidlc.member_permissions", target: { type: "aidlc_member", id: userId, label: before.name },
      before: { canRequest: before.canRequest, canApproveOwn: before.canApproveOwn }, after,
    });
    return { ...before, ...after };
  });
}

/**
 * A membership change in the space (the spaces module's set and remove, in their transaction, under its spaceAdmins
 * lock, so two changes are read one after the other). The project keeps an active Product Owner: the last one is
 * neither demoted nor removed (409). When the user is no longer a Member, their two permissions go, so a Member who
 * comes back starts with both on (PRD 1.18).
 */
export async function membershipChanged(tx: InTx, spaceId: string, userId: string, before: readonly string[], after: readonly string[]): Promise<void> {
  if (before.includes("aidlc_owner") && !after.includes("aidlc_owner")) {
    const others = (await tx.select(one).from(spaceMembers).innerJoin(users, eq(users.id, spaceMembers.userId))
      .where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.role, "aidlc_owner"), ne(spaceMembers.userId, userId), eq(users.isActive, true))).limit(1)).length;
    const active = await tx.$count(users, and(eq(users.id, userId), eq(users.isActive, true)));
    if (active && !others) throw refuse("invalid_state", "refusal.lastOwner");
  }
  if (after.includes("aidlc_member")) return;
  await withSpace({ spaceIds: [spaceId], userId: null }, (t) => t.delete(fl).where(and(eq(fl.spaceId, spaceId), eq(fl.userId, userId))), tx);
}
