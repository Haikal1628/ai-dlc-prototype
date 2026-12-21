// DEC-066: the aidlc permissions and the space roles the PRD's project roles map to exist after the migration, and the
// seed recreates them in an emptied database (resetData).
import { describe, expect, it } from "bun:test";
import { and, eq, inArray } from "drizzle-orm";
import { AIDLC_ROLE_PERMS, AIDLC_SPACE_ROLES } from "@starterkit/shared/aidlc/space-roles";
import { call, resetData } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { permissions, rolePermissions, roles } from "../../../rbac";
import { activity } from "../../../audit";
import { spaceMembers } from "../../../spaces";
import { aidlcFixture } from "./fixture";

const KEYS = Object.keys(AIDLC_SPACE_ROLES);

describe("aidlc permissions and space roles", () => {
  it("the catalog holds aidlc.view, aidlc.manage and aidlc.kill, and the two aidlc space roles exist with their space permissions", async () => {
    await resetData();
    const perms = await db.select({ name: permissions.name }).from(permissions).where(inArray(permissions.name, ["aidlc.view", "aidlc.manage", "aidlc.kill", "aidlc.parts"]));
    expect(perms.map((p) => p.name).sort()).toEqual(["aidlc.kill", "aidlc.manage", "aidlc.parts", "aidlc.view"]);
    const rows = await db.select({ key: roles.key, permission: rolePermissions.permission }).from(roles)
      .leftJoin(rolePermissions, eq(rolePermissions.roleId, roles.id)).where(inArray(roles.key, KEYS));
    const got: Record<string, string[]> = {};
    for (const r of rows) (got[r.key] ??= []).push(...(r.permission ? [r.permission] : []));
    for (const k of KEYS) got[k]!.sort();
    expect(got).toEqual(Object.fromEntries(Object.entries(AIDLC_ROLE_PERMS).map(([k, v]) => [k, [...v].sort()])));
  });
});

describe("the Product Owner manages the project's members (PRD 4.3, Q17) within the space's delegation rules", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = async (r: Response): Promise<any> => r.json();
  const put = (token: string, spaceId: string, userId: string, keys: string[]) => call("PUT", `/v1/spaces/${spaceId}/members/${userId}`, { token, body: { roles: keys } });
  const rolesOf = async (spaceId: string, userId: string) =>
    (await db.select({ role: spaceMembers.role }).from(spaceMembers).where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, userId)))).map((x) => x.role).sort();
  const entries = async () => db.$count(activity, eq(activity.action, "space.member_set"));

  it("grants and removes AI-DLC roles, keeping the member's other roles, each change recorded", async () => {
    const f = await aidlcFixture();
    const before = await entries();
    expect((await put(f.token.owen, f.spaceId, f.ids.mira, ["maker", "aidlc_member"])).status).toBe(200);
    expect(await rolesOf(f.spaceId, f.ids.mira)).toEqual(["aidlc_member", "maker"]);
    expect((await put(f.token.owen, f.spaceId, f.ids.rina, ["aidlc_owner", "aidlc_member"])).status).toBe(200);
    expect((await put(f.token.owen, f.spaceId, f.ids.mira, ["maker"])).status).toBe(200);
    expect(await rolesOf(f.spaceId, f.ids.mira)).toEqual(["maker"]);
    expect(await entries()).toBe(before + 3);
  });

  it("the last active Product Owner can't be demoted or removed (409 invalid_state); with a second one either may go", async () => {
    const f = await aidlcFixture();
    const sa = f.superadmin;
    // Mira manages the space's members too, so the space-admin rule (last_space_admin) is not what refuses below.
    expect((await put(sa, f.spaceId, f.ids.mira, ["space_admin"])).status).toBe(200);
    let r = await put(sa, f.spaceId, f.ids.owen, ["aidlc_member"]);
    expect([r.status, (await json(r)).error.code]).toEqual([409, "invalid_state"]);
    r = await call("DELETE", `/v1/spaces/${f.spaceId}/members/${f.ids.owen}`, { token: sa });
    expect(r.status).toBe(409);
    expect(await rolesOf(f.spaceId, f.ids.owen)).toEqual(["aidlc_owner"]);
    expect((await put(f.token.owen, f.spaceId, f.ids.rina, ["aidlc_owner"])).status).toBe(200);
    expect((await put(sa, f.spaceId, f.ids.owen, ["aidlc_member"])).status).toBe(200);
  });

  it("the last two Product Owners demoted at once by someone else: exactly one change wins, so the project keeps one", async () => {
    const f = await aidlcFixture();
    expect((await put(f.superadmin, f.spaceId, f.ids.mira, ["space_admin"])).status).toBe(200);
    expect((await put(f.token.owen, f.spaceId, f.ids.rina, ["aidlc_owner"])).status).toBe(200);
    const done = await Promise.all([put(f.superadmin, f.spaceId, f.ids.rina, ["aidlc_member"]), put(f.superadmin, f.spaceId, f.ids.owen, ["aidlc_member"])]);
    expect(done.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await db.$count(spaceMembers, and(eq(spaceMembers.spaceId, f.spaceId), eq(spaceMembers.role, "aidlc_owner")))).toBe(1);
  });

  it("refuses every other role, and a change that would drop one the Product Owner does not hold, with nothing changed", async () => {
    const f = await aidlcFixture();
    const before = await entries();
    for (const role of ["space_admin", "checker", "viewer"]) {
      const res = await put(f.token.owen, f.spaceId, f.ids.mira, ["maker", role]);
      expect([role, res.status, (await json(res)).error.code]).toEqual([role, 403, "forbidden"]);
    }
    expect((await put(f.token.owen, f.spaceId, f.ids.rina, ["aidlc_member", "maker"])).status).toBe(403);
    expect((await put(f.token.owen, f.spaceId, f.ids.mira, ["aidlc_member"])).status).toBe(403);
    expect(await rolesOf(f.spaceId, f.ids.mira)).toEqual(["maker"]);
    expect(await rolesOf(f.spaceId, f.ids.rina)).toEqual(["aidlc_member"]);
    expect(await entries()).toBe(before);
  });

  it("the role picker marks the AI-DLC roles assignable for the Product Owner, and the others not", async () => {
    const f = await aidlcFixture();
    const page = await json(await call("GET", `/v1/spaces/${f.spaceId}/roles?pageSize=100`, { token: f.token.owen }));
    const may = Object.fromEntries(page.items.map((r: { key: string; assignable: boolean }) => [r.key, r.assignable]));
    expect(may).toMatchObject({ aidlc_owner: true, aidlc_member: true, space_admin: false, maker: false, checker: false, viewer: false });
  });

  it("a member manager without aidlc_owner is unchanged: only roles they hold", async () => {
    const f = await aidlcFixture();
    await db.insert(spaceMembers).values({ spaceId: f.spaceId, userId: f.ids.eko, role: "space_admin" });
    expect((await put(f.token.eko, f.spaceId, f.ids.mira, ["maker", "aidlc_owner"])).status).toBe(403);
    expect((await put(f.token.eko, f.spaceId, f.ids.mira, ["maker", "aidlc_member"])).status).toBe(200);
  });
});
