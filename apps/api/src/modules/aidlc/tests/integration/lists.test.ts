// The Requests and Decisions pages (PRD 12.4, decision 0.31): cross-space GETs read like Home, through withSpace over the
// caller's spaces where they hold aidlc.view only; rows and counts from the shared rules (`aidlc/lists.ts`).
import { beforeEach, describe, expect, it } from "bun:test";
import { buildReady, ciResult, effectApplied, intakeDone, qaResult, triaged, withReviewSha, type RunState } from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord } from "@starterkit/shared/aidlc/store";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { spaceMembers } from "../../../spaces";
import { aidlcDecisions, aidlcProjects, aidlcRuns } from "../../schema";
import { PgRunStore } from "../../store";
import { aidlcFixture } from "./fixture";
import { eq } from "drizzle-orm";

let f: Awaited<ReturnType<typeof aidlcFixture>>;
let a: string, b: string;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (r: Response): Promise<any> => r.json();
const T = Date.now(), M = { cost: 0.5, ms: 1000 }, H = 3_600_000;
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
async function place(spaceId: string, projectId: string, n: number, move: (r: RunState) => RunState, requester = f.ids.rina, title = LIGHT.title) {
  const base = requestRecord({ id: n, ...LIGHT, title, requester, at: T });
  const out = recordWith(base.record, move(effectApplied(base.record.run, { kind: "start", sha: "b".repeat(40) }, T)));
  await new PgRunStore({ spaceId, projectId }).create(out.record, [...base.events, ...out.events]);
}
const verified = (r: RunState) => withReviewSha(qaResult(ciResult(buildReady(triaged(intakeDone(r, T), T), T, M), true, T, 1), "PASS", T, M), "c".repeat(40));
const asIs = (r: RunState) => r;
beforeEach(async () => {
  f = await aidlcFixture();
  a = Bun.randomUUIDv7(); b = Bun.randomUUIDv7();
  await db.insert(aidlcProjects).values([
    { id: a, spaceId: f.spaceId, name: "Tasks app", repoPath: "tasks-app", slaHours: 8 },
    { id: b, spaceId: f.otherSpaceId, name: "Other app", repoPath: "other-app" },
  ]);
  await db.insert(spaceMembers).values({ spaceId: f.otherSpaceId, userId: f.ids.dimas, role: "maker" });
  await place(f.spaceId, a, 1, verified);
  await place(f.spaceId, a, 2, asIs, f.ids.reza, "Show the due date on each task card");
  await place(f.otherSpaceId, b, 1, verified);
});
const get = (path: string, token: string) => call("GET", path, { token });

