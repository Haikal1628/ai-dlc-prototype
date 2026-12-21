import { and, eq, inArray } from "drizzle-orm";
import type { SpacePermission } from "@starterkit/shared/permissions";
import { db, type InTx } from "../../kernel/db";
import type { SpaceGrant } from "../auth";
import { roles, userRoles } from "../rbac";
import { spaces, withSpace } from "../spaces";
import { users } from "../users";
import { aidlcProjects as p } from "./schema";

/**
 * Q17 (PRD 4.3, 1.18; design's ruling 21 Dec 2026): the app's Admin is an app role, not a project row. A holder of the
 * global role Admin (only that role: a Superadmin opens every space already and decides only with a project role,
 * FR-UI-03) gets the AI-DLC capabilities, and only those, in every space that holds an AI-DLC project.
 */
export const APP_ADMIN_ROLE = "Admin";
export const APP_ADMIN_CAPS: readonly SpacePermission[] = ["aidlc.view", "aidlc.manage", "aidlc.kill", "aidlc.parts"];
const NONE: ReadonlySet<SpacePermission> = new Set();
const isAdmin = (user: { roles: readonly string[] }) => user.roles.includes(APP_ADMIN_ROLE);

/** Whether the space holds an AI-DLC project (the table is space data: read inside that space only). */
const hasProject = (spaceId: string) =>
  withSpace({ spaceIds: [spaceId], userId: null }, async (tx) => (await tx.select({ id: p.id }).from(p).where(eq(p.spaceId, spaceId))).length > 0);

/** The guard's grant (registered in modules/index.ts): read per request, so a revoked Admin role applies on the next one. */
export const appAdminGrant: SpaceGrant = async (user, spaceId) => (isAdmin(user) && (await hasProject(spaceId)) ? new Set(APP_ADMIN_CAPS) : NONE);

/** The capabilities a mutation reads again inside its transaction (the guard's grant, for `manager`). */
export async function appAdminCaps(user: { roles: readonly string[] }, spaceId: string): Promise<ReadonlySet<SpacePermission>> {
  return isAdmin(user) && (await hasProject(spaceId)) ? new Set(APP_ADMIN_CAPS) : NONE;
}

/** Every space that holds an AI-DLC project, for an app Admin's lists (Home, Decisions, Requests, Projects, Search). */
export async function projectSpaces(user: { roles: readonly string[] }): Promise<string[]> {
  if (!isAdmin(user)) return [];
  const all = (await db.select({ id: spaces.id }).from(spaces)).map((x) => x.id);
  if (!all.length) return [];
  return withSpace({ spaceIds: all, userId: null }, async (tx) => [...new Set((await tx.select({ s: p.spaceId }).from(p)).map((x) => x.s))]);
}

/** The active holders of the global role Admin: the rules read them as "Admin" in every project. */
export async function appAdminIds(tx: InTx): Promise<string[]> {
  return [...new Set((await tx.select({ id: users.id }).from(users).innerJoin(userRoles, eq(userRoles.userId, users.id)).innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(and(inArray(roles.name, [APP_ADMIN_ROLE]), eq(users.isActive, true)))).map((x) => x.id))];
}
