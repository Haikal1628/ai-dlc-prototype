// Home (FR-UI-24), a cross-space GET (design ruling on WB 4c): read through withSpace over the caller's spaces where they
// hold aidlc.view only, every space for a Superadmin; computed by the shared homeSummary.
import { beforeEach, describe, expect, it } from "bun:test";
import { and, eq, inArray } from "drizzle-orm";
import { buildReady, ciResult, intakeDone, qaResult, triaged, withReviewSha, effectApplied, type RunState } from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord } from "@starterkit/shared/aidlc/store";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { spaceMembers, spaces } from "../../../spaces";
import { users } from "../../../users";
import { aidlcDesigns, aidlcOrg, aidlcParts, aidlcProjects, aidlcRuns } from "../../schema";
import { HOME_PROJECTS_MAX, slotRuns } from "../../service";
import { PgRunStore } from "../../store";
import { aidlcFixture } from "./fixture";

let f: Awaited<ReturnType<typeof aidlcFixture>>;
let a: string, b: string;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (r: Response): Promise<any> => r.json();
const T = Date.now(), M = { cost: 0.5, ms: 1000 };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
async function place(spaceId: string, projectId: string, n: number, move: (r: RunState) => RunState) {
  const base = requestRecord({ id: n, ...LIGHT, requester: f.ids.rina, at: T });
  const out = recordWith(base.record, move(effectApplied(base.record.run, { kind: "start", sha: "b".repeat(40) }, T)));
  await new PgRunStore({ spaceId, projectId }).create(out.record, [...base.events, ...out.events]);
}
const verified = (r: RunState) => withReviewSha(qaResult(ciResult(buildReady(triaged(intakeDone(r, T), T), T, M), true, T, 1), "PASS", T, M), "c".repeat(40));
beforeEach(async () => {
  f = await aidlcFixture();
  a = Bun.randomUUIDv7(); b = Bun.randomUUIDv7();
  await db.insert(aidlcProjects).values([
    { id: a, spaceId: f.spaceId, name: "Tasks app", repoPath: "tasks-app" },
    { id: b, spaceId: f.otherSpaceId, name: "Other app", repoPath: "other-app" },
  ]);
  // Dimas is an Approver in space A and holds no AI-DLC role in space B, whose project has a run at G2 too.
  await db.insert(spaceMembers).values({ spaceId: f.otherSpaceId, userId: f.ids.dimas, role: "maker" });
  await place(f.spaceId, a, 1, verified);
  await place(f.otherSpaceId, b, 1, verified);
});
const home = (token: string, q = "") => call("GET", `/v1/aidlc/home${q}`, { token });

