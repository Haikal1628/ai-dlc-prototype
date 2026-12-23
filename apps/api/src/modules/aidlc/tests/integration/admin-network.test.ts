// F-B5, PRD §12.10.3 and FR-UI-25: Insights / Results, the combined network. The app's Admins read where work gets stuck
// across the runs Results counts (live and recorded, never a simulation), and the runs behind one line.
import { beforeEach, describe, expect, it } from "bun:test";
import { makeEvent, type RunEvent } from "@starterkit/shared/aidlc/events";
import type { Actor } from "@starterkit/shared/aidlc/run";
import type { AdminNetworkDto, AdminNetworkRunPage } from "@starterkit/shared/contracts/aidlc-admin";
import { call, platformAdmin } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { aidlcProjects, aidlcRunEvents, aidlcRuns } from "../../schema";
import { aidlcFixture } from "./fixture";

const URL = "/v1/aidlc/admin/results/network";
const RUNS = `${URL}/runs`;
let f: Awaited<ReturnType<typeof aidlcFixture>>;
let admin: string;
let shop: string, tasks: string;

type Step = [Actor, string, Partial<RunEvent>?];
/** One run with its events in order; `seqs` writes other seq numbers (a gap), `count` another event count on the run. */
async function run(i: { spaceId: string; projectId: string; number: number; source: "live" | "simulation" | "recorded"; daysAgo: number; steps: Step[]; seqs?: number[]; count?: number }) {
  const id = Bun.randomUUIDv7();
  const start = Date.now() - i.daysAgo * 86_400_000;
  await db.insert(aidlcRuns).values({
    id, spaceId: i.spaceId, projectId: i.projectId, number: i.number, title: `Request ${i.number}`, requester: f.ids.rina, stage: "intake", source: i.source,
    seq: i.count ?? i.steps.length, record: { run: { id: i.number } }, createdAt: new Date(start),
  });
  const events: RunEvent[] = i.steps.map(([actor, title, extra], k) => ({
    ...makeEvent({ run: i.number, seq: i.seqs?.[k] ?? k + 1, at: start + k * 60_000, actor, kind: "step", title, text: "", policyVersion: "1" }), ...extra,
  }));
  if (events.length) await db.insert(aidlcRunEvents).values(events.map((e) => ({ spaceId: i.spaceId, runId: id, seq: e.seq, at: new Date(e.at), event: e })));
  return id;
}
/** CI fails twice, the second time at its limit, and the run parks at the gate: one send-back, one parking. */
const stuck: Step[] = [["Owner", "Request sent"], ["Builder", "Change pushed"], ["CI", "CI failed (1/2)"], ["Orchestrator", "Retry at high effort"], ["CI", "CI failed (2/2)"], ["Orchestrator", "Run parked"]];
const fine: Step[] = [["Owner", "Request sent"], ["Builder", "Change pushed"], ["CI", "CI green"], ["QA", "QA verdict: PASS"]];

/** A row written under an event schema this app does not know: it does not parse. */
const UNKNOWN_SCHEMA = { v: 99 } as unknown as Partial<RunEvent>;
const net = async (q = "", token = admin) => (await (await call("GET", `${URL}${q}`, { token })).json()) as AdminNetworkDto;
const line = (n: AdminNetworkDto, key: string) => n.lines.find((l) => l.key === key);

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

describe("who reads the combined network", () => {
  it("signed out is 401; a Product Owner, a Member and a non-AI-DLC user are 403, on both routes", async () => {
    for (const u of [URL, `${RUNS}?line=ci>builder`]) {
      expect((await call("GET", u, {})).status).toBe(401);
      for (const who of ["owen", "rina", "obi", "mira"] as const) expect((await call("GET", u, { token: f.token[who] })).status, who).toBe(403);
    }
  });

  it("the 403 comes before any read; an Admin naming an unknown project is 404", async () => {
    const q = `?projectId=${Bun.randomUUIDv7()}`;
    expect((await call("GET", `${URL}${q}`, { token: f.token.owen })).status).toBe(403);
    expect((await call("GET", `${URL}${q}`, { token: f.token.ana })).status).toBe(404);
    expect((await call("GET", `${RUNS}${q}&line=ci>builder`, { token: f.token.ana })).status).toBe(404);
  });

  it("a bad range or line is 400 before the session is read", async () => {
    expect((await call("GET", `${URL}?range=1y`, {})).status).toBe(400);
    expect((await call("GET", RUNS, {})).status).toBe(400);
    expect((await call("GET", `${RUNS}?line=${encodeURIComponent("ci>builder;drop")}`, {})).status).toBe(400);
  });
});

