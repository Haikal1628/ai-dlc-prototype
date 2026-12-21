// Q9, PRD "Area admin": Insights / Results. The app's Admins (global role Admin or Superadmin) read the five decision
// metrics across every AI-DLC project; live and practice runs (simulated and recorded) are never mixed in one number.
import { beforeEach, describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { makeEvent, type RunEvent } from "@starterkit/shared/aidlc/events";
import type { AdminResultsDto } from "@starterkit/shared/contracts/aidlc-admin";
import { call, platformAdmin } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { roles, userRoles } from "../../../rbac";
import { users } from "../../../users";
import { aidlcProjects, aidlcRunEvents, aidlcRuns } from "../../schema";
import { aidlcFixture } from "./fixture";

const URL = "/v1/aidlc/admin/results";
const MIN = 60_000;
let f: Awaited<ReturnType<typeof aidlcFixture>>;
let admin: string;
let shop: string, tasks: string;

const json = async (r: Response) => (await r.json()) as AdminResultsDto;

/** One run with its events: titles at minutes after `start`. */
async function run(i: { spaceId: string; projectId: string; number: number; title: string; source: "live" | "simulation" | "recorded"; daysAgo: number; steps: [number, string, number?][] }) {
  const id = Bun.randomUUIDv7();
  const start = Date.now() - i.daysAgo * 86_400_000;
  await db.insert(aidlcRuns).values({
    id, spaceId: i.spaceId, projectId: i.projectId, number: i.number, title: i.title, requester: f.ids.rina, stage: "intake", source: i.source, seq: i.steps.length,
    record: { run: { id: i.number } }, createdAt: new Date(start),
  });
  const events: RunEvent[] = i.steps.map(([min, title, cost], k) => ({
    ...makeEvent({ run: i.number, seq: k + 1, at: start + min * MIN, actor: /approved|rejected/.test(title) ? "Owner" : "Orchestrator", kind: "step", title, text: "", policyVersion: "1" }),
    ...(cost != null ? { cost } : {}),
  }));
  if (events.length) await db.insert(aidlcRunEvents).values(events.map((e) => ({ spaceId: i.spaceId, runId: id, seq: e.seq, at: new Date(e.at), event: e })));
}
const merged = (cost: number): [number, string, number?][] => [
  [0, "Request sent"], [1, "Code and self-tests pushed (effort medium)", cost], [2, "CI green"], [3, "QA verdict: PASS"], [4, "Verified PR: waiting for G2"], [34, "G2 approved"], [35, "Merged"],
];
const rejected: [number, string, number?][] = [[0, "Request sent"], [1, "Waiting for G1"], [61, "G1 rejected"]];

beforeEach(async () => {
  f = await aidlcFixture();
  await db.delete(aidlcProjects);
  admin = await platformAdmin();
  shop = Bun.randomUUIDv7(); tasks = Bun.randomUUIDv7();
  await db.insert(aidlcProjects).values([
    { id: shop, spaceId: f.spaceId, name: "Shop admin", repoPath: "shop" },
    { id: tasks, spaceId: f.otherSpaceId, name: "Tasks app", repoPath: "tasks" },
  ]);
});

describe("who reads Insights / Results", () => {
  it("signed out is 401; a Product Owner, a Member, a Member with no permissions and a non-AI-DLC user are 403", async () => {
    expect((await call("GET", URL, {})).status).toBe(401);
    for (const who of ["owen", "rina", "obi", "mira"] as const) expect((await call("GET", URL, { token: f.token[who] })).status, who).toBe(403);
  });

  it("the 403 comes before any read: a non-Admin naming an unknown project is 403, an Admin 404", async () => {
    const q = `${URL}?projectId=${Bun.randomUUIDv7()}`;
    expect((await call("GET", q, { token: f.token.owen })).status).toBe(403);
    expect((await call("GET", q, { token: f.token.ana })).status).toBe(404);
  });

  it("an out-of-range query is 400 before the session is read", async () => {
    expect((await call("GET", `${URL}?range=1y`, {})).status).toBe(400);
    expect((await call("GET", `${URL}?kind=mixed`, { token: admin })).status).toBe(400);
  });

  it("the global Admin and the Superadmin read it, across both spaces; an Admin whose role is removed is 403 on the next request", async () => {
    for (const token of [admin, f.token.ana, f.superadmin]) {
      const r = await call("GET", URL, { token });
      expect(r.status).toBe(200);
      expect((await json(r)).projects.map((p) => p.name)).toEqual(["Shop admin", "Tasks app"]);
    }
    const [u] = await db.select({ id: users.id }).from(users).where(eq(users.username, "platform"));
    const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, "Admin"));
    await db.delete(userRoles).where(and(eq(userRoles.userId, u!.id), eq(userRoles.roleId, role!.id)));
    expect((await call("GET", URL, { token: admin })).status).toBe(403);
  });
});

