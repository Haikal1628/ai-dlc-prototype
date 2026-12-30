// Q17 (PRD 4.3, 1.18; design's ruling 21 Dec 2026): the app's Admin is an app role, not a project row. A holder of the
// global role Admin gets the AI-DLC capabilities, and only those, in every space that holds an AI-DLC project, read per
// request; they decide anyone's request there, and so does a Superadmin, whose place in a project only a Superadmin
// changes (FR-UI-03; Alvien, 30 Dec 2026).
import { beforeEach, describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { effectApplied, intakeDone, planReady, triaged, withBaseline, type RunState } from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord } from "@starterkit/shared/aidlc/store";
import { call, platformAdmin } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { rolePermissions, roles, userRoles } from "../../../rbac";
import { spaceMembers } from "../../../spaces";
import { users } from "../../../users";
import { aidlcDecisions, aidlcProjects, aidlcRuns } from "../../schema";
import { PgRunStore } from "../../store";
import { aidlcFixture } from "./fixture";

let f: Awaited<ReturnType<typeof aidlcFixture>>;
let admin: string;
const T = Date.now(), M = { cost: 0.1, ms: 1000 }, BASELINE = "a".repeat(64);
const NEED = { title: "Add a farewell message", text: "Users get a farewell message with their name when they leave." };
beforeEach(async () => {
  f = await aidlcFixture();
  await db.insert(aidlcProjects).values({ id: Bun.randomUUIDv7(), spaceId: f.spaceId, name: "Tasks app", repoPath: "tasks-app" });
  admin = await platformAdmin();
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (r: Response): Promise<any> => r.json();
async function atG1(): Promise<string> {
  const base = requestRecord({ id: 1, ...NEED, requester: f.ids.rina, at: T });
  const run: RunState = withBaseline(planReady(triaged(intakeDone(effectApplied(base.record.run, { kind: "start", sha: "b".repeat(40) }, T), T), T), T, M), BASELINE);
  const out = recordWith(base.record, run);
  const [project] = await db.select({ id: aidlcProjects.id }).from(aidlcProjects).where(eq(aidlcProjects.spaceId, f.spaceId));
  await new PgRunStore({ spaceId: f.spaceId, projectId: project!.id }).create(out.record, [...base.events, ...out.events]);
  return (await db.select({ id: aidlcRuns.id }).from(aidlcRuns).where(and(eq(aidlcRuns.projectId, project!.id), eq(aidlcRuns.number, 1))))[0]!.id;
}
const g1 = (token: string, id: string) => call("POST", `${f.base}/runs/${id}/decisions`, { token, body: { gate: "g1", choice: "approve", reason: "", version: BASELINE } });

describe("the app's Admin in AI-DLC (Q17)", () => {
  it("with no project row: reads the project, decides anyone's G1, sends a request and turns the project's kill switch", async () => {
    expect((await call("GET", `${f.base}/project`, { token: admin })).status).toBe(200);
    const id = await atG1();
    expect((await g1(admin, id)).status).toBe(200);
    expect(await db.select().from(aidlcDecisions)).toHaveLength(1);
    expect((await call("POST", `${f.base}/runs`, { token: admin, body: NEED })).status).toBe(201);
    expect((await call("POST", `${f.base}/project/kill`, { token: admin, body: { on: true, reason: "Practice stop." } })).status).toBe(200);
  });
  it("sees every AI-DLC project on Home, rows or not", async () => {
    const home = await json(await call("GET", "/v1/aidlc/home", { token: admin }));
    expect(home.projects.map((x: { name: string }) => x.name)).toContain("Tasks app");
  });
  it("gets only the AI-DLC capabilities: another module's scoped capability in the same space is still refused", async () => {
    expect((await call("GET", `/v1/spaces/${f.spaceId}/integration-bindings`, { token: admin })).status).toBe(403);
  });
  it("gets nothing in a space without an AI-DLC project (IDOR: no reach through a project id elsewhere)", async () => {
    expect((await call("GET", `/v1/spaces/${f.otherSpaceId}/aidlc/project`, { token: admin })).status).toBe(403);
  });
  it("read per request: an Admin whose role is taken away loses the project on the next request", async () => {
    expect((await call("GET", `${f.base}/project`, { token: admin })).status).toBe(200);
    const [u] = await db.select({ id: users.id }).from(users).where(eq(users.username, "platform"));
    const [r] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, "Admin"));
    await db.delete(userRoles).where(and(eq(userRoles.userId, u!.id), eq(userRoles.roleId, r!.id)));
    expect((await call("GET", `${f.base}/project`, { token: admin })).status).toBe(403);
  });
  it("a Superadmin with no project row does all an Admin does there: decides, sends a request, stops the AI (FR-UI-03)", async () => {
    const id = await atG1();
    expect((await g1(f.superadmin, id)).status).toBe(200);
    expect(await db.select().from(aidlcDecisions)).toHaveLength(1);
    expect((await call("POST", `${f.base}/runs`, { token: f.superadmin, body: NEED })).status).toBe(201);
    expect((await call("POST", `${f.base}/project/kill`, { token: f.superadmin, body: { on: true, reason: "Practice stop." } })).status).toBe(200);
  });
  it("a member with no AI-DLC role is refused before anything is read", async () => {
    expect((await call("GET", `${f.base}/project`, { token: f.token.mira })).status).toBe(403);
  });
});