describe("GET /v1/aidlc/requests", () => {
  it("Mine: the caller's own requests from the spaces where they hold aidlc.view, with the project, requester and tab counts", async () => {
    const s = await json(await get("/v1/aidlc/requests", f.token.rina));
    expect(s.items.map((x: { number: number; projectName: string }) => [x.number, x.projectName])).toEqual([[1, "Tasks app"]]);
    expect(s.items[0]).toMatchObject({ requesterName: "Rina", status: "waiting", waitingOn: "Approver", projectId: a, spaceId: f.spaceId });
    expect(s.items[0].run.stage).toBe("verified");
    expect(s.counts).toEqual({ mine: 1, all: 2, running: 0, waiting: 1, parked: 0, done: 0 });
    expect(JSON.stringify(s)).not.toContain("Other app");
  });

  it("All with a status filter and a search by title or number; the status counts follow the tab, not the filter", async () => {
    const all = await json(await get("/v1/aidlc/requests?tab=all&status=running", f.token.dimas));
    expect(all.items.map((x: { number: number }) => x.number)).toEqual([2]);
    expect(all.counts).toEqual({ mine: 0, all: 2, running: 1, waiting: 1, parked: 0, done: 0 });
    expect((await json(await get("/v1/aidlc/requests?tab=all&q=%232", f.token.dimas))).items.map((x: { number: number }) => x.number)).toEqual([2]);
    expect((await json(await get("/v1/aidlc/requests?tab=all&q=due%20date", f.token.dimas))).items.map((x: { title: string }) => x.title)).toEqual(["Show the due date on each task card"]);
  });

  it("stage narrows to the board column's stages, one or several, with the project; an unknown stage is 400 before the session is read", async () => {
    const one = await json(await get(`/v1/aidlc/requests?tab=all&projectId=${a}&stage=verified`, f.token.dimas));
    expect(one.items.map((x: { number: number }) => x.number)).toEqual([1]);
    const two = await json(await get(`/v1/aidlc/requests?tab=all&projectId=${a}&stage=building&stage=verified&stage=intake&sort=number`, f.token.dimas));
    expect(two.items.map((x: { number: number }) => x.number)).toEqual([1, 2]);
    expect((await json(await get(`/v1/aidlc/requests?tab=all&projectId=${a}&stage=parked`, f.token.dimas))).items).toEqual([]);
    const bad = await call("GET", "/v1/aidlc/requests?tab=all&stage=nonsense");
    expect(bad.status).toBe(400);
  });

  it("each row's cost, summed from the whole log (the row's run keeps only its last entry), with no cap beside it (PRD 1.27)", async () => {
    const s = await json(await get("/v1/aidlc/requests?tab=all&sort=number", f.token.dimas));
    const byN = (n: number) => s.items.find((x: { number: number }) => x.number === n);
    expect(byN(1).cost).toEqual({ usd: 1, lowerBound: false });
    expect(byN(2).cost).toEqual({ usd: 0, lowerBound: false });
    expect(byN(1).run.log.length).toBeLessThanOrEqual(2);
  });

  it("the run detail says who decides now by the same rule as its Requests row (design: the run header's avatar)", async () => {
    const rows = await json(await get("/v1/aidlc/requests?tab=all", f.token.dimas));
    const row = (n: number) => rows.items.find((x: { number: number }) => x.number === n);
    const detail = async (n: number, token: string) => json(await call("GET", `${f.base}/runs/${row(n).id}`, { token }));
    // PRD 0.78: run 1 is Rina's, so Rina, Owen (Product Owner) and Ana (the app Admin) decide it; Dimas does not. Ana is
    // named only when no one else may (Q17).
    expect((await detail(1, f.token.owen)).waitingFor).toEqual({ you: true, names: ["Rina"] });
    expect((await detail(1, f.token.dimas)).waitingFor).toEqual({ you: false, names: ["Rina", "Owen"] });
    expect((await detail(2, f.token.owen)).waitingFor).toBeNull();
  });

  it("the run detail names its requester by the same rule as its Requests row (See the work: Reading)", async () => {
    const rows = await json(await get("/v1/aidlc/requests?tab=all", f.token.dimas));
    const one = rows.items.find((x: { number: number }) => x.number === 1);
    const d = await json(await call("GET", `${f.base}/runs/${one.id}`, { token: f.token.dimas }));
    expect(d.requesterName).toBe(one.requesterName);
    expect(d.requesterName).toBe("Rina");
  });

  it("the run detail names the persons of its log by display name only, for the Stepper and Activity faces (Detail run v2)", async () => {
    const rows = await json(await get("/v1/aidlc/requests?tab=all", f.token.dimas));
    const one = rows.items.find((x: { number: number }) => x.number === 1);
    const d = await json(await call("GET", `${f.base}/runs/${one.id}`, { token: f.token.dimas }));
    const inLog = new Set((d.run.log as { person?: string }[]).map((e) => e.person).filter((p): p is string => !!p));
    expect(inLog.size).toBeGreaterThan(0);
    expect(Object.keys(d.people).sort()).toEqual([...inLog].sort());
    expect(d.people[one.requester]).toBe("Rina");
    // Names only: never an email, a username or a role in the map.
    for (const v of Object.values(d.people)) expect(typeof v === "string" && !v.includes("@")).toBe(true);
  });

  it("who decides now, for the plain status sentence: the caller when it is theirs, and the others by name; the last decider by name", async () => {
    const mine = await json(await get("/v1/aidlc/requests?tab=all", f.token.rina));
    const byN = (s: { items: { number: number; waitingFor: unknown; decidedBy: unknown }[] }, n: number) => s.items.find((x) => x.number === n)!;
    expect(byN(mine, 1).waitingFor).toEqual({ you: true, names: ["Owen"] });
    expect(byN(mine, 2).waitingFor).toBeNull();
    expect(byN(mine, 1).decidedBy).toBeNull();
    const theirs = await json(await get("/v1/aidlc/requests?tab=all", f.token.dimas));
    expect(byN(theirs, 1).waitingFor).toEqual({ you: false, names: ["Rina", "Owen"] });
    const [run] = await db.select().from(aidlcRuns).where(eq(aidlcRuns.projectId, a)).orderBy(aidlcRuns.number).limit(1);
    await db.insert(aidlcDecisions).values([
      { id: Bun.randomUUIDv7(), spaceId: f.spaceId, runId: run!.id, seq: 1, gate: "g1", choice: "approve", personId: f.ids.owen, role: "Owner", decidedAt: new Date(T - 2 * H) },
      { id: Bun.randomUUIDv7(), spaceId: f.spaceId, runId: run!.id, seq: 2, gate: "g2", choice: "reject", personId: f.ids.dimas, role: "Approver", decidedAt: new Date(T - H) },
    ]);
    expect(byN(await json(await get("/v1/aidlc/requests", f.token.rina)), 1).decidedBy).toBe("Dimas");
  });

  it("the project picker narrows it; a bad status or project is 400; no session is 401", async () => {
    expect((await json(await get(`/v1/aidlc/requests?tab=all&projectId=${b}`, f.token.dimas))).items).toEqual([]);
    expect((await get("/v1/aidlc/requests?status=lost", f.token.dimas)).status).toBe(400);
    expect((await get("/v1/aidlc/requests?projectId=x", f.token.dimas)).status).toBe(400);
    expect((await get("/v1/aidlc/requests", "")).status).toBe(401);
    const sa = await json(await get("/v1/aidlc/requests?tab=all", f.superadmin));
    expect(sa.counts.all).toBe(3);
  });
});