describe("GET /v1/aidlc/home", () => {
  it("Q4: the organisation's kill switch rides on Home: every project reads stopped with the Admin's name and reason, and who may change it", async () => {
    await db.delete(aidlcOrg);
    const off = await json(await home(f.token.rina));
    expect(off.orgKill).toEqual({ on: false, at: null, byName: null, reason: null, canChange: false });
    expect(off.projects.every((x: { kill: unknown }) => x.kill === null)).toBe(true);
    expect((await call("POST", "/v1/aidlc/kill", { token: f.superadmin, body: { on: true, reason: "Bill is too high." } })).status).toBe(200);
    const on = await json(await home(f.token.rina));
    expect(on.orgKill).toMatchObject({ on: true, reason: "Bill is too high.", canChange: false });
    expect(on.projects.length).toBeGreaterThan(0);
    for (const x of on.projects) expect(x).toMatchObject({ killed: true, kill: { at: on.orgKill.at, byName: on.orgKill.byName, reason: "Bill is too high." } });
    expect((await json(await home(f.superadmin))).orgKill.canChange).toBe(true);
  });

  it("the decisions this person may take, tiles and projects, from the spaces where they hold aidlc.view only", async () => {
    // PRD 0.78: Dimas (an Approver, a Member now) takes no one else's request; Owen, the Product Owner, takes it, with the
    // requester and the Admin as the others who may.
    expect((await json(await home(f.token.dimas))).needsAction.total).toBe(0);
    const s = await json(await home(f.token.dimas));
    expect((await json(await home(f.token.owen))).needsAction.items[0]).toMatchObject({ projectName: "Tasks app", gate: "g2", number: 1, pool: ["Rina"] });
    expect(s.projects.map((p: { name: string }) => p.name)).toEqual(["Tasks app"]);
    expect(s.tiles).toMatchObject({ projects: { active: 1, total: 1 }, waitingOnPeople: 1, cost: { usd: 1, lowerBound: false } });
    // Spent today is for the project's Product Owner and the Admin; a Member sees none, and no one a cap (PRD 1.27).
    expect(s.runs.spentUsd).toBeNull();
    expect(s.tiles).not.toHaveProperty("budget");
    expect(JSON.stringify(s)).not.toContain("Other app");
  });

  it("a Product Owner role lent for an away period (PRD 4.4) brings its decisions to the delegate's Home, and nothing it can't do", async () => {
    const H = 3_600_000, lend = (from: number, to: string) => call("POST", `${f.base}/away`, {
      token: f.token.owen, body: { start: new Date(Date.now() + from * H).toISOString(), end: new Date(Date.now() + (from + 24) * H).toISOString(), delegations: [{ role: "Owner", to }] },
    });
    // Not yet: the period starts in two days.
    expect((await lend(48, f.ids.dimas)).status).toBe(201);
    expect((await json(await home(f.token.dimas))).needsAction.total).toBe(0);
    expect((await lend(-1, f.ids.dimas)).status).toBe(201);
    const s = await json(await home(f.token.dimas));
    expect(s.needsAction).toMatchObject({ total: 1, items: [{ projectName: "Tasks app", gate: "g2", number: 1, pool: ["Rina", "Owen"] }] });
    // What stays the lender's: the project's settings and Stop AI are asked of the person's own role, and so is what was spent.
    expect(s.projects.map((x: { roles: string[] }) => x.roles)).toEqual([["Member"]]);
    expect(s.runs.spentUsd).toBeNull();
    // The lender keeps the decision and sees who else may take it; nobody else gets it.
    expect((await json(await home(f.token.owen))).needsAction.items[0].pool).toEqual(["Rina", "Dimas"]);
    expect((await json(await home(f.token.eko))).needsAction.total).toBe(0);
  });

  it("more projects than Home lists: the one with a request under way is listed, the rest are counted, and no decision is lost", async () => {
    const many = Array.from({ length: HOME_PROJECTS_MAX + 5 }, (_, i) => ({ spaceId: Bun.randomUUIDv7(), id: Bun.randomUUIDv7(), n: String(i).padStart(3, "0") }));
    await db.insert(spaces).values(many.map((x) => ({ id: x.spaceId, code: `many-${x.n}`, name: `Many ${x.n}`, status: x.n === "000" ? ("archived" as const) : ("active" as const) })));
    await db.insert(aidlcProjects).values(many.map((x) => ({ id: x.id, spaceId: x.spaceId, name: `A project ${x.n}`, repoPath: `many-${x.n}` })));
    // By name both projects with a request come last: "Other app" and "Tasks app".
    const s = await json(await home(f.token.ana));
    const listed = s.projects.map((x: { name: string }) => x.name) as string[];
    expect([listed.length, s.projectsLeftOut]).toEqual([HOME_PROJECTS_MAX, 7]);
    expect(listed.slice(0, 2)).toEqual(["Other app", "Tasks app"]);
    // An archived one is the first to be left out.
    expect(listed).not.toContain("A project 000");
    expect(s.needsAction.total).toBe(2);
    const decisions = await json(await call("GET", "/v1/aidlc/decisions", { token: f.token.ana }));
    expect(decisions.items.map((x: { projectName: string }) => x.projectName).sort()).toEqual(["Other app", "Tasks app"]);
    // Everything fits: nothing is said to be left out.
    expect((await json(await home(f.token.owen))).projectsLeftOut).toBe(0);
  });

  it("each project says whether its space is archived (a field only: Home still lists it)", async () => {
    await db.update(spaces).set({ status: "archived" }).where(eq(spaces.id, f.otherSpaceId));
    const got = await json(await home(f.superadmin));
    expect(Object.fromEntries(got.projects.map((x: { name: string; archived: boolean }) => [x.name, x.archived]))).toEqual({ "Tasks app": false, "Other app": true });
  });

  it("each project names its members (the first five by name, display names only) and whether it is below the minimum team", async () => {
    const s = await json(await home(f.token.dimas));
    // Q17: Ana is the app's Admin, not a member of the project's space.
    expect(s.projects[0].members).toEqual({ names: ["Dimas", "Eko", "Mira", "Obi", "Owen"], total: 7 });
    expect(s.projects[0].notLive).toBeNull();
    expect(JSON.stringify(s.projects[0].members)).not.toContain(f.ids.ana);
    // Fewer Members is fine since PRD 0.78; no Product Owner is the gap the project page names.
    await db.delete(spaceMembers).where(and(eq(spaceMembers.spaceId, f.spaceId), eq(spaceMembers.role, "aidlc_member"), inArray(spaceMembers.userId, [f.ids.eko, f.ids.reza])));
    expect((await json(await home(f.token.dimas))).projects[0].notLive).toBeNull();
    await db.delete(spaceMembers).where(and(eq(spaceMembers.spaceId, f.spaceId), eq(spaceMembers.role, "aidlc_owner")));
    expect((await json(await home(f.token.dimas))).projects[0].notLive).toEqual({ code: "owner", owners: 0, approvers: 0 });
  });

  it("Home v4 (PRD 0.83): the Runs card reads the window the query names, from rows ended up to 60 days ago; a bad range is 400", async () => {
    // Two more runs in Tasks app, ended 20 days ago: the 30-day window counts them, which needs rows older than a week.
    await place(f.spaceId, a, 2, verified);
    await place(f.spaceId, a, 3, verified);
    await db.update(aidlcRuns).set({ stage: "rejected", updatedAt: new Date(T - 20 * 24 * 3_600_000) }).where(and(eq(aidlcRuns.projectId, a), inArray(aidlcRuns.number, [2, 3])));
    const s = await json(await home(f.token.owen, "?range=30d"));
    expect(s.runs).toMatchObject({ range: "30d", started: 3 });
    expect(s.runs.dots.map((d: { number: number }) => d.number)).toEqual([1, 2, 3]);
    expect(s.projects[0].hourly).toHaveLength(24);
    expect(s.needsAction.items[0].yours).toBe(false);
    expect((await json(await home(f.token.owen))).runs.range).toBe("today");
    expect((await home(f.token.owen, "?range=week")).status).toBe(400);
  });

  it("no day cap (PRD 1.27): the Owner sees today's spend and nothing over a cap, also with an old cap set on the project", async () => {
    // The run spent $1 today; the column of the old $0.10 day cap is ignored.
    await db.update(aidlcProjects).set({ dayCapCents: 10 }).where(eq(aidlcProjects.id, a));
    const owen = await json(await home(f.token.owen));
    expect(owen.runs.spentUsd).toBe(1);
    expect(owen.runs).not.toHaveProperty("capUsd");
    expect(owen.tiles).not.toHaveProperty("budget");
    expect(owen.projects[0]).not.toHaveProperty("overDayCap");
  });

  it("today's spend holds what was drawn in Figma today, of the part asked for", async () => {
    const [x] = await db.select({ id: aidlcRuns.id, spaceId: aidlcRuns.spaceId }).from(aidlcRuns).where(eq(aidlcRuns.projectId, a)).limit(1);
    const drawn = (at: Date, costUsd: number) => ({ id: Bun.randomUUIDv7(), spaceId: x!.spaceId, projectId: a, runId: x!.id, state: "failed", reason: "pictures", screens: [], startedAt: at, finishedAt: at, costUsd });
    await db.insert(aidlcDesigns).values([drawn(new Date(), 1.13), drawn(new Date(Date.now() - 2 * 86_400_000), 5)]);
    expect((await json(await home(f.token.owen))).runs.spentUsd).toBe(2.13);
    expect((await json(await home(f.token.owen, `?projectId=${a}&part=nowhere`))).runs.spentUsd).toBe(0);
  });

  it("a Superadmin reads every space; a member with no AI-DLC role anywhere sees an empty Home; no session is 401", async () => {
    const s = await json(await home(f.superadmin));
    expect(s.projects.map((p: { name: string }) => p.name).sort()).toEqual(["Other app", "Tasks app"]);
    // What waits for an Admin waits for them too: they may decide it (keputusan 21).
    expect(s.needsAction.total).toBe((await json(await home(f.token.ana))).needsAction.total);
    const mira = await json(await home(f.token.mira));
    expect(mira).toMatchObject({ needsAction: { total: 0 }, projects: [], tiles: { projects: { active: 0, total: 0 } } });
    expect((await home("")).status).toBe(401);
  });

  it("the top bar's mode and kill switch banner: live per project, and who turned the switch on and when, a non-member by name too", async () => {
    const [admin] = await db.select({ id: users.id, name: users.name }).from(users).where(eq(users.username, "superadmin"));
    const at = new Date("2026-12-17T07:02:00.000Z");
    await db.update(aidlcProjects).set({ live: true, killedAt: at, killedBy: admin!.id, killReason: "Checking a leak" }).where(eq(aidlcProjects.id, a));
    const [p] = (await json(await home(f.token.dimas))).projects;
    expect(p).toMatchObject({ name: "Tasks app", live: true, killed: true, kill: { at: at.toISOString(), byName: admin!.name } });
    await db.update(aidlcProjects).set({ live: false, killedAt: null, killedBy: null, killReason: null }).where(eq(aidlcProjects.id, a));
    expect((await json(await home(f.token.dimas))).projects[0]).toMatchObject({ live: false, killed: false, kill: null });
  });

  it("the project filter narrows every part; a project outside the caller's spaces is the same as none", async () => {
    expect((await json(await home(f.superadmin, `?projectId=${a}`))).projects.map((p: { name: string }) => p.name)).toEqual(["Tasks app"]);
    expect((await json(await home(f.token.dimas, `?projectId=${b}`))).projects).toEqual([]);
    expect((await home(f.token.dimas, "?projectId=nope")).status).toBe(400);
  });

  it("parts (PRD 0.85): each project lists its parts with their open runs; part= narrows the project's runs to one part", async () => {
    await place(f.spaceId, a, 2, verified);
    await db.update(aidlcRuns).set({ area: "shop" }).where(and(eq(aidlcRuns.projectId, a), eq(aidlcRuns.number, 2)));
    await db.insert(aidlcParts).values([
      { id: Bun.randomUUIDv7(), spaceId: f.spaceId, projectId: a, key: "shop", name: "Shop pages and cart", sentence: "What customers see.", paths: ["src/shop/"], position: 0 },
      { id: Bun.randomUUIDv7(), spaceId: f.spaceId, projectId: a, key: "staff", name: "Staff dashboard", sentence: "The back office.", paths: ["src/admin/"], position: 1 },
    ]);
    const all = await json(await home(f.token.dimas));
    expect(all.projects.find((p: { id: string }) => p.id === a).parts).toEqual([{ id: "shop", name: "Shop pages and cart", active: 1 }, { id: "staff", name: "Staff dashboard", active: 0 }]);
    expect(all.tiles.openRequests).toBe(2);
    const shop = await json(await home(f.token.dimas, `?projectId=${a}&part=shop`));
    expect(shop.tiles.openRequests).toBe(1);
    // A part without the project, or a malformed one, is 400 before anything is read.
    expect((await home(f.token.dimas, "?part=shop")).status).toBe(400);
    expect((await home(f.token.dimas, `?projectId=${a}&part=Shop!`)).status).toBe(400);
  });

  it("a released or rolled back request is over: its part does not count it, and it stands in nobody's way", async () => {
    await db.insert(aidlcParts).values([{ id: Bun.randomUUIDv7(), spaceId: f.spaceId, projectId: a, key: "shop", name: "Shop pages and cart", sentence: "What customers see.", paths: ["src/shop/"], position: 0 }]);
    for (const [n, stage] of [[2, "live"], [3, "rolledBack"], [4, "building"]] as const) await place(f.spaceId, a, n, (r) => ({ ...verified(r), stage }));
    await db.update(aidlcRuns).set({ area: "shop" }).where(eq(aidlcRuns.projectId, a));
    // Run 1 waits at its final approval and run 4 is being built.
    expect((await json(await home(f.token.dimas))).projects.find((p: { id: string }) => p.id === a).parts).toEqual([{ id: "shop", name: "Shop pages and cart", active: 2 }]);
    expect((await db.transaction((tx) => slotRuns(tx, a))).map((x) => x.number).sort()).toEqual([1, 4]);
  });
});

