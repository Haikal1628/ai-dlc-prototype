// Q10, PRD "Area admin", 1.27: Insights / Spending. The app's Admins read what the live and recorded runs cost, by when it
// was spent, with no limit to set it against, and a server list of each request's cost.
import { beforeEach, describe, expect, it } from "bun:test";
import { jakartaDayStart } from "@starterkit/shared/aidlc/caps";
import type { AdminSpendingDto, AdminSpendRequestPage } from "@starterkit/shared/contracts/aidlc-admin";
import { call, platformAdmin } from "../../../../../test/helpers/app";
import { and, eq } from "drizzle-orm";
import { db } from "../../../../kernel/db";
import { aidlcDesigns, aidlcProjects, aidlcRuns } from "../../schema";
import { aidlcFixture } from "./fixture";

const URL = "/v1/aidlc/admin/spending";
const LIST = "/v1/aidlc/admin/spending/requests";
const DAY = 86_400_000;
let f: Awaited<ReturnType<typeof aidlcFixture>>;
let admin: string;
let shop: string, tasks: string;
const today = () => jakartaDayStart(Date.now());

/** One run whose log spends `costs` ([ms, usd]); `updatedAt` is its last cost. */
async function run(i: { projectId: string; spaceId?: string; number: number; title?: string; stage?: string; source?: "live" | "simulation" | "recorded"; costs: ([number, number] | [number, number, string])[]; reworks?: number; replans?: number; lost?: number; from?: string }) {
  const log = [
    ...i.costs.map(([at, cost, actor]) => ({ actor: actor ?? "Builder", title: "Code and self-tests pushed", text: "", at, cost })),
    ...(i.lost === undefined ? [] : [{ actor: "Orchestrator", title: "Step interrupted, cost unknown", text: "", at: i.lost }]),
  ];
  const last = Math.max(...log.map((e) => e.at));
  await db.insert(aidlcRuns).values({
    id: Bun.randomUUIDv7(), spaceId: i.spaceId ?? f.spaceId, projectId: i.projectId, number: i.number, title: i.title ?? `Request ${i.number}`, requester: f.ids.rina,
    stage: i.stage ?? "merged", source: i.source ?? "live", seq: log.length,
    record: { run: { log, from: i.from ?? null, costLowerBound: i.lost !== undefined, totals: { ci: 0, reworks: i.reworks ?? 0, replans: i.replans ?? 0 } } },
    createdAt: new Date(last), updatedAt: new Date(last),
  });
}

beforeEach(async () => {
  f = await aidlcFixture();
  await db.delete(aidlcProjects);
  admin = await platformAdmin();
  shop = Bun.randomUUIDv7(); tasks = Bun.randomUUIDv7();
  await db.insert(aidlcProjects).values([
    { id: shop, spaceId: f.spaceId, name: "Shop admin", repoPath: "shop", dayCapCents: 500, runCapCents: 50 },
    { id: tasks, spaceId: f.otherSpaceId, name: "Tasks app", repoPath: "tasks" },
  ]);
});

describe("who reads Insights / Spending", () => {
  it("signed out is 401; a Product Owner, a Member, a Member with no permissions and a non-AI-DLC user 403, on both routes and the CSV", async () => {
    for (const url of [URL, LIST, `${LIST}?format=csv`]) {
      expect((await call("GET", url, {})).status).toBe(401);
      for (const who of ["owen", "rina", "obi", "mira"] as const) expect((await call("GET", url, { token: f.token[who] })).status, `${url} ${who}`).toBe(403);
    }
  });
  it("403 before any read; an Admin naming an unknown project is 404; a bad query 400 before the session", async () => {
    for (const url of [URL, LIST]) {
      const q = `${url}?projectId=${Bun.randomUUIDv7()}`;
      expect((await call("GET", q, { token: f.token.owen })).status).toBe(403);
      expect((await call("GET", q, { token: f.token.ana })).status).toBe(404);
      expect((await call("GET", `${url}?range=1y`, {})).status).toBe(400);
    }
    expect((await call("GET", `${LIST}?outcome=lost`, {})).status).toBe(400);
  });
});

