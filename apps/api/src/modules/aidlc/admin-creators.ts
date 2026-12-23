/**
 * "Can create projects" (PRD 0.74 "Siapa", design 23 Dec 2026): an app Admin lets another person create AI-DLC projects,
 * one switch per person on Edit user. An app Admin always may, so they have no switch; an inactive person can be turned
 * off, never on. Taking it away leaves the projects the person made. `mayCreateProject` reads `isProjectCreator`.
 */
import { isAppAdmin } from "@starterkit/shared/aidlc/app-admin";
import type { AdminCreatorBody, AdminCreatorDto } from "@starterkit/shared/contracts/aidlc-admin";
import { eq } from "drizzle-orm";
import { db, type InTx } from "../../kernel/db";
import { ApiError, notFound } from "../../kernel/errors";
import { idParam } from "../../kernel/parse";
import { recordActivity } from "../audit";
import { actorPermissions, currentMutationActor, type Ctx, permsOf, rolesOf } from "../auth";
import { checkTargetRank, users } from "../users";
import { requireAppAdmin } from "./admin-access";
import { aidlcProjectCreators } from "./schema";

export const ADMIN_ALWAYS = "Admins can always create projects.";
const INACTIVE = "This user is turned off. Turn them on before letting them create projects.";
const RANK = "You can't change this for a user whose permissions you don't all hold.";

/** Whether `userId` was let create projects (beside the app's Admins, whom `mayCreateProject` checks first). */
export async function isProjectCreator(tx: InTx, userId: string): Promise<boolean> {
  return (await tx.select({ id: aidlcProjectCreators.userId }).from(aidlcProjectCreators).where(eq(aidlcProjectCreators.userId, userId))).length > 0;
}

const target = (u: { id: string; name: string }) => ({ type: "user", id: u.id, label: u.name });

/** The user, their roles and permissions: row-locked with `lock` (the switch), else as read. */
async function person(tx: InTx, id: string, lock: boolean) {
  const q = tx.select({ id: users.id, name: users.name, isActive: users.isActive, roles: rolesOf(users.id), perms: permsOf(users.id) }).from(users).where(eq(users.id, id));
  const [u] = lock ? await q.for("update") : await q;
  if (!u) throw notFound("user");
  return u;
}

const dtoOf = (u: { id: string; roles: string[] }, on: boolean): AdminCreatorDto => ({ userId: u.id, appAdmin: isAppAdmin(u.roles), on: isAppAdmin(u.roles) || on });

/** GET: whether the person may create projects, and whether that is because they are an app Admin. */
export async function adminCreator(ctx: Ctx, rawId: string | undefined): Promise<AdminCreatorDto> {
  requireAppAdmin(ctx);
  const id = idParam(rawId, "user");
  return db.transaction(async (tx) => {
    const u = await person(tx, id, false);
    return dtoOf(u, await isProjectCreator(tx, u.id));
  });
}

/**
 * PUT: turn it on or off. The person's row lock first, then the actor read after it (session, app Admin, actor rank:
 * no acting on someone holding a permission the actor lacks), then the change and its activity entry; none when nothing
 * changes.
 */
export async function setAdminCreator(ctx: Ctx, rawId: string | undefined, b: AdminCreatorBody): Promise<AdminCreatorDto> {
  requireAppAdmin(ctx);
  const id = idParam(rawId, "user");
  return db.transaction(async (tx) => {
    const u = await person(tx, id, true);
    const actor = await currentMutationActor(tx, ctx, null, "request");
    requireAppAdmin(actor);
    if (checkTargetRank(await actorPermissions(tx, actor.user.id), u.perms)) throw new ApiError("forbidden", RANK);
    if (isAppAdmin(u.roles)) throw new ApiError("invalid_state", ADMIN_ALWAYS);
    // Turning an inactive person on is refused even when the row is already there; turning them off never is.
    if (b.on && !u.isActive) throw new ApiError("invalid_state", INACTIVE);
    const was = await isProjectCreator(tx, u.id);
    if (b.on === was) return dtoOf(u, was);
    if (b.on) await tx.insert(aidlcProjectCreators).values({ userId: u.id, grantedBy: actor.user.id });
    else await tx.delete(aidlcProjectCreators).where(eq(aidlcProjectCreators.userId, u.id));
    await recordActivity(tx, actor, { action: b.on ? "aidlc.creator_grant" : "aidlc.creator_revoke", target: target(u), before: { on: was }, after: { on: b.on } });
    return dtoOf(u, b.on);
  });
}