// The run page's address is /aidlc/requests/<run id> (PRD 12.4, design ruling: option B). Every run read is space-scoped, so
// the page first asks where the run lives: only in the spaces where the caller holds aidlc.view, else 404 like an unknown id.
describe("GET /v1/aidlc/projects/:id (where a project lives)", () => {
  const where = (token: string | undefined, id: string) => call("GET", `/v1/aidlc/projects/${id}`, { token });
  it("answers the project's space to a caller who holds aidlc.view there", async () => {
    const res = await where(f.token.dimas, a);
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ id: a, spaceId: f.spaceId });
  });
  it("a project in a space where the caller holds no aidlc.view is 404, the same as an unknown id (IDOR)", async () => {
    const other = await where(f.token.dimas, b), unknown = await where(f.token.dimas, Bun.randomUUIDv7());
    expect([other.status, unknown.status]).toEqual([404, 404]);
    expect(await json(other)).toEqual(await json(unknown));
  });
  it("a Superadmin finds any project; a non-UUID id is 404; no session is 401", async () => {
    expect((await json(await where(f.superadmin, b))).spaceId).toBe(f.otherSpaceId);
    expect((await where(f.token.dimas, "not-a-uuid")).status).toBe(404);
    expect((await where(undefined, a)).status).toBe(401);
  });
});

