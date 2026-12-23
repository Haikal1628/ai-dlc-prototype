// The aidlc routes without a decision (WB 4a): the project, its settings and kill switch, runs and their events, in the
// §12 order (query 400, guard, body 400, 404, rules, change, activity).
import path from "node:path";
import { mkdirSync, rmSync } from "node:fs";
import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { and, eq, inArray } from "drizzle-orm";
import { DEFAULT_HIGH_RISK_PATHS, POLICY } from "@starterkit/shared/aidlc/run";
import { contractEvents as evs, contractRecord as rec } from "@starterkit/shared/aidlc/store-contract";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { activity } from "../../../audit";
import { spaceMembers } from "../../../spaces";
import { aidlcPolicy, aidlcProjects } from "../../schema";
import { PgRunStore } from "../../store";
import { aidlcFixture } from "./fixture";

let f: Awaited<ReturnType<typeof aidlcFixture>>;
// The dev repositories root (AIDLC_REPOS_ROOT unset): the gitignored scratch area.
const REPO = `aidlc-routes-${process.pid}`;
const REPO_DIR = path.resolve(import.meta.dir, "../../../../../../..", ".superpowers", "scratch", REPO);
beforeEach(async () => {
  f = await aidlcFixture();
  mkdirSync(REPO_DIR, { recursive: true });
});
afterAll(() => rmSync(REPO_DIR, { recursive: true, force: true }));
const project = { name: "Tasks app", repoPath: REPO, slaHours: 24 };
const create = () => call("POST", `${f.base}/project`, { token: f.token.owen, body: project });
// Route answers are read as loosely typed JSON in these tests.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (r: Response): Promise<any> => r.json();
const actions = async (action: string) => (await db.select().from(activity).where(eq(activity.action, action))).length;

