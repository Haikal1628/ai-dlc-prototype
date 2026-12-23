import { APP_ADMIN_ROLE, APP_ADMIN_ROLES } from "@starterkit/shared/aidlc/app-admin";
import { and, eq, inArray } from "drizzle-orm";
import type { Project as Team } from "@starterkit/shared/aidlc/members";
import type { SpacePermission } from "@starterkit/shared/permissions";
import { db, type InTx, type Tx } from "../../kernel/db";
import type { SpaceGrant } from "../auth";
import { roles, userRoles } from "../rbac";
import { spaces, withSpace } from "../spaces";
import { users } from "../users";
import { aidlcMemberFlags, aidlcProjects as p } from "./schema";

/**
 * Q17 (PRD 4.3, 1.18; design's ruling 21 Dec 2026): the app's Admin is an app role, not a project row. A holder of the
 * global role Admin (only that role: a Superadmin opens every space already and decides only with a project role,
 * FR-UI-03) gets the AI-DLC capabilities, and only those, in every space that holds an AI-DLC project.
 * The role is found by its name, which rbac keeps on it (checkAdminName).
 */
export { APP_ADMIN_ROLE };
export const APP_ADMIN_CAPS: readonly SpacePermission[] = ["aidlc.view", "aidlc.manage", "aidlc.kill", "aidlc.parts", "aidlc.members"];
const NONE: ReadonlySet<SpacePermission> = new Set();
const isAdmin = (user: { roles: readonly string[] }) => user.roles.includes(APP_ADMIN_ROLE);

/** Whether the space holds an AI-DLC project (the table is space data: read inside that space only). */
const hasProject = (spaceId: string, on?: InTx) =>
  withSpace({ spaceIds: [spaceId], userId: null }, async (tx) => (await tx.select({ id: p.id }).from(p).where(eq(p.spaceId, spaceId))).length > 0, on);

/** The guard's grant (registered in modules/index.ts): read per request, so a revoked Admin role applies on the next one. */
export const appAdminGrant: SpaceGrant = async (user, spaceId) => (isAdmin(user) && (await hasProject(spaceId)) ? new Set(APP_ADMIN_CAPS) : NONE);

/** The capabilities a mutation reads again inside its transaction (the guard's grant, for `manager`). */
export async function appAdminCaps(user: { roles: readonly string[] }, spaceId: string): Promise<ReadonlySet<SpacePermission>> {
  return isAdmin(user) && (await hasProject(spaceId)) ? new Set(APP_ADMIN_CAPS) : NONE;
}

/**
 * Whether the user holds `aidlc.members` in the space now, read in the caller's transaction (the spaces module's
 * member changes, after their lock): an active holder of the Admin role, in a space that holds an AI-DLC project.
 */
export async function holdsAidlcMembers(tx: InTx, userId: string, spaceId: string): Promise<boolean> {
  const admin = await tx.select({ id: users.id }).from(users).innerJoin(userRoles, eq(userRoles.userId, users.id)).innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(and(eq(users.id, userId), eq(roles.name, APP_ADMIN_ROLE), eq(users.isActive, true))).limit(1);
  return admin.length > 0 && hasProject(spaceId, tx);
}

/** Every space that holds an AI-DLC project, for an app Admin's lists (Home, Decisions, Requests, Projects, Search). */
export async function projectSpaces(user: { roles: readonly string[] }, on: Tx = db): Promise<string[]> {
  return isAdmin(user) ? allProjectSpaces(on) : [];
}
export async function allProjectSpaces(on: Tx): Promise<string[]> {
  const all = (await on.select({ id: spaces.id }).from(spaces)).map((x) => x.id);
  if (!all.length) return [];
  return withSpace({ spaceIds: all, userId: null }, async (tx) => [...new Set((await tx.select({ s: p.spaceId }).from(p)).map((x) => x.s))], on);
}

/** Whom a gate past its time is told to (Q2): every active holder of the app's Admin roles, a Superadmin included. */
export async function overdueIds(tx: InTx): Promise<string[]> {
  return [...new Set((await tx.select({ id: users.id }).from(users).innerJoin(userRoles, eq(userRoles.userId, users.id)).innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(and(inArray(roles.name, [...APP_ADMIN_ROLES]), eq(users.isActive, true)))).map((x) => x.id))];
}
/** The active holders of the global role Admin: the rules read them as "Admin" in every project. */
export async function appAdminIds(tx: InTx): Promise<string[]> {
  return [...new Set((await tx.select({ id: users.id }).from(users).innerJoin(userRoles, eq(userRoles.userId, users.id)).innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(and(inArray(roles.name, [APP_ADMIN_ROLE]), eq(users.isActive, true)))).map((x) => x.id))];
}

/** The team as the rules read it, with every app Admin as "Admin" beside any project role they hold. */
export function withAppAdmins(team: Team, admins: readonly string[]): Team {
  if (!admins.length) return team;
  const others = team.members.filter((m) => !admins.includes(m.person));
  const added = admins.map((id) => {
    const had = team.members.find((m) => m.person === id);
    return { ...had, person: id, roles: [...new Set([...(had?.roles ?? []), "Admin" as const])] };
  });
  return { ...team, members: [...others, ...added] };
}

/** A Member's two permissions per space and user (Q17); no row means both on. */
export async function memberFlags(tx: InTx, spaceIds: readonly string[]): Promise<Map<string, { canRequest: boolean; canApproveOwn: boolean }>> {
  if (!spaceIds.length) return new Map();
  const rows = await tx.select().from(aidlcMemberFlags).where(inArray(aidlcMemberFlags.spaceId, [...spaceIds]));
  return new Map(rows.map((x) => [`${x.spaceId}:${x.userId}`, { canRequest: x.canRequest, canApproveOwn: x.canApproveOwn }]));
}
