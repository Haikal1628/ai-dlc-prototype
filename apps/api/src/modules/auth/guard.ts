import { Elysia } from "elysia";
import { isSuperadmin, type PermissionName, type SpacePermission } from "@starterkit/shared/permissions";
import { ANY_MEMBER } from "@starterkit/shared/spaces";
import { db } from "../../kernel/db";
import { ApiError } from "../../kernel/errors";
import { idParam } from "../../kernel/parse";
import { type Client, context } from "../../kernel/plugins/context";
import { fullSpaceAccess, isSpaceArchived, spaceAccessOf, spaceExists, type SpaceAccess } from "../spaces";
import { type AuthUser, resolveSession } from "./sessions";

/**
 * A route of `/v1/spaces/:spaceId/…`: the user holds the scoped capability (or any membership for ANY_MEMBER), or, when `or` is given, that global
 * permission. Only a route that names `or` lets a non-member in (a global permission gives no access to a space's data), so a
 * route with `or` is space management and never reads data through withSpace (conformance.test.ts). In an archived
 * space every other route answers a change (not GET/HEAD) 409 `space_archived`; reads and management still work, and so does a route that names `archivedToo`: archiving and
 * deleting an AI-DLC project (PRD 1.31), which an archived project still takes (space-guards.test.ts lists them).
 */
type SpaceNeed = SpacePermission | typeof ANY_MEMBER;
/** `space` may list several needs: any one lets the caller in (Q17: member management or aidlc.members). */
export type SpaceGuard = { space: SpaceNeed | readonly [SpaceNeed, SpaceNeed, ...SpaceNeed[]]; archivedToo?: true } &
  ({ or?: PermissionName; requireApp?: never } | { requireApp: PermissionName; or?: never });

/**
 * What a guarded handler knows about its request: the user, session, permissions, client and request id; with a
 * SpaceGuard also the space and the user's roles in it ([] when let in through `or`).
 */
export type Ctx = AuthUser & { client: Client; requestId: string; space?: { id: string } & SpaceAccess };

/** The session token of an `Authorization: Bearer <token>` header value, if any. */
export const bearer = (header: string | null | undefined): string | undefined => /^Bearer (\S+)$/i.exec(header ?? "")?.[1];

/**
 * What a user whose password an admin set may still do (403 password_change_required for the rest, after the 401 and
 * before the permission check): read their account, the app's context and their spaces (the shell's switcher), change
 * the password, sign out.
 */
const BEFORE_OWN_PASSWORD = new Set(["GET /v1/auth/context", "GET /v1/me", "POST /v1/me/password", "POST /v1/auth/logout", "GET /v1/spaces"]);

/**
 * A bearer token → a live session (else 401 `unauthenticated`) → `perm` held (else 403 `forbidden`), before anything
 * else is read. `null` = any signed-in user. CSRF is checked by Next, not here.
 */
export async function authenticate(token: string | undefined, perm: PermissionName | null, route?: string, unattended = false): Promise<AuthUser> {
  const auth = token ? await resolveSession(token, unattended) : null;
  if (!auth) throw new ApiError("unauthenticated");
  // a password an admin set: the user's own first (`route` = "METHOD /path"; without one, as for OAuth linking, it's due too)
  if (auth.user.mustChangePassword && !(route && BEFORE_OWN_PASSWORD.has(route))) throw new ApiError("password_change_required");
  if (perm && !auth.perms.has(perm)) throw new ApiError("forbidden");
  return auth;
}

const READS = new Set(["GET", "HEAD"]);

/**
 * 401 without a live session; `params.spaceId` not a UUID → 404 before any space query; then 403 unless the user holds
 * the scoped capability (and any required app permission) or the metadata permission `g.or`; then, for a change on a route without `or`, 409 when the space is archived.
 * The roles are read per request, so a removed member is out on the next one. A Superadmin holds every space role in
 * every space that exists (isSuperadmin); a space that doesn't is 403 as for anyone.
 */
/**
 * Space capabilities another module grants by an app role (Q17: the app's Admin in a space that holds an AI-DLC project),
 * registered once at composition (modules/index.ts) and read per request, so a revoked role applies on the next one.
 * A grant adds capabilities only, never a space role.
 */
export type SpaceGrant = (user: { id: string; roles: readonly string[] }, spaceId: string) => Promise<ReadonlySet<SpacePermission>>;
const grants: SpaceGrant[] = [];
export function registerSpaceGrant(g: SpaceGrant): void {
  if (!grants.includes(g)) grants.push(g);
}
async function withGrants(user: { id: string; roles: readonly string[] }, spaceId: string, access: SpaceAccess): Promise<SpaceAccess> {
  if (!grants.length) return access;
  const extra = (await Promise.all(grants.map((g) => g(user, spaceId)))).flatMap((s) => [...s]);
  return extra.length ? { roles: access.roles, can: new Set([...access.can, ...extra]) } : access;
}

async function authenticateInSpace(token: string | undefined, g: SpaceGuard, spaceId: string | undefined, method: string, route: string, unattended: boolean): Promise<Pick<Ctx, keyof AuthUser | "space">> {
  const auth = await authenticate(token, null, route, unattended);
  const id = idParam(spaceId, "space");
  const access = isSuperadmin(auth.user.roles)
    ? (await spaceExists(db, id) ? await fullSpaceAccess(db) : { roles: [], can: new Set<string>() })
    : await withGrants(auth.user, id, await spaceAccessOf(db, auth.user.id, id));
  const meets = (need: SpaceNeed) => (need === ANY_MEMBER ? access.roles.length > 0 : access.can.has(need));
  const scoped = typeof g.space === "string" ? meets(g.space) : g.space.some(meets);
  const allowed = g.requireApp
    ? scoped && auth.perms.has(g.requireApp)
    : scoped || (g.or && auth.perms.has(g.or));
  if (!allowed) throw new ApiError("forbidden");
  if (!g.or && !g.archivedToo && !READS.has(method) && await isSpaceArchived(db, id)) throw new ApiError("space_archived");
  return { ...auth, space: { id, ...access } };
}

/**
 * Route option `guard: perm | null | SpaceGuard` (a resolve, so it runs after the query schema and before the
 * handler): the contract's order is query 400 → guard 401/403 → body 400 (`body()` in the handler) → 404 → rules →
 * change → activity. A SpaceGuard answers a non-UUID `:spaceId` 404 inside the guard (after 401, before 403). The
 * handler reads `ctx`.
 */
export const guard = new Elysia({ name: "auth.guard" }).use(context).macro({
  guard: (g: PermissionName | null | SpaceGuard) => ({
    resolve: async ({ request, client, requestId, params }) => {
      const token = bearer(request.headers.get("authorization"));
      const route = `${request.method} ${new URL(request.url).pathname}`, unattended = request.headers.get("x-unattended") === "1";
      const auth = g !== null && typeof g === "object" ? await authenticateInSpace(token, g, (params as Record<string, string | undefined>).spaceId, request.method, route, unattended) : await authenticate(token, g, route, unattended);
      return { ctx: { ...auth, client, requestId } satisfies Ctx as Ctx };
    },
  }),
});