describe("the summary", () => {
  it("adds up today, the range and the range before by when the money was spent; no limit (PRD 1.27), no simulation", async () => {
    const t = today();
    await run({ projectId: shop, number: 1, costs: [[t + 1, 2], [t - 3 * DAY, 1.5], [t - 40 * DAY, 4]] });
    await run({ projectId: tasks, spaceId: f.otherSpaceId, number: 2, stage: "rejected", costs: [[t - DAY, 12]] });
    const before = (await (await call("GET", URL, { token: admin })).json()) as AdminSpendingDto;
    // A simulation, finished or rejected, moves no number: not the sums or the wasted share (the cost of each change
    // reads sentLogs, filtered as Results, admin-results.test.ts).
    await run({ projectId: shop, number: 3, source: "simulation", costs: [[t + 1, 99]] });
    await run({ projectId: shop, number: 4, source: "simulation", stage: "rejected", costs: [[t - DAY, 50]] });
    const d = (await (await call("GET", URL, { token: admin })).json()) as AdminSpendingDto;
    expect(d).toEqual(before);
    expect(d).not.toHaveProperty("limitUsd");
    expect([d.todayUsd, d.periodUsd, d.previousUsd, d.wastedUsd]).toEqual([2, 15.5, 4, 12]);
    expect(d.days).toHaveLength(30);
    expect(Object.keys(d.days[0]!)).toEqual(["day", "usd"]);
    expect(d.days.at(-1)!.usd).toBe(2);
    expect(d.days.at(-2)!.usd).toBe(12);
  });
  it("a recorded run counts with the live ones (decision 34); one project reads its own runs", async () => {
    const t = today();
    await run({ projectId: shop, number: 1, source: "recorded", costs: [[t + 1, 6]] });
    await run({ projectId: shop, number: 2, source: "simulation", costs: [[t + 1, 1]] });
    await run({ projectId: tasks, spaceId: f.otherSpaceId, number: 3, costs: [[t + 1, 2]] });
    const d = (await (await call("GET", `${URL}?projectId=${shop}`, { token: admin })).json()) as AdminSpendingDto;
    expect(d.todayUsd).toBe(6);
    expect(d.days.at(-1)).toEqual({ day: expect.any(String), usd: 6 });
  });
  it("sets the range against the days before up to the same hour, so part of today never meets a whole day", async () => {
    const back = Date.now() - 30 * DAY;
    await run({ projectId: shop, number: 1, costs: [[back - 600_000, 1]] });
    await run({ projectId: shop, number: 2, costs: [[back + 600_000, 7]] });
    await run({ projectId: shop, number: 3, costs: [[Date.now() - 1000, 0.5]] });
    const d = (await (await call("GET", URL, { token: admin })).json()) as AdminSpendingDto;
    expect(d.previousUsd).toBe(1);
  });
  it("a step's cost lost in the range makes the range's sums lower bounds; lost today, today's too", async () => {
    const t = today();
    await run({ projectId: shop, number: 1, lost: t - 40 * DAY, costs: [[t + 1, 1]] });
    const read = async () => (await (await call("GET", URL, { token: admin })).json()) as AdminSpendingDto;
    expect([(await read()).costLowerBound, (await read()).todayLowerBound]).toEqual([false, false]);
    await run({ projectId: shop, number: 2, lost: t - 3 * DAY, costs: [[t - 4 * DAY, 1]] });
    expect([(await read()).costLowerBound, (await read()).todayLowerBound]).toEqual([true, false]);
    await run({ projectId: shop, number: 3, lost: t + 2, costs: [[t + 1, 1]] });
    expect((await read()).todayLowerBound).toBe(true);
    expect((await read()).wastedLowerBound).toBe(false);
    await run({ projectId: shop, number: 4, stage: "rejected", lost: t - 2 * DAY, costs: [[t - 2 * DAY, 1]] });
    expect((await read()).wastedLowerBound).toBe(true);
    const page = (await (await call("GET", `${LIST}?q=%233`, { token: admin })).json()) as AdminSpendRequestPage;
    expect(page.items.map((x) => [x.number, x.costLowerBound])).toEqual([[3, true]]);
  });
});