describe("the lines", () => {
  it("adds up the live and recorded runs of the range, never a simulation; a log with a gap is unread, not guessed at", async () => {
    await run({ spaceId: f.spaceId, projectId: shop, number: 1, source: "live", daysAgo: 1, steps: stuck });
    await run({ spaceId: f.otherSpaceId, projectId: tasks, number: 1, source: "recorded", daysAgo: 2, steps: fine });
    await run({ spaceId: f.spaceId, projectId: shop, number: 2, source: "simulation", daysAgo: 1, steps: stuck });
    await run({ spaceId: f.spaceId, projectId: shop, number: 3, source: "live", daysAgo: 45, steps: stuck });
    await run({ spaceId: f.spaceId, projectId: shop, number: 4, source: "live", daysAgo: 1, steps: fine, seqs: [1, 2, 4, 5] });

    const n = await net();
    expect(n).toMatchObject({ range: "30d", capped: false, read: 2, unread: 1, desks: ["owner", "builder", "ci", "qa"] });
    expect(line(n, "owner>builder")).toMatchObject({ kind: "handoff", times: 2, runs: 2 });
    expect(line(n, "ci>builder")).toMatchObject({ kind: "back", times: 1, runs: 1 });
    expect(line(n, "ci>parked")).toMatchObject({ kind: "parked", times: 1, runs: 1 });
    expect(line(n, "ci>qa")).toMatchObject({ times: 1, runs: 1 });

    expect((await net("?range=90d")).lines.find((l) => l.key === "ci>builder")).toMatchObject({ times: 2, runs: 2 });
    expect(await net(`?projectId=${tasks}`)).toMatchObject({ read: 1, unread: 0 });
  });

  it("a log missing its last events, or with a row that cannot be read, is unread too", async () => {
    await run({ spaceId: f.spaceId, projectId: shop, number: 1, source: "live", daysAgo: 1, steps: fine, count: 6 });
    await run({ spaceId: f.spaceId, projectId: shop, number: 2, source: "live", daysAgo: 1, steps: [...fine.slice(0, 3), ["QA", "QA verdict: PASS", UNKNOWN_SCHEMA]] });
    await run({ spaceId: f.spaceId, projectId: shop, number: 3, source: "live", daysAgo: 1, steps: fine });
    expect(await net()).toMatchObject({ read: 1, unread: 2 });
  });

  it("no project at all: an empty network, no error", async () => {
    await db.delete(aidlcProjects);
    expect(await net()).toMatchObject({ desks: [], lines: [], read: 0, unread: 0 });
  });
});

describe("the runs behind one line", () => {
  it("pages the runs one line counts, newest first, each with how many times it used the line; project and range hold", async () => {
    const older = await run({ spaceId: f.spaceId, projectId: shop, number: 1, source: "live", daysAgo: 3, steps: stuck });
    const newer = await run({ spaceId: f.otherSpaceId, projectId: tasks, number: 7, source: "recorded", daysAgo: 1, steps: [...fine.slice(0, 2), ["CI", "CI failed (1/2)"], ["Orchestrator", "Retry at high effort"], ["CI", "CI green"]] });
    await run({ spaceId: f.spaceId, projectId: shop, number: 2, source: "live", daysAgo: 2, steps: fine });
    await run({ spaceId: f.spaceId, projectId: shop, number: 3, source: "simulation", daysAgo: 1, steps: stuck });

    const page = (await (await call("GET", `${RUNS}?line=ci>builder`, { token: admin })).json()) as AdminNetworkRunPage;
    expect(page).toMatchObject({ total: 2, page: 1, pageSize: 15 });
    expect(page.items.map((x) => [x.id, x.projectName, x.number, x.times])).toEqual([[newer, "Tasks app", 7, 1], [older, "Shop admin", 1, 1]]);

    const shopOnly = (await (await call("GET", `${RUNS}?line=ci>builder&projectId=${shop}`, { token: admin })).json()) as AdminNetworkRunPage;
    expect(shopOnly.items.map((x) => x.id)).toEqual([older]);
    const none = (await (await call("GET", `${RUNS}?line=security>builder`, { token: admin })).json()) as AdminNetworkRunPage;
    expect(none).toEqual({ items: [], total: 0, page: 1, pageSize: 15 });
  });
});
