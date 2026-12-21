// Q17 (PRD 4.3, 1.18; design's ruling 21 Dec 2026): the app's Admin is an app role, not a project row. A holder of the
// global role Admin gets the AI-DLC capabilities, and only those, in every space that holds an AI-DLC project, read per
// request; they decide anyone's request there. A Superadmin keeps opening every space but decides only with a project
// role (FR-UI-03).
import { beforeEach, describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { effectApplied, intakeDone, planReady, triaged, withBaseline, type RunState } from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord } from "@starterkit/shared/aidlc/store";
import { call, platformAdmin } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { roles, userRoles } from "../../../rbac";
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
  it("a Superadmin with no project row still decides nothing (FR-UI-03)", async () => {
    const id = await atG1();
    expect((await g1(f.superadmin, id)).status).toBe(403);
    expect(await db.select().from(aidlcDecisions)).toHaveLength(0);
  });
  it("a member with no AI-DLC role is refused before anything is read", async () => {
    expect((await call("GET", `${f.base}/project`, { token: f.token.mira })).status).toBe(403);
  });
});