describe("cost per agent (design, 23 Dec 2026)", () => {
  it("adds up what each agent spent in the range, most first, and names what each request spent most on", async () => {
    const t = today();
    await run({ projectId: shop, number: 1, costs: [[t + 1, 0.2, "Planner"], [t + 2, 0.5, "Builder"], [t + 3, 0.1, "QA"], [t - 40 * DAY, 3, "QA"]] });
    await run({ projectId: shop, number: 2, source: "recorded", costs: [[t + 1, 0.03, "Builder"], [t + 2, 0.04, "QA"]] });
    await run({ projectId: shop, number: 3, source: "simulation", costs: [[t + 1, 99, "Planner"]] });
    const d = (await (await call("GET", URL, { token: admin })).json()) as AdminSpendingDto;
    expect(d.byAgent).toEqual([{ actor: "Builder", usd: 0.53 }, { actor: "Planner", usd: 0.2 }, { actor: "QA", usd: 0.14 }]);
    const page = (await (await call("GET", LIST, { token: admin })).json()) as AdminSpendRequestPage;
    // A request's whole run, as its cost: #1 spent most on QA, 40 days ago.
    expect(page.items.map((x) => [x.number, x.most])).toEqual([[1, "QA"], [2, "QA"]]);
    const csv = await (await call("GET", `${LIST}?format=csv`, { token: admin })).text();
    expect(csv).toContain("Most spent on");
    expect(csv).toContain(",QA Engineer,");
  });
});

describe("drawings in Figma", () => {
  const drawing = async (o: { number: number; at: number; usd: number; project?: string; space?: string; lost?: boolean; state?: "failed" | "skipped" | "running" }) => {
    const [x] = await db.select({ id: aidlcRuns.id }).from(aidlcRuns).where(and(eq(aidlcRuns.projectId, o.project ?? shop), eq(aidlcRuns.number, o.number)));
    const state = o.state ?? "failed", time = new Date(o.at);
    await db.insert(aidlcDesigns).values({
      id: Bun.randomUUIDv7(), spaceId: o.space ?? f.spaceId, projectId: o.project ?? shop, runId: x!.id, state, reason: state === "failed" ? "pictures" : null, screens: [],
      startedAt: time, finishedAt: state === "running" ? null : time, costUsd: o.usd, costLowerBound: o.lost ?? false,
    });
  };
  const read = async (q = "") => (await (await call("GET", `${URL}${q}`, { token: admin })).json()) as AdminSpendingDto;

  it("have a line of their own and count in every sum on the day they ended, also a failed one and one still drawn", async () => {
    const t = today();
    await run({ projectId: shop, number: 1, costs: [[t - 3 * DAY, 0.5]] });
    await run({ projectId: tasks, spaceId: f.otherSpaceId, number: 2, stage: "killed", costs: [[t - 3 * DAY, 0.2]] });
    const was = await read();
    await drawing({ number: 1, at: t - DAY, usd: 1.136 });
    await drawing({ number: 1, at: t + 1, usd: 0.1, state: "skipped" });
    await drawing({ number: 1, at: t + 1, usd: 0.25, state: "running" });
    await drawing({ number: 1, at: t - 40 * DAY, usd: 3 });
    await drawing({ number: 2, at: t - 2 * DAY, usd: 0.4, project: tasks, space: f.otherSpaceId });
    const d = await read();
    expect([d.todayUsd, d.periodUsd, d.previousUsd, d.wastedUsd]).toEqual([0.35, 2.59, 3, 0.6]);
    expect(d.byAgent).toEqual([{ actor: "Figma", usd: 1.89 }, { actor: "Builder", usd: 0.7 }]);
    expect(d.days.slice(-3).map((x) => x.usd)).toEqual([0.4, 1.14, 0.35]);
    expect([d.cvd, d.costLowerBound]).toEqual([was.cvd, false]);
    expect((await read(`?projectId=${tasks}`)).byAgent).toEqual([{ actor: "Figma", usd: 0.4 }, { actor: "Builder", usd: 0.2 }]);
  });

  it("one cut before it said its cost makes the sums lower bounds", async () => {
    const t = today();
    await run({ projectId: shop, number: 1, costs: [[t - 3 * DAY, 0.5]] });
    await drawing({ number: 1, at: t - DAY, usd: 0, lost: true });
    expect([(await read()).costLowerBound, (await read()).todayLowerBound]).toEqual([true, false]);
  });
});