describe("project", () => {
  it("guards: no session 401, a non-UUID space 404, a member with no AI-DLC role 403; no project yet is 404", async () => {
    expect((await call("GET", `${f.base}/project`)).status).toBe(401);
    expect((await call("GET", "/v1/spaces/nope/aidlc/project", { token: f.token.obi })).status).toBe(404);
    expect((await call("GET", `${f.base}/project`, { token: f.token.mira })).status).toBe(403);
    expect((await call("GET", `${f.base}/project`, { token: f.token.obi })).status).toBe(404);
  });

  it("the project Admin creates it once, recorded; an Observer may read but not create; a bad body is 400 after the guard", async () => {
    expect((await call("POST", `${f.base}/project`, { token: f.token.obi, body: { name: "" } })).status).toBe(403);
    expect((await call("POST", `${f.base}/project`, { token: f.token.owen, body: { ...project, repoPath: "relative/path" } })).status).toBe(400);
    expect((await call("POST", `${f.base}/project`, { token: f.token.owen, body: { ...project, repoPath: "/srv/../etc" } })).status).toBe(400);
    const missing = await call("POST", `${f.base}/project`, { token: f.token.owen, body: { ...project, repoPath: "no-such-repo" } });
    expect([missing.status, (await json(missing)).error.message]).toEqual([400, "No folder named no-such-repo in the repositories root."]);
    const made = await create();
    expect(made.status).toBe(201);
    // Decision 34 (Alvien, 22 Dec 2026): every project runs live; Practice is gone from the web.
    expect(await made.json()).toMatchObject({ name: "Tasks app", repoPath: REPO, live: true, killed: null });
    expect((await create()).status).toBe(409);
    expect(await actions("aidlc.project_create")).toBe(1);
    expect(await (await call("GET", `${f.base}/project`, { token: f.token.obi })).json()).toMatchObject({ name: "Tasks app" });
  });

  it("settings change only by the project Admin, recorded with before and after; the same values record nothing", async () => {
    await create();
    expect((await call("PATCH", `${f.base}/project`, { token: f.token.dimas, body: { slaHours: 8 } })).status).toBe(403);
    const r = await call("PATCH", `${f.base}/project`, { token: f.token.ana, body: { slaHours: 8, name: "Tasks" } });
    expect(await r.json()).toMatchObject({ slaHours: 8, name: "Tasks" });
    expect((await call("PATCH", `${f.base}/project`, { token: f.token.ana, body: { slaHours: 8 } })).status).toBe(200);
    const [entry, ...rest] = await db.select().from(activity).where(eq(activity.action, "aidlc.project_update"));
    expect(rest).toHaveLength(0);
    expect(entry).toMatchObject({ before: { slaHours: 24, name: "Tasks app" }, after: { slaHours: 8, name: "Tasks" } });
    // One Approver decides G2 (owner's ruling, 2026-12-17): there is no approval count to set.
    expect((await call("PATCH", `${f.base}/project`, { token: f.token.ana, body: { highRiskApprovals: 1 } })).status).toBe(400);
    expect((await call("PATCH", `${f.base}/project`, { token: f.token.ana, body: { live: true } })).status).toBe(400);
  });

  it("triage settings (PRD 12.4): the org defaults until the project Admin sets its own; recorded; null goes back to the default", async () => {
    await create();
    const got = await json(await call("GET", `${f.base}/project`, { token: f.token.obi }));
    expect(got.settings).toEqual({ highRiskPaths: null, lightMaxFiles: null, lightMaxLines: null });
    expect(got.defaults).toEqual({ policyVersion: "aidlc-policy-2", highRiskPaths: [...DEFAULT_HIGH_RISK_PATHS], lightMaxFiles: POLICY.lightMaxFiles, lightMaxLines: POLICY.lightMaxLines });
    const set = { highRiskPaths: ["billing/", "auth/"], lightMaxFiles: 5, lightMaxLines: 200 };
    expect((await call("PATCH", `${f.base}/project`, { token: f.token.obi, body: set })).status).toBe(403);
    expect((await json(await call("PATCH", `${f.base}/project`, { token: f.token.ana, body: set }))).settings).toEqual(set);
    expect((await call("PATCH", `${f.base}/project`, { token: f.token.ana, body: set })).status).toBe(200);
    const entries = await db.select().from(activity).where(eq(activity.action, "aidlc.project_update"));
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ before: { highRiskPaths: null, lightMaxFiles: null, lightMaxLines: null }, after: set });
    const back = await json(await call("PATCH", `${f.base}/project`, { token: f.token.ana, body: { highRiskPaths: null, lightMaxFiles: null } }));
    expect(back.settings).toEqual({ highRiskPaths: null, lightMaxFiles: null, lightMaxLines: 200 });
    for (const bad of [{ highRiskPaths: [""] }, { highRiskPaths: ["a", "a"] }, { lightMaxFiles: 0 }, { lightMaxLines: 1.5 }]) {
      expect((await call("PATCH", `${f.base}/project`, { token: f.token.ana, body: bad })).status).toBe(400);
    }
  });

  it("the project's agents (PRD 1.27, owner 22 Dec 2026): Architect, Designer and Security are off until the project Admin turns one on; recorded; kept in one order", async () => {
    expect((await json(await create())).agentRoles).toEqual([]);
    expect((await call("PATCH", `${f.base}/project`, { token: f.token.obi, body: { agentRoles: ["Security"] } })).status).toBe(403);
    const on = await json(await call("PATCH", `${f.base}/project`, { token: f.token.ana, body: { agentRoles: ["Security", "Architect"] } }));
    expect(on.agentRoles).toEqual(["Architect", "Security"]);
    expect((await call("PATCH", `${f.base}/project`, { token: f.token.ana, body: { agentRoles: ["Architect", "Security"] } })).status).toBe(200);
    const entries = await db.select().from(activity).where(eq(activity.action, "aidlc.project_update"));
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ before: { agentRoles: [] }, after: { agentRoles: ["Architect", "Security"] } });
    const [row] = await db.select({ roles: aidlcProjects.agentRoles }).from(aidlcProjects);
    expect(row!.roles).toEqual(["Architect", "Security"]);
    expect((await json(await call("PATCH", `${f.base}/project`, { token: f.token.ana, body: { agentRoles: [] } }))).agentRoles).toEqual([]);
    for (const bad of [{ agentRoles: ["Builder"] }, { agentRoles: ["BusinessAnalyst"] }, { agentRoles: ["Designer", "Designer"] }, { agentRoles: null }]) {
      expect((await call("PATCH", `${f.base}/project`, { token: f.token.ana, body: bad })).status, JSON.stringify(bad)).toBe(400);
    }
  });

  it("the project's agents against the org (Q35): its own choice is answered as it is, and orgAgentsOff names the agents an Admin turned off everywhere", async () => {
    expect((await json(await create())).orgAgentsOff).toEqual([]);
    await call("PATCH", `${f.base}/project`, { token: f.token.ana, body: { agentRoles: ["Designer", "Security"] } });
    await db.insert(aidlcPolicy).values({ version: 1, ci: 2, rework: 2, replan: 1, lightMaxFiles: 3, lightMaxLines: 120, slaHours: 24, agentsOff: ["Security", "Architect"] });
    const got = await json(await call("GET", `${f.base}/project`, { token: f.token.obi }));
    expect([got.agentRoles, got.orgAgentsOff]).toEqual([["Designer", "Security"], ["Architect", "Security"]]);
  });

  it("says why the project may not run, with the counts: at least one Owner (PRD 0.78: one Approver is enough)", async () => {
    await create();
    expect((await json(await call("GET", `${f.base}/project`, { token: f.token.obi }))).notLive).toBeNull();
    await db.delete(spaceMembers).where(and(eq(spaceMembers.spaceId, f.spaceId), eq(spaceMembers.role, "aidlc_member"), inArray(spaceMembers.userId, [f.ids.eko, f.ids.reza])));
    expect((await json(await call("GET", `${f.base}/project`, { token: f.token.obi }))).notLive).toBeNull();
    await db.delete(spaceMembers).where(and(eq(spaceMembers.spaceId, f.spaceId), eq(spaceMembers.userId, f.ids.owen)));
    expect((await json(await call("GET", `${f.base}/project`, { token: f.token.obi }))).notLive).toEqual({ code: "owner", owners: 0, approvers: 0 });
  });
  it("no spend cap (PRD 1.27): the project carries none, and a PATCH that names one is 400 and changes nothing", async () => {
    const made = await json(await create());
    expect(made).not.toHaveProperty("caps");
    for (const body of [{ runCapUsd: 1.5 }, { dayCapUsd: 8 }, { runCapUsd: null }]) {
      expect((await call("PATCH", `${f.base}/project`, { token: f.token.ana, body })).status, JSON.stringify(body)).toBe(400);
    }
    const [row] = await db.select({ run: aidlcProjects.runCapCents, day: aidlcProjects.dayCapCents }).from(aidlcProjects);
    expect(row).toEqual({ run: null, day: null });
    expect(await db.select().from(activity).where(eq(activity.action, "aidlc.project_update"))).toEqual([]);
    expect(await json(await call("GET", `${f.base}/project`, { token: f.token.ana }))).not.toHaveProperty("caps");
  });

  it("the kill switch (PRD 0.84): aidlc.kill, so only the Product Owner and the Admin; anyone else 403 before the project is read", async () => {
    // No project yet: a role without aidlc.kill is 403, not 404 (the guard runs before any read).
    for (const who of ["rina", "dimas", "obi", "mira"] as const) {
      expect((await call("POST", `${f.base}/project/kill`, { token: f.token[who], body: { on: true, reason: "Stop" } })).status, who).toBe(403);
    }
    expect((await call("POST", `${f.base}/project/kill`, { token: f.token.owen, body: { on: true, reason: "Stop" } })).status).toBe(404);
    await create();
    for (const who of ["rina", "dimas", "obi", "mira"] as const) {
      expect((await call("POST", `${f.base}/project/kill`, { token: f.token[who], body: { on: true, reason: "Stop" } })).status, who).toBe(403);
    }
    const on = await call("POST", `${f.base}/project/kill`, { token: f.token.owen, body: { on: true, reason: "Wrong database in the test settings." } });
    expect(await on.json()).toMatchObject({ killed: { by: f.ids.owen, reason: "Wrong database in the test settings." } });
    expect((await call("PATCH", `${f.base}/project`, { token: f.token.dimas, body: { slaHours: 8 } })).status).toBe(403);
    const off = await call("POST", `${f.base}/project/kill`, { token: f.token.owen, body: { on: false, reason: "Settings fixed." } });
    expect(await off.json()).toMatchObject({ killed: null });
    const entries = await db.select({ action: activity.action, after: activity.after }).from(activity).where(eq(activity.targetType, "aidlc_project")).orderBy(activity.at);
    expect(entries.filter((e) => e.action.startsWith("aidlc.kill"))).toEqual([
      { action: "aidlc.kill", after: { reason: "Wrong database in the test settings." } },
      { action: "aidlc.kill_lift", after: { reason: "Settings fixed." } },
    ]);
  });

  it("the kill switch: a Product Owner turns it on and off with a reason, each recorded once", async () => {
    await create();
    expect((await call("POST", `${f.base}/project/kill`, { token: f.token.ana, body: { on: true, reason: "" } })).status).toBe(400);
    const on = await call("POST", `${f.base}/project/kill`, { token: f.token.ana, body: { on: true, reason: "Agents edited the wrong files." } });
    expect(await on.json()).toMatchObject({ killed: { by: f.ids.ana, reason: "Agents edited the wrong files." } });
    await call("POST", `${f.base}/project/kill`, { token: f.token.ana, body: { on: true, reason: "Again." } });
    expect(await actions("aidlc.kill")).toBe(1);
    const off = await call("POST", `${f.base}/project/kill`, { token: f.token.ana, body: { on: false, reason: "Paths fixed." } });
    expect(await off.json()).toMatchObject({ killed: null });
    expect(await actions("aidlc.kill_lift")).toBe(1);
  });
});