describe("GET /v1/aidlc/decisions", () => {
  it("Waiting for me: Home's decisions, with who else may take it and the deadline from the project's SLA", async () => {
    const s = await json(await get("/v1/aidlc/decisions", f.token.owen));
    expect(s.items).toHaveLength(1);
    const [run] = await db.select().from(aidlcRuns).where(eq(aidlcRuns.projectId, a));
    expect(s.items[0]).toMatchObject({ number: 1, projectName: "Tasks app", kind: "g2", role: "Approver", pool: ["Rina"], blocker: false, choice: null });
    expect(Date.parse(s.items[0].dueAt)).toBe((run!.record as { run: RunState }).run.at + 8 * H);
    expect(s.counts).toMatchObject({ waitingForMe: 1, waitingForOthers: 0, decidedByMe: 0, g2: 1, g1: 0 });
  });

  it("Waiting for others: what the caller sees but may not take, with who may; a kind filter keeps the counts", async () => {
    const s = await json(await get("/v1/aidlc/decisions?tab=waitingForOthers", f.token.dimas));
    expect(s.items.map((x: { number: number; role: string; pool: string[] }) => [x.number, x.role, x.pool])).toEqual([[1, "Approver", ["Rina", "Owen"]]]);
    const none = await json(await get("/v1/aidlc/decisions?kind=g1", f.token.owen));
    expect(none.items).toEqual([]);
    expect(none.counts).toMatchObject({ waitingForMe: 1, g2: 1 });
    expect((await get("/v1/aidlc/decisions?kind=kill", f.token.dimas)).status).toBe(400);
  });

  it("a lent Product Owner role (PRD 4.4): the delegate finds the decision under Waiting for me, and the Requests page names them", async () => {
    const lent = { start: new Date(T - H).toISOString(), end: new Date(T + 24 * H).toISOString(), delegations: [{ role: "Owner", to: f.ids.dimas }] };
    expect((await call("POST", `${f.base}/away`, { token: f.token.owen, body: lent })).status).toBe(201);
    const s = await json(await get("/v1/aidlc/decisions", f.token.dimas));
    expect(s.items.map((x: { number: number; pool: string[] }) => [x.number, x.pool])).toEqual([[1, ["Rina", "Owen"]]]);
    expect(s.counts).toMatchObject({ waitingForMe: 1, waitingForOthers: 0, g2: 1 });
    const waitingFor = async (who: "dimas" | "eko") => (await json(await get("/v1/aidlc/requests?tab=all", f.token[who]))).items.find((x: { number: number }) => x.number === 1).waitingFor;
    expect(await waitingFor("dimas")).toEqual({ you: true, names: ["Rina", "Owen"] });
    expect(await waitingFor("eko")).toEqual({ you: false, names: ["Rina", "Owen", "Dimas"] });
  });

  it("Decided by me: the four person gates only, newest first, with the choice; a kill switch decision stays out", async () => {
    const [run] = await db.select().from(aidlcRuns).where(eq(aidlcRuns.projectId, a));
    let seq = 0;
    const row = (gate: string, choice: string, at: number) => ({
      id: Bun.randomUUIDv7(), spaceId: f.spaceId, runId: run!.id, seq: ++seq, gate, choice, personId: f.ids.dimas, role: "Approver", decidedAt: new Date(at),
    });
    await db.insert(aidlcDecisions).values([row("g2", "rework", T - 2 * H), row("parked", "resume", T - H), row("kill", "kill", T)]);
    const s = await json(await get("/v1/aidlc/decisions?tab=decidedByMe", f.token.dimas));
    expect(s.items.map((x: { kind: string; choice: string; dueAt: string | null }) => [x.kind, x.choice, x.dueAt])).toEqual([["parked", "resume", null], ["g2", "rework", null]]);
    expect(s.counts).toMatchObject({ decidedByMe: 2, waitingForMe: 0, g2: 1, parked: 1 });
    expect(s.total).toBe(2);
  });

  it("a member with no AI-DLC role sees nothing; no session is 401", async () => {
    expect(await json(await get("/v1/aidlc/decisions", f.token.mira))).toMatchObject({ items: [], total: 0 });
    expect((await get("/v1/aidlc/decisions", "")).status).toBe(401);
  });
});