describe("Cost per request", () => {
  it("lists the requests that moved in the range with what happened, the whole cost (no cap, PRD 1.27) and the tries", async () => {
    const t = today();
    await run({ projectId: shop, number: 4, title: "Export invoices", costs: [[t - 50 * DAY, 0.1], [t + 1, 0.3]], reworks: 1, replans: 1 });
    await run({ projectId: shop, number: 5, stage: "parked", costs: [[t - 2 * DAY, 0.2]] });
    await run({ projectId: shop, number: 6, stage: "killed", costs: [[t - 60 * DAY, 9]] });
    const page = (await (await call("GET", LIST, { token: admin })).json()) as AdminSpendRequestPage;
    expect(page.total).toBe(2);
    expect(page.items.map((x) => [x.number, x.outcome, x.costUsd, x.tries])).toEqual([[4, "added", 0.4, 3], [5, "paused", 0.2, 1]]);
    expect(page.items[0]).not.toHaveProperty("capUsd");
    const paused = (await (await call("GET", `${LIST}?outcome=paused`, { token: admin })).json()) as AdminSpendRequestPage;
    expect(paused.items.map((x) => x.number)).toEqual([5]);
    const found = (await (await call("GET", `${LIST}?q=%234`, { token: admin })).json()) as AdminSpendRequestPage;
    expect(found.items.map((x) => x.number)).toEqual([4]);
  });
  it("each outcome filter picks exactly the rows whose outcome it names", async () => {
    const t = today();
    const stages = ["merged", "building", "g1", "parked", "rejected", "killed", "staging", "g3", "releasing", "live", "rolledBack"];
    for (const [k, stage] of stages.entries()) await run({ projectId: shop, number: k + 1, stage, costs: [[t + 1, 0.1]] });
    await run({ projectId: shop, number: 99, stage: "building", source: "recorded", costs: [[t + 1, 0.1]] });
    // Parked at the test server and at G3, then closed: rejected, but the change stays in main.
    await run({ projectId: shop, number: 12, stage: "rejected", from: "staging", costs: [[t + 1, 0.1]] });
    await run({ projectId: shop, number: 13, stage: "rejected", from: "g3", costs: [[t + 1, 0.1]] });
    const all = (await (await call("GET", `${LIST}?pageSize=25`, { token: admin })).json()) as AdminSpendRequestPage;
    // Past the merge is added: live, rolled back, or closed at a deploy step (Results counts all of them as merged).
    expect(all.items.filter((x) => x.outcome === "added").map((x) => x.number).sort((a, b) => a - b)).toEqual([1, 10, 11, 12, 13]);
    expect(all.items.filter((x) => x.outcome === "rejected").map((x) => x.number)).toEqual([5]);
    for (const o of ["added", "running", "waiting", "paused", "rejected", "stopped"]) {
      const page = (await (await call("GET", `${LIST}?pageSize=25&outcome=${o}`, { token: admin })).json()) as AdminSpendRequestPage;
      expect(page.items.map((x) => x.number).sort(), o).toEqual(all.items.filter((x) => x.outcome === o).map((x) => x.number).sort());
    }
  });
  it("the CSV is the filtered list as a file, its cells neutralized", async () => {
    await run({ projectId: shop, number: 8, title: "=HYPERLINK(1)", costs: [[today() + 1, 0.25]] });
    const r = await call("GET", `${LIST}?format=csv`, { token: admin });
    expect(r.headers.get("content-type")).toContain("text/csv");
    expect(r.headers.get("content-disposition")).toContain("cost-per-request-");
    const text = await r.text();
    expect(text.replace(/^\uFEFF/, "").split(/\r?\n/)[0]).toBe("Request,Title,Project,What happened,Cost (USD),Cost is a lower bound,Tries,Most spent on,Last moved (UTC)");
    expect(text).toContain("#8,'=HYPERLINK(1),Shop admin,Added to the app,0.25,no,1,Software Engineer,");
  });
  it("the CSV keeps every choice of the list: project, range, outcome and search; a simulation is never in it", async () => {
    const t = today();
    await run({ projectId: shop, number: 1, title: "Fix totals", stage: "parked", costs: [[t + 1, 0.1]] });
    await run({ projectId: shop, number: 2, title: "Fix labels", stage: "merged", costs: [[t + 1, 0.1]] });
    await run({ projectId: shop, number: 3, title: "Fix totals again", stage: "parked", costs: [[t - 20 * DAY, 0.1]] });
    await run({ projectId: tasks, spaceId: f.otherSpaceId, number: 4, title: "Fix totals", stage: "parked", costs: [[t + 1, 0.1]] });
    await run({ projectId: shop, number: 5, title: "Fix totals", stage: "parked", source: "simulation", costs: [[t + 1, 0.1]] });
    const q = `projectId=${shop}&range=7d&outcome=paused&q=totals`;
    const page = (await (await call("GET", `${LIST}?${q}`, { token: admin })).json()) as AdminSpendRequestPage;
    expect(page.items.map((x) => x.number)).toEqual([1]);
    const lines = (await (await call("GET", `${LIST}?${q}&format=csv`, { token: admin })).text()).trim().split(/\r?\n/);
    expect(lines.slice(1).map((l) => l.split(",")[0])).toEqual(["#1"]);
  });
});