describe("GET /v1/aidlc/runs/:id (where a run lives)", () => {
  const runIn = async (projectId: string) => (await db.select({ id: aidlcRuns.id }).from(aidlcRuns).where(eq(aidlcRuns.projectId, projectId)))[0]!.id;
  const where = (token: string | undefined, id: string) => call("GET", `/v1/aidlc/runs/${id}`, { token });
  it("answers the run's space and project to a caller who holds aidlc.view there", async () => {
    const id = await runIn(a);
    const res = await where(f.token.dimas, id);
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ id, spaceId: f.spaceId, projectId: a, number: 1 });
  });
  it("a run in a space where the caller holds no aidlc.view is 404, the same as an unknown id (IDOR)", async () => {
    const other = await where(f.token.dimas, await runIn(b));
    const unknown = await where(f.token.dimas, Bun.randomUUIDv7());
    expect([other.status, unknown.status]).toEqual([404, 404]);
    expect(await json(other)).toEqual(await json(unknown));
  });
  it("a Superadmin finds a run in any space", async () => {
    expect((await json(await where(f.superadmin, await runIn(b)))).spaceId).toBe(f.otherSpaceId);
  });
  it("a non-UUID id is 404; no session is 401", async () => {
    expect((await where(f.token.dimas, "not-a-uuid")).status).toBe(404);
    expect((await where(undefined, await runIn(a))).status).toBe(401);
  });
});
