import { and, asc, eq, exists, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { APP_ADMIN_ROLES } from "@starterkit/shared/aidlc/app-admin";
import type { AidlcSpaceRole } from "@starterkit/shared/aidlc/space-roles";
import type { AdminPeoplePage, AdminPeopleQuery, AdminPersonDto } from "@starterkit/shared/contracts/aidlc-admin";
import type { InTx } from "../../kernel/db";
import { likeEscape, one, pageQuery, sortSql } from "../../kernel/pagination";
import type { Ctx } from "../auth";
import { roles, userRoles } from "../rbac";
import { spaceMembers, spaces, withSpace } from "../spaces";
import { users } from "../users";
import { notFound } from "../../kernel/errors";
import { idParam } from "../../kernel/parse";
import { aidlcSpaceIds, requireAppAdmin } from "./admin-access";
import { aidlcProjectCreators, aidlcProjects as p } from "./schema";

const OWNER: AidlcSpaceRole = "aidlc_owner";
const PROJECT_ROLES: AidlcSpaceRole[] = [OWNER, "aidlc_member"];

// Never signed in sorts last both ways, as the users list does (its users_last_login_* indexes cover the expression).
const SORTS = { name: sql`lower(${users.name})`, email: sql`lower(${users.email})`, lastLoginAt: sql`${users.lastLoginAt} is null, ${users.lastLoginAt}` };

/** A person's AI-DLC roles in projects of spaces that are not archived. */
const projectRole = (tx: InTx) => tx.select({ userId: spaceMembers.userId, id: p.id, name: p.name, role: spaceMembers.role }).from(spaceMembers)
  .innerJoin(p, eq(p.spaceId, spaceMembers.spaceId)).innerJoin(spaces, eq(spaces.id, spaceMembers.spaceId));
const inLiveProject = and(inArray(spaceMembers.role, PROJECT_ROLES), eq(spaces.status, "active"));
const appAdminRole = (tx: InTx) => tx.select({ userId: userRoles.userId, name: roles.name }).from(userRoles).innerJoin(roles, eq(roles.id, userRoles.roleId));

function where(tx: InTx, q: AdminPeopleQuery): SQL | undefined {
  const needle = q.q?.trim();
  const like = needle ? `%${likeEscape(needle)}%` : "";
  const isAdmin = exists(appAdminRole(tx).where(and(eq(userRoles.userId, users.id), inArray(roles.name, [...APP_ADMIN_ROLES]))));
  const admin = q.admin?.length === 1 ? (q.admin[0] === "admin" ? isAdmin : sql`not ${isAdmin}`) : undefined;
  const status = q.status?.length === 1 ? eq(users.isActive, q.status[0] === "active") : undefined;
  const project = q.projectId?.length ? exists(projectRole(tx).where(and(eq(spaceMembers.userId, users.id), inLiveProject, inArray(p.id, q.projectId)))) : undefined;
  return and(needle ? or(ilike(users.name, like), ilike(users.email, like)) : undefined, admin, status, project);
}

type Person = { id: string; name: string; email: string; isActive: boolean; lastLoginAt: Date | null };
const PERSON = { id: users.id, name: users.name, email: users.email, isActive: users.isActive, lastLoginAt: users.lastLoginAt };

/** The people's projects, app-Admin roles and project-creator rows, three queries whatever their number. */
async function withAccess(tx: InTx, people: Person[]): Promise<AdminPersonDto[]> {
  const ids = people.map((x) => x.id);
  if (!ids.length) return [];
  const [inProjects, admins, creators] = await Promise.all([
    projectRole(tx).where(and(inArray(spaceMembers.userId, ids), inLiveProject)).orderBy(asc(p.name), asc(p.id)),
    appAdminRole(tx).where(and(inArray(userRoles.userId, ids), inArray(roles.name, [...APP_ADMIN_ROLES]))),
    tx.select({ userId: aidlcProjectCreators.userId }).from(aidlcProjectCreators).where(inArray(aidlcProjectCreators.userId, ids)),
  ]);
  const creator = new Set(creators.map((c) => c.userId));
  return people.map((u) => {
    const mine = new Map<string, AdminPersonDto["projects"][number]>();
    for (const x of inProjects) {
      if (x.userId !== u.id) continue;
      const role = x.role === OWNER ? "owner" : "member";
      if (mine.get(x.id)?.role !== "owner") mine.set(x.id, { id: x.id, name: x.name, role });
    }
    const held = admins.filter((a) => a.userId === u.id).map((a) => a.name);
    return {
      id: u.id, name: u.name, email: u.email, isActive: u.isActive, lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
      adminRole: held.includes("Superadmin") ? "Superadmin" : held.includes("Admin") ? "Admin" : null,
      projects: [...mine.values()], creator: creator.has(u.id),
    };
  });
}

/**
 * People and access, Users (F-B3): one page of people with their app-Admin role, every AI-DLC project they are in and
 * whether they were let create projects. Six queries whatever the number of projects: the page, its count, the page's
 * projects, Admin roles and creator rows, and for the Project filter every AI-DLC project of a space that is not
 * archived (by name).
 */
export async function adminPeople(ctx: Ctx, q: AdminPeopleQuery): Promise<AdminPeoplePage> {
  requireAppAdmin(ctx);
  const spaceIds = await aidlcSpaceIds();
  return withSpace({ spaceIds, userId: ctx.user.id }, async (tx) => {
    const w = where(tx, q);
    const page = await pageQuery({
      rows: tx.select(PERSON).from(users).where(w).$dynamic(),
      count: tx.select(one).from(users).where(w).$dynamic(),
      orderBy: sortSql(q.sort, SORTS, "name", users.id),
      query: q, map: (x) => x, on: tx,
    });
    const [items, projects] = await Promise.all([
      withAccess(tx, page.items),
      tx.select({ id: p.id, name: p.name }).from(p).innerJoin(spaces, eq(spaces.id, p.spaceId)).where(eq(spaces.status, "active")).orderBy(asc(p.name), asc(p.id)),
    ]);
    return { ...page, items, projects };
  });
}

/** One person as the list shows them (Edit user and the user's page in the product: app role, projects, creator). */
export async function adminPerson(ctx: Ctx, rawId: string | undefined): Promise<AdminPersonDto> {
  requireAppAdmin(ctx);
  const id = idParam(rawId, "user");
  const spaceIds = await aidlcSpaceIds();
  return withSpace({ spaceIds, userId: ctx.user.id }, async (tx) => {
    const [u] = await tx.select(PERSON).from(users).where(eq(users.id, id));
    if (!u) throw notFound("user");
    const [dto] = await withAccess(tx, [u]);
    return dto!;
  });
}
