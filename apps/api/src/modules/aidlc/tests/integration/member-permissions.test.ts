// Q17 (PRD 1.18): a Member's two permissions. The Product Owner and the app's Admin set them (aidlc.manage), a Member
// cannot; every member reads them; each change is one activity entry with before and after; the rules read them.
import { beforeEach, describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { effectApplied, intakeDone, planReady, triaged, withBaseline } from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord } from "@starterkit/shared/aidlc/store";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { activity } from "../../../audit";
import { users } from "../../../users";
import { aidlcProjects, aidlcRuns } from "../../schema";
import { PgRunStore } from "../../store";
import { aidlcFixture } from "./fixture";

let f: Awaited<ReturnType<typeof aidlcFixture>>;
let projectId: string;
const T = Date.now(), M = { cost: 0.1, ms: 1000 }, BASELINE = "a".repeat(64);
const NEED = { title: "Add a farewell message", text: "Users get a farewell message with their name when they leave." };
beforeEach(async () => {
  f = await aidlcFixture();
  projectId = Bun.randomUUIDv7();
  await db.insert(aidlcProjects).values({ id: projectId, spaceId: f.spaceId, name: "Tasks app", repoPath: "tasks-app" });
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (r: Response): Promise<any> => r.json();
const set = (who: keyof typeof f.token, userId: string, body: object) => call("PATCH", `${f.base}/member-permissions/${userId}`, { token: f.token[who], body });
const entries = () => db.$count(activity, eq(activity.action, "aidlc.member_permissions"));
async function atG1(requester: string) {
  const base = requestRecord({ id: 1, ...NEED, requester, at: T });
  const out = recordWith(base.record, withBaseline(planReady(triaged(intakeDone(effectApplied(base.record.run, { kind: "start", sha: "b".repeat(40) }, T), T), T), T, M), BASELINE));
  await new PgRunStore({ spaceId: f.spaceId, projectId }).create(out.record, [...base.events, ...out.events]);
  return (await db.select({ id: aidlcRuns.id }).from(aidlcRuns).where(and(eq(aidlcRuns.projectId, projectId), eq(aidlcRuns.number, 1))))[0]!.id;
}
const g1 = (who: keyof typeof f.token, id: string) => call("POST", `${f.base}/runs/${id}/decisions`, { token: f.token[who], body: { gate: "g1", choice: "approve", reason: "", version: BASELINE } });

describe("a Member's two permissions (Q17)", () => {
  it("the Product Owner and the app's Admin set them, recorded once with before and after; the same values record nothing", async () => {
    const r = await set("owen", f.ids.rina, { canApproveOwn: false });
    expect([r.status, await json(r)]).toEqual([200, { userId: f.ids.rina, name: "Rina", canRequest: true, canApproveOwn: false }]);
    expect((await set("owen", f.ids.rina, { canApproveOwn: false })).status).toBe(200);
    expect(await entries()).toBe(1);
    const [e] = await db.select().from(activity).where(eq(activity.action, "aidlc.member_permissions"));
    expect([e!.before, e!.after]).toEqual([{ canRequest: true, canApproveOwn: true }, { canRequest: true, canApproveOwn: false }]);
    expect(await json(await set("ana", f.ids.rina, { canRequest: false, canApproveOwn: true }))).toMatchObject({ canRequest: false, canApproveOwn: true });
    expect(await entries()).toBe(2);
  });

  it("a Member, a member with no AI-DLC role and no session cannot set them (403 or 401 before anything is read); nothing changes", async () => {
    expect((await set("dimas", f.ids.rina, { canRequest: false })).status).toBe(403);
    expect((await set("obi", f.ids.obi, { canRequest: true })).status).toBe(403);
    expect((await set("mira", f.ids.rina, { canRequest: false })).status).toBe(403);
    expect((await call("PATCH", `${f.base}/member-permissions/${f.ids.rina}`, { body: { canRequest: false } })).status).toBe(401);
    expect(await entries()).toBe(0);
  });

  it("an empty or unknown body is 400 after the guard; someone who is not a Member here, or not an id, is 404", async () => {
    expect((await set("owen", f.ids.rina, {})).status).toBe(400);
    expect((await set("owen", f.ids.rina, { canRequest: "no" })).status).toBe(400);
    expect((await set("owen", f.ids.rina, { other: true })).status).toBe(400);
    expect((await set("owen", f.ids.owen, { canRequest: false })).status).toBe(404);
    expect((await set("owen", f.ids.mira, { canRequest: false })).status).toBe(404);
    expect((await set("owen", Bun.randomUUIDv7(), { canRequest: false })).status).toBe(404);
    expect((await set("owen", "nope", { canRequest: false })).status).toBe(404);
  });

  it("every member reads them, paged by name; a space's other members are not listed", async () => {
    const page = await json(await call("GET", `${f.base}/member-permissions?sort=name`, { token: f.token.dimas }));
    expect(page.items.map((x: { name: string; canRequest: boolean; canApproveOwn: boolean }) => [x.name, x.canRequest, x.canApproveOwn]))
      .toEqual([["Dimas", true, true], ["Eko", true, true], ["Obi", false, false], ["Reza", true, true], ["Rina", true, true]]);
    expect((await call("GET", `${f.base}/member-permissions?sort=role`, { token: f.token.dimas })).status).toBe(400);
    expect((await call("GET", `${f.base}/member-permissions`, { token: f.token.mira })).status).toBe(403);
  });

  it("a Member who was deactivated is still listed with their permissions, as the Members tab lists them; they still cannot be changed", async () => {
    await db.update(users).set({ isActive: false }).where(eq(users.id, f.ids.obi));
    const page = await json(await call("GET", `${f.base}/member-permissions?sort=name`, { token: f.token.dimas }));
    expect(page.items.map((x: { name: string; canRequest: boolean }) => [x.name, x.canRequest])).toContainEqual(["Obi", false]);
    expect((await call("PATCH", `${f.base}/member-permissions/${f.ids.obi}`, { token: f.token.owen, body: { canRequest: true } })).status).toBe(404);
  });

  it("q searches the name, case ignored, with % and _ matched literally", async () => {
    const names = async (q: string) => (await json(await call("GET", `${f.base}/member-permissions?q=${encodeURIComponent(q)}`, { token: f.token.dimas }))).items.map((x: { name: string }) => x.name);
    expect(await names("ri")).toEqual(["Rina"]);
    expect(await names("E")).toEqual(["Eko", "Reza"]);
    expect(await names("%")).toEqual([]);
    expect(await names("_")).toEqual([]);
  });

  it("the rules read them: without canApproveOwn the Product Owner decides the Member's G1; without canRequest no request is sent", async () => {
    await set("owen", f.ids.rina, { canApproveOwn: false });
    const id = await atG1(f.ids.rina);
    expect((await g1("rina", id)).status).toBe(403);
    expect((await g1("owen", id)).status).toBe(200);
    expect((await call("POST", `${f.base}/runs`, { token: f.token.rina, body: NEED })).status).toBe(201);
    await set("owen", f.ids.rina, { canRequest: false });
    expect((await call("POST", `${f.base}/runs`, { token: f.token.rina, body: NEED })).status).toBe(403);
  });

  it("the app's Admin decides a Member's G1 without canApproveOwn; a Member with both on still never decides someone else's", async () => {
    await set("owen", f.ids.rina, { canApproveOwn: false });
    const id = await atG1(f.ids.rina);
    expect((await g1("dimas", id)).status).toBe(403);
    expect((await g1("ana", id)).status).toBe(200);
  });

  it("a Member who leaves the role and comes back starts with both on again (no old row)", async () => {
    await set("owen", f.ids.dimas, { canRequest: false, canApproveOwn: false });
    const member = (roles: string[]) => call("PUT", `/v1/spaces/${f.spaceId}/members/${f.ids.dimas}`, { token: f.token.owen, body: { roles } });
    expect((await call("DELETE", `/v1/spaces/${f.spaceId}/members/${f.ids.dimas}`, { token: f.token.owen })).status).toBe(200);
    expect((await member(["aidlc_member"])).status).toBe(200);
    const page = await json(await call("GET", `${f.base}/member-permissions?sort=name`, { token: f.token.owen }));
    expect(page.items.find((x: { name: string }) => x.name === "Dimas")).toMatchObject({ canRequest: true, canApproveOwn: true });
  });
});