describe("the numbers", () => {
  it("live by default once the range holds a live run; practice counts simulated and recorded runs; never mixed", async () => {
    await run({ spaceId: f.spaceId, projectId: shop, number: 1, title: "Add due dates", source: "live", daysAgo: 1, steps: merged(0.5) });
    await run({ spaceId: f.spaceId, projectId: shop, number: 2, title: "Sort by name", source: "live", daysAgo: 2, steps: rejected });
    await run({ spaceId: f.otherSpaceId, projectId: tasks, number: 1, title: "Dark mode", source: "simulation", daysAgo: 3, steps: merged(0.2) });
    await run({ spaceId: f.otherSpaceId, projectId: tasks, number: 2, title: "Old import", source: "recorded", daysAgo: 4, steps: merged(0.4) });
    await run({ spaceId: f.spaceId, projectId: shop, number: 3, title: "Too old", source: "live", daysAgo: 45, steps: merged(9) });

    const live = await json(await call("GET", URL, { token: admin }));
    expect(live).toMatchObject({ range: "30d", kind: "live", kinds: { live: 2, practice: 2 }, capped: false, cap: 2000 });
    expect(live.total).toMatchObject({ runs: 2, settled: 2, delivered: 1, cost: 0.5, cvd: 0.5, waitMinutes: 30 });
    expect(live.byProject).toHaveLength(1);
    expect(live.byProject[0]).toMatchObject({ name: "Shop admin", runs: 2, delivered: 1, waitLongest: { step: "planApproval", share: 60 / 96 } });

    const practice = await json(await call("GET", `${URL}?kind=practice`, { token: admin }));
    expect(practice.total).toMatchObject({ runs: 2, delivered: 2 });
    expect(practice.total.cvd).toBeCloseTo(0.3, 6);
    expect(practice.byProject.map((p) => p.name)).toEqual(["Tasks app"]);

    const wide = await json(await call("GET", `${URL}?range=90d`, { token: admin }));
    expect(wide.total.runs).toBe(3);
  });

  it("with no live run the default is practice; one project narrows the counts and the table", async () => {
    await run({ spaceId: f.otherSpaceId, projectId: tasks, number: 1, title: "Dark mode", source: "simulation", daysAgo: 1, steps: merged(0.2) });
    await run({ spaceId: f.spaceId, projectId: shop, number: 1, title: "Due dates", source: "simulation", daysAgo: 1, steps: rejected });
    const all = await json(await call("GET", URL, { token: admin }));
    expect(all).toMatchObject({ kind: "practice", kinds: { live: 0, practice: 2 } });
    const one = await json(await call("GET", `${URL}?projectId=${tasks}`, { token: admin }));
    expect(one).toMatchObject({ kinds: { live: 0, practice: 1 }, total: { runs: 1, delivered: 1 } });
    expect(one.byProject.map((p) => p.name)).toEqual(["Tasks app"]);
    expect(one.projects).toHaveLength(2);
  });

  it("at most the latest 2,000 runs: capped says so and the oldest is left out; an explicit kind and project hold", async () => {
    // The oldest run is the only one that made it into the app: it counts only when the cap does not cut it.
    await run({ spaceId: f.otherSpaceId, projectId: tasks, number: 1, title: "Oldest", source: "simulation", daysAgo: 3, steps: merged(0.5) });
    const newer = Date.now() - 2 * 86_400_000;
    await db.insert(aidlcRuns).values(Array.from({ length: 2000 }, (_, k) => ({
      id: Bun.randomUUIDv7(), spaceId: f.otherSpaceId, projectId: tasks, number: k + 2, title: `Request ${k + 2}`, requester: f.ids.rina,
      stage: "intake" as const, source: "simulation" as const, seq: 0, record: { run: { id: k + 2 } }, createdAt: new Date(newer + k * 1000),
    })));
    const r = await json(await call("GET", `${URL}?kind=practice&projectId=${tasks}`, { token: admin }));
    expect(r).toMatchObject({ kind: "practice", capped: true, cap: 2000, kinds: { live: 0, practice: 2001 }, total: { runs: 2000, delivered: 0 } });
    await db.delete(aidlcRuns).where(and(eq(aidlcRuns.projectId, tasks), eq(aidlcRuns.number, 2001)));
    const after = await json(await call("GET", `${URL}?kind=practice&projectId=${tasks}`, { token: admin }));
    expect(after).toMatchObject({ capped: false, total: { runs: 2000, delivered: 1 } });
    const live = await json(await call("GET", `${URL}?kind=live&projectId=${tasks}`, { token: admin }));
    expect(live).toMatchObject({ kind: "live", capped: false, total: { runs: 0 }, byProject: [] });
  });

  it("no project at all: empty numbers, no error", async () => {
    await db.delete(aidlcProjects);
    const r = await json(await call("GET", URL, { token: admin }));
    expect(r).toMatchObject({ kind: "practice", projects: [], byProject: [], total: { runs: 0, cvd: null, waitMinutes: null } });
  });
});