describe("runs and events", () => {
  async function withRuns() {
    await create();
    const [p] = await db.select().from(aidlcProjects).where(eq(aidlcProjects.spaceId, f.spaceId));
    const store = new PgRunStore({ spaceId: f.spaceId, projectId: p!.id });
    await store.create(rec(1, 3), evs(1, 1, 3));
    await store.create({ ...rec(2, 1), run: { ...rec(2, 1).run, stage: "g1" } }, evs(2, 1, 1));
    return store;
  }

  it("a paged list, newest first by default, filtered by stage; a bad page size is 400 before the guard", async () => {
    await withRuns();
    expect((await call("GET", `${f.base}/runs?pageSize=7`)).status).toBe(400);
    const page = await json(await call("GET", `${f.base}/runs`, { token: f.token.obi }));
    expect(page).toMatchObject({ total: 2, page: 1, pageSize: 15 });
    expect(page.items.map((r: { number: number }) => r.number)).toEqual([2, 1]);
    const g1 = await json(await call("GET", `${f.base}/runs?stage=g1`, { token: f.token.obi }));
    expect(g1.items.map((r: { number: number }) => r.number)).toEqual([2]);
  });

  it("a row carries what the project's run table shows: path, risk, status, limits used and who it waits on", async () => {
    await withRuns();
    const { items } = await json(await call("GET", `${f.base}/runs?sort=number`, { token: f.token.obi }));
    expect(items[0]).toMatchObject({ number: 1, path: null, risk: null, status: "working", waitingOn: null,
      limits: { ci: { used: 0, max: 2 }, rework: { used: 0, max: 2 }, replan: { used: 0, max: 1 } } });
    expect(items[1]).toMatchObject({ number: 2, stage: "g1", status: "waiting", waitingOn: "Owner" });
  });

  it("stage takes a short list (the board's Build and CI column); a malformed list is 400 before the guard", async () => {
    await withRuns();
    const both = await json(await call("GET", `${f.base}/runs?stage=g1,intake&sort=number`, { token: f.token.obi }));
    expect(both.items.map((r: { number: number }) => r.number)).toEqual([1, 2]);
    // The board's Planner column asks for a stage with a capital (needsInput, run.ts STAGES).
    expect((await call("GET", `${f.base}/runs?stage=planning,needsInput`, { token: f.token.obi })).status).toBe(200);
    expect((await call("GET", `${f.base}/runs?stage=g1,,ci`)).status).toBe(400);
    expect((await call("GET", `${f.base}/runs?stage=${"a,".repeat(8)}a`)).status).toBe(400);
  });

  it("a run's detail and its events, paged in order; another space's run through this space is 404 (IDOR)", async () => {
    await withRuns();
    const { items } = await json(await call("GET", `${f.base}/runs?sort=number`, { token: f.token.obi }));
    const id = items[0].id;
    const detail = await json(await call("GET", `${f.base}/runs/${id}`, { token: f.token.obi }));
    expect(detail).toMatchObject({ number: 1, title: "Run 1", requester: "Rina", stage: "intake", seq: 3, run: { id: 1 } });
    const events = await json(await call("GET", `${f.base}/runs/${id}/events?pageSize=25`, { token: f.token.obi }));
    expect(events.items.map((e: { seq: number }) => e.seq)).toEqual([1, 2, 3]);
    // Obi observes both spaces: the other space's URL with this space's run id finds nothing.
    await db.insert(spaceMembers).values({ spaceId: f.otherSpaceId, userId: f.ids.obi, role: "aidlc_member" });
    expect((await call("GET", `/v1/spaces/${f.otherSpaceId}/aidlc/runs/${id}`, { token: f.token.obi })).status).toBe(404);
    expect((await call("GET", `/v1/spaces/${f.otherSpaceId}/aidlc/runs/${id}/events`, { token: f.token.obi })).status).toBe(404);
    expect((await call("GET", `${f.base}/runs/${Bun.randomUUIDv7()}`, { token: f.token.obi })).status).toBe(404);
    expect((await call("GET", `${f.base}/runs/not-a-uuid`, { token: f.token.obi })).status).toBe(404);
    expect(await db.select().from(activity).where(and(eq(activity.targetType, "aidlc_run")))).toHaveLength(0);
  });
});

describe("a Superadmin reads every space's AI-DLC data (DEC-051), without a membership", () => {
  it("the project, the run list, a run and its events", async () => {
    await create();
    const [x] = await db.select().from(aidlcProjects).where(eq(aidlcProjects.spaceId, f.spaceId));
    await new PgRunStore({ spaceId: f.spaceId, projectId: x!.id }).create(rec(1, 2), evs(1, 1, 2));
    const as = { token: f.superadmin };
    expect((await call("GET", `${f.base}/project`, as)).status).toBe(200);
    const page = await json(await call("GET", `${f.base}/runs`, as));
    expect(page.total).toBe(1);
    expect((await call("GET", `${f.base}/runs/${page.items[0].id}`, as)).status).toBe(200);
    expect((await json(await call("GET", `${f.base}/runs/${page.items[0].id}/events`, as))).total).toBe(2);
  });
});