describe("the app's Admin manages the project's people (Q17, aidlc.members), and nothing else of the space", () => {
  // An Admin role without the global space permissions, so only the AI-DLC grant can let them in.
  async function plainAdmin(): Promise<string> {
    const [r] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, "Admin"));
    for (const p of ["space.manage", "space.view", "member.manage"]) await db.delete(rolePermissions).where(and(eq(rolePermissions.roleId, r!.id), eq(rolePermissions.permission, p)));
    return admin;
  }
  const put = (token: string, userId: string, keys: string[]) => call("PUT", `/v1/spaces/${f.spaceId}/members/${userId}`, { token, body: { roles: keys } });
  const rolesOf = async (userId: string) =>
    (await db.select({ role: spaceMembers.role }).from(spaceMembers).where(and(eq(spaceMembers.spaceId, f.spaceId), eq(spaceMembers.userId, userId)))).map((x) => x.role).sort();

  it("sees the members and the candidates, adds a Member and a Product Owner, removes a Member, and sets the two ticks", async () => {
    const a = await plainAdmin();
    expect((await call("GET", `/v1/spaces/${f.spaceId}/members`, { token: a })).status).toBe(200);
    expect((await call("GET", `/v1/spaces/${f.spaceId}/candidates`, { token: a })).status).toBe(200);
    const roleList = await json(await call("GET", `/v1/spaces/${f.spaceId}/roles?pageSize=100`, { token: a }));
    expect(roleList.items.filter((x: { assignable: boolean }) => x.assignable).map((x: { key: string }) => x.key).sort()).toEqual(["aidlc_member", "aidlc_owner"]);
    expect((await put(a, f.ids.mira, ["maker", "aidlc_member"])).status).toBe(200);
    expect(await rolesOf(f.ids.mira)).toEqual(["aidlc_member", "maker"]);
    expect((await put(a, f.ids.rina, ["aidlc_owner"])).status).toBe(200);
    expect((await put(a, f.ids.mira, ["maker"])).status).toBe(200);
    expect((await call("DELETE", `/v1/spaces/${f.spaceId}/members/${f.ids.dimas}`, { token: a })).status).toBe(200);
    expect((await call("PATCH", `${f.base}/member-permissions/${f.ids.eko}`, { token: a, body: { canRequest: false } })).status).toBe(200);
  });

  it("can't grant or remove any other space role, edit the space or touch connector bindings; nothing changes", async () => {
    const a = await plainAdmin();
    for (const key of ["space_admin", "maker", "checker", "viewer"]) {
      const r = await put(a, f.ids.rina, ["aidlc_member", key]);
      expect([key, r.status, r.status === 403 ? "" : JSON.stringify(await json(r))]).toEqual([key, 403, ""]);
    }
    expect((await put(a, f.ids.mira, ["aidlc_member"])).status).toBe(403);
    expect((await call("DELETE", `/v1/spaces/${f.spaceId}/members/${f.ids.mira}`, { token: a })).status).toBe(403);
    expect(await rolesOf(f.ids.mira)).toEqual(["maker"]);
    expect((await call("PATCH", `/v1/spaces/${f.spaceId}`, { token: a, body: { name: "Taken over" } })).status).toBe(403);
    expect((await call("POST", `/v1/spaces/${f.spaceId}/integration-bindings`, { token: a, body: {} })).status).toBe(403);
    expect((await call("GET", `/v1/spaces/${f.spaceId}/integration-bindings/admin`, { token: a })).status).toBe(403);
  });

  it("nobody but a Superadmin changes a Superadmin's place in a project: not an Admin, a Product Owner or a space admin", async () => {
    const [sa] = await db.select({ id: users.id }).from(users).where(eq(users.username, "superadmin")), to = `/v1/spaces/${f.spaceId}/members/${sa!.id}`;
    expect((await put(f.superadmin, f.ids.mira, ["space_admin", "aidlc_member"])).status).toBe(200);
    for (const token of [admin, f.token.owen, f.token.mira]) expect((await put(token, sa!.id, ["aidlc_member"])).status).toBe(403);
    expect((await put(f.superadmin, sa!.id, ["aidlc_member"])).status).toBe(200);
    for (const token of [admin, f.token.owen, f.token.mira]) {
      const r = await put(token, sa!.id, ["aidlc_owner"]);
      expect([r.status, (await json(r)).error.reason]).toEqual([403, { key: "refusal.superadminOnly", values: {} }]);
      expect((await call("DELETE", to, { token })).status).toBe(403);
    }
    for (const token of [admin, f.token.owen]) expect((await call("PATCH", `${f.base}/member-permissions/${sa!.id}`, { token, body: { canRequest: false } })).status).toBe(403);
    expect(await rolesOf(sa!.id)).toEqual(["aidlc_member"]);
    expect((await call("DELETE", to, { token: f.superadmin })).status).toBe(200);
  });

  it("can't make themselves Product Owner or Member (a row would bring member.manage, the space's settings and bindings)", async () => {
    const a = await plainAdmin();
    const [me] = await db.select({ id: users.id }).from(users).where(eq(users.username, "platform"));
    for (const keys of [["aidlc_owner"], ["aidlc_member"]]) expect((await put(a, me!.id, keys)).status).toBe(403);
    expect(await rolesOf(me!.id)).toEqual([]);
    expect((await call("PATCH", `/v1/spaces/${f.spaceId}`, { token: a, body: { name: "Taken over" } })).status).toBe(403);
  });

  it("grants an AI-DLC role only while it carries its preset permissions: one widened by an administrator is refused", async () => {
    const a = await plainAdmin();
    const [m] = await db.select({ id: roles.id }).from(roles).where(eq(roles.key, "aidlc_member"));
    await db.insert(rolePermissions).values({ roleId: m!.id, permission: "report.download_full" });
    expect((await put(a, f.ids.mira, ["maker", "aidlc_member"])).status).toBe(403);
    expect(await rolesOf(f.ids.mira)).toEqual(["maker"]);
  });

  it("the last Product Owner stays for the app's Admin too; a demoted Admin loses member management on the next request", async () => {
    const a = await plainAdmin();
    // Mira manages the space's members too, so the space-admin rule (last_space_admin) is not what refuses.
    expect((await put(f.superadmin, f.ids.mira, ["space_admin"])).status).toBe(200);
    const r = await put(a, f.ids.owen, ["aidlc_member"]);
    expect([r.status, (await json(r)).error.code]).toEqual([409, "invalid_state"]);
    const [u] = await db.select({ id: users.id }).from(users).where(eq(users.username, "platform"));
    await db.delete(userRoles).where(eq(userRoles.userId, u!.id));
    expect((await put(a, f.ids.mira, ["maker", "aidlc_member"])).status).toBe(403);
    expect((await call("GET", `/v1/spaces/${f.spaceId}/members`, { token: a })).status).toBe(403);
  });

  it("gets nothing of the kind in a space without an AI-DLC project", async () => {
    const a = await plainAdmin();
    expect((await call("GET", `/v1/spaces/${f.otherSpaceId}/members`, { token: a })).status).toBe(403);
    expect((await call("PUT", `/v1/spaces/${f.otherSpaceId}/members/${f.ids.mira}`, { token: a, body: { roles: ["aidlc_member"] } })).status).toBe(403);
  });
});
