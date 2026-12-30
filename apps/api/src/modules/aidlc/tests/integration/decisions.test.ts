// WB 4b: submit a request and decide on a run, in the §12 order. The requester is the signed-in user, never the body's;
// every decision reads the PRD role (viewerFor) and the run's rules (decisionProblem) inside the transaction after the run
// row's lock, saves the record and its events, and queues aidlc.advance for the worker (Option A).
import { beforeEach, describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { APPLYING_PROBLEM, askQuestion, buildReady, ciResult, decideG1, effectApplied, intakeDone, planReady, qaResult, triaged, withBaseline, withReviewSha, type RunState, withEvidence } from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord } from "@starterkit/shared/aidlc/store";
import { call } from "../../../../../test/helpers/app";
import { boss, QUEUES } from "../../../../kernel/jobs";
import { db } from "../../../../kernel/db";
import { activity } from "../../../audit";
import { aidlcDecisions, aidlcProjects, aidlcRunEvents, aidlcRuns } from "../../schema";
import { PgRunStore } from "../../store";
import { aidlcFixture } from "./fixture";

let f: Awaited<ReturnType<typeof aidlcFixture>>;
let projectId: string, otherProjectId: string;
beforeEach(async () => {
  f = await aidlcFixture();
  projectId = Bun.randomUUIDv7();
  otherProjectId = Bun.randomUUIDv7();
  await db.insert(aidlcProjects).values([
    { id: projectId, spaceId: f.spaceId, name: "Tasks app", repoPath: "tasks-app" },
    { id: otherProjectId, spaceId: f.otherSpaceId, name: "Other app", repoPath: "other-app" },
  ]);
});
// Route answers are read as loosely typed JSON in these tests.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (r: Response): Promise<any> => r.json();
const T = Date.now();
const M = { cost: 0.1, ms: 1000 };
const BASELINE = "a".repeat(64), SHA = "c".repeat(40), HEAD = "d".repeat(40);
const FULL = { title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV." };
const NEED = { title: "Add a farewell message", text: "Users get a farewell message with their name when they leave." };

/** A run written the way the API writes one (requestRecord), its branch made, then moved on by the shared rules. */
async function place(n: number, move: (r: RunState) => RunState, o: { requester?: string; spaceId?: string; project?: string; source?: "simulation" | "live" | "recorded" } = {}) {
  const base = requestRecord({ id: n, ...FULL, requester: o.requester ?? f.ids.rina, at: T });
  const run = move(effectApplied(base.record.run, { kind: "start", sha: "b".repeat(40) }, T));
  const out = recordWith(base.record, run);
  await new PgRunStore({ spaceId: o.spaceId ?? f.spaceId, projectId: o.project ?? projectId, source: o.source }).create(out.record, [...base.events, ...out.events]);
  const [row] = await db.select({ id: aidlcRuns.id }).from(aidlcRuns).where(and(eq(aidlcRuns.projectId, o.project ?? projectId), eq(aidlcRuns.number, n)));
  return row!.id;
}
const atG1 = (r: RunState) => withBaseline(planReady(triaged(intakeDone(r, T), T), T, M), BASELINE);
const verified = (r: RunState) => {
  let x = decideG1(atG1(r), { person: f.ids.owen, role: "Owner" }, "approve", "", T)!;
  x = effectApplied(x, { kind: "lock", sha: HEAD }, T);
  return withReviewSha(qaResult(ciResult(buildReady(x, T, M), true, T, 500), "PASS", T, M), SHA);
};
const decide = (who: keyof typeof f.token, id: string, body: object) => call("POST", `${f.base}/runs/${id}/decisions`, { token: f.token[who], body });
const events = async (id: string) => (await db.select().from(aidlcRunEvents).where(eq(aidlcRunEvents.runId, id))).length;
const jobs = async (id: string) => (await (await boss()).findJobs(QUEUES.aidlcAdvance, { key: id, queued: true })).length;
const actions = async (action: string) => (await db.select().from(activity).where(eq(activity.action, action))).length;

describe("submit a request", () => {
  it("the signed-in Requester is the requester; the run waits for its branch and the worker is queued; recorded", async () => {
    const r = await call("POST", `${f.base}/runs`, { token: f.token.rina, body: NEED });
    expect(r.status).toBe(201);
    const run = await json(r);
    expect(run).toMatchObject({ number: 1, title: NEED.title, requester: f.ids.rina, stage: "intake", run: { applying: { kind: "start" }, requester: f.ids.rina } });
    expect(await events(run.id)).toBeGreaterThan(0);
    expect(await jobs(run.id)).toBe(1);
    expect(await actions("aidlc.request")).toBe(1);
    expect((await json(await call("POST", `${f.base}/runs`, { token: f.token.owen, body: NEED }))).number).toBe(2);
  });

  it("someone else's id as requester is refused (400, nothing written); so is a field the contract lacks", async () => {
    const r = await call("POST", `${f.base}/runs`, { token: f.token.rina, body: { ...NEED, requester: f.ids.owen } });
    expect(r.status).toBe(400);
    expect(await db.select().from(aidlcRuns)).toHaveLength(0);
  });

  it("a Member, an Owner or an Admin sends one; a Member without canRequest does not (Q17); no AI-DLC role is stopped by the guard; a short need is 400", async () => {
    expect((await call("POST", `${f.base}/runs`, { body: NEED })).status).toBe(401);
    expect((await call("POST", `${f.base}/runs`, { token: f.token.mira, body: NEED })).status).toBe(403);
    const obi = await call("POST", `${f.base}/runs`, { token: f.token.obi, body: NEED });
    expect([obi.status, (await json(obi)).error.message]).toEqual([403, "Obi cannot send a request: it needs a Requester, an Owner or an Admin."]);
    expect((await call("POST", `${f.base}/runs`, { token: f.token.rina, body: { title: "x", text: "short" } })).status).toBe(400);
    expect(await db.select().from(aidlcRuns)).toHaveLength(0);
  });

  it("a run's source is Simulation, or Live when the project's live runs are on (plan: the label is always visible)", async () => {
    expect((await json(await call("POST", `${f.base}/runs`, { token: f.token.rina, body: NEED }))).source).toBe("simulation");
    await db.update(aidlcProjects).set({ live: true }).where(eq(aidlcProjects.id, projectId));
    expect((await json(await call("POST", `${f.base}/runs`, { token: f.token.rina, body: NEED }))).source).toBe("live");
    const list = await json(await call("GET", `${f.base}/runs?sort=number`, { token: f.token.obi }));
    expect(list.items.map((x: { source: string }) => x.source)).toEqual(["simulation", "live"]);
  });

  it("while the kill switch is on a request is taken and waits (aiStopped project; stopped-queue.test.ts)", async () => {
    await db.update(aidlcProjects).set({ killedAt: new Date(), killReason: "Paused" }).where(eq(aidlcProjects.id, projectId));
    const r = await call("POST", `${f.base}/runs`, { token: f.token.rina, body: NEED });
    expect([r.status, (await json(r)).aiStopped]).toEqual([201, "project"]);
  });
});

describe("decide on a run", () => {
  it("G1: the Owner approves the version they read; the decision is stored with it, the lock is left to the worker", async () => {
    const id = await place(1, atG1);
    const r = await decide("owen", id, { gate: "g1", choice: "approve", reason: "", version: BASELINE });
    expect(r.status).toBe(200);
    expect((await json(r)).run).toMatchObject({ stage: "building", applying: { kind: "lock", version: BASELINE, by: f.ids.owen } });
    const [d] = await db.select().from(aidlcDecisions).where(eq(aidlcDecisions.runId, id));
    expect(d).toMatchObject({ gate: "g1", choice: "approve", personId: f.ids.owen, role: "Owner", boundTo: BASELINE, viaEscalation: false });
    expect(await jobs(id)).toBe(1);
    expect(await actions("aidlc.decide")).toBe(1);
  });

  it("a stale version is refused (409) and writes nothing; a decision without the version it is bound to is 400", async () => {
    const id = await place(1, atG1);
    const before = await events(id);
    const r = await decide("owen", id, { gate: "g1", choice: "approve", reason: "", version: "b".repeat(64) });
    expect([r.status, (await json(r)).error.message]).toEqual([409, `The plan changed (now ${BASELINE}). Read the new version, then decide.`]);
    expect((await decide("owen", id, { gate: "g1", choice: "approve", reason: "" })).status).toBe(400);
    expect(await events(id)).toBe(before);
    expect(await db.select().from(aidlcDecisions)).toHaveLength(0);
  });

  it("a role the person does not hold is 403 in words: an Approver at G1, an Observer at G2", async () => {
    const g1 = await place(1, atG1), g2 = await place(2, verified);
    const a = await decide("dimas", g1, { gate: "g1", choice: "approve", reason: "", version: BASELINE });
    expect([a.status, (await json(a)).error.message]).toEqual([403, "Dimas cannot decide the plan approval: it is decided by the requester, a Product Owner or an Admin."]);
    expect((await decide("obi", g2, { gate: "g2", choice: "approve", reason: "", sha: SHA })).status).toBe(403);
  });

  // PRD 0.78: no waiting on each other. The requester decides G1 and G2 of their own request whatever their role; the
  // project's Product Owners and Admins decide anyone's; a Member never decides someone else's.
  it("a Member approves G1 and G2 of their own request, through the route", async () => {
    const sent = await json(await call("POST", `${f.base}/runs`, { token: f.token.rina, body: FULL }));
    expect(sent.requester).toBe(f.ids.rina);
    const store = new PgRunStore({ spaceId: f.spaceId, projectId });
    const rec = (await store.load(sent.number))!;
    const out = recordWith(rec, atG1(effectApplied(rec.run, { kind: "start", sha: "b".repeat(40) }, T)));
    await store.save(out.record, out.events, rec.seq);
    expect((await decide("rina", sent.id, { gate: "g1", choice: "approve", reason: "", version: BASELINE })).status).toBe(200);
    const g2 = await place(2, verified, { requester: f.ids.rina });
    expect((await decide("rina", g2, { gate: "g2", choice: "approve", reason: "", sha: SHA })).status).toBe(200);
  });

  it("a Member never decides someone else's request: 403 in words, a former Tech Lead included, nothing saved", async () => {
    const g1 = await place(1, atG1), g2 = await place(2, verified);
    for (const who of ["dimas", "reza", "obi"] as const) {
      const r = await decide(who, g2, { gate: "g2", choice: "approve", reason: "", sha: SHA });
      expect([r.status, (await json(r)).error.code]).toEqual([403, "forbidden"]);
    }
    const a = await decide("dimas", g1, { gate: "g1", choice: "approve", reason: "", version: BASELINE });
    expect([a.status, (await json(a)).error.message]).toEqual([403, "Dimas cannot decide the plan approval: it is decided by the requester, a Product Owner or an Admin."]);
    expect(await db.select().from(aidlcDecisions)).toHaveLength(0);
  });

  it("each decision row keeps what its person decided as then (role_at): Owner over Requester, then Requester, then Admin", async () => {
    const own = await place(1, verified, { requester: f.ids.rina }), owners = await place(2, verified, { requester: f.ids.owen });
    const other = await place(3, verified), admin = await place(4, atG1);
    expect((await decide("rina", own, { gate: "g2", choice: "approve", reason: "", sha: SHA })).status).toBe(200);
    expect((await decide("owen", owners, { gate: "g2", choice: "approve", reason: "", sha: SHA })).status).toBe(200);
    expect((await decide("owen", other, { gate: "g2", choice: "approve", reason: "", sha: SHA })).status).toBe(200);
    expect((await decide("ana", admin, { gate: "g1", choice: "approve", reason: "", version: BASELINE })).status).toBe(200);
    const rows = await db.select({ runId: aidlcDecisions.runId, roleAt: aidlcDecisions.roleAt }).from(aidlcDecisions);
    expect(Object.fromEntries(rows.map((x) => [x.runId, x.roleAt]))).toEqual({ [own]: "Requester", [owners]: "Owner", [other]: "Owner", [admin]: "Admin" });
  });

  it("a Product Owner and an Admin decide anyone's request; self_approval is never answered", async () => {
    const one = await place(1, verified), two = await place(2, verified, { requester: f.ids.owen });
    expect((await decide("owen", one, { gate: "g2", choice: "approve", reason: "", sha: SHA })).status).toBe(200);
    expect((await decide("owen", two, { gate: "g2", choice: "approve", reason: "", sha: SHA })).status).toBe(200);
    const three = await place(3, atG1);
    expect((await decide("ana", three, { gate: "g1", choice: "approve", reason: "", version: BASELINE })).status).toBe(200);
  });

  it("a Superadmin without an AI-DLC role decides nothing and sends no request (fail-closed until the owner rules)", async () => {
    const id = await place(1, atG1);
    const r = await call("POST", `${f.base}/runs/${id}/decisions`, { token: f.superadmin, body: { gate: "g1", choice: "approve", reason: "", version: BASELINE } });
    expect([r.status, (await json(r)).error.message]).toEqual([403, "A Superadmin needs an AI-DLC role on this project to do this."]);
    const s = await call("POST", `${f.base}/runs`, { token: f.superadmin, body: NEED });
    expect([s.status, (await json(s)).error.message]).toEqual([403, "A Superadmin needs an AI-DLC role on this project to do this."]);
    expect(await db.select().from(aidlcDecisions)).toHaveLength(0);
  });

  it("two deciders at once (the Product Owner and the Admin): exactly one decision wins, the other is told it is being applied", async () => {
    const id = await place(1, verified);
    const [a, b] = await Promise.all([
      decide("owen", id, { gate: "g2", choice: "approve", reason: "", sha: SHA }),
      decide("ana", id, { gate: "g2", choice: "approve", reason: "", sha: SHA }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const lost = a.status === 409 ? a : b;
    expect((await json(lost)).error.message).toBe(APPLYING_PROBLEM);
    expect(await db.select().from(aidlcDecisions)).toHaveLength(1);
    const titles = (await db.select().from(aidlcRunEvents).where(eq(aidlcRunEvents.runId, id))).map((e) => (e.event as { title: string }).title);
    expect(titles.filter((t) => t === "G2 approved")).toHaveLength(1);
  });

  it("a decision while an effect is being applied is 409 with that message and writes no event, whatever the decision", async () => {
    const id = await place(1, (r) => decideG1(atG1(r), { person: f.ids.owen, role: "Owner" }, "approve", "", T)!);
    const before = await events(id);
    const r = await decide("owen", id, { gate: "parked", choice: "close", reason: "Not needed" });
    expect([r.status, (await json(r)).error.message]).toEqual([409, APPLYING_PROBLEM]);
    expect(await events(id)).toBe(before);
  });

  it("a recorded run is read-only: any decision is 409 and writes nothing", async () => {
    const id = await place(1, verified, { source: "recorded" });
    const before = await events(id);
    const r = await decide("eko", id, { gate: "g2", choice: "approve", reason: "", sha: SHA });
    expect([r.status, (await json(r)).error.message]).toEqual([409, "A recorded request is read-only."]);
    expect(await events(id)).toBe(before);
    expect(await jobs(id)).toBe(0);
  });

  it("a stale commit at G2 is refused; a rejection needs a reason (400)", async () => {
    const id = await place(1, verified);
    const r = await decide("owen", id, { gate: "g2", choice: "approve", reason: "", sha: "e".repeat(40) });
    expect([r.status, (await json(r)).error.message]).toEqual([409, "The commit changed (now ccccccc). Read the new evidence, then decide."]);
    expect((await decide("owen", id, { gate: "g2", choice: "reject", reason: " ", sha: SHA })).status).toBe(400);
  });

  it("IDOR: a run of another space is 404 through this space, and an unknown or non-UUID id is 404", async () => {
    const other = await place(1, verified, { spaceId: f.otherSpaceId, project: otherProjectId });
    expect((await decide("eko", other, { gate: "g2", choice: "approve", reason: "", sha: SHA })).status).toBe(404);
    expect((await decide("eko", Bun.randomUUIDv7(), { gate: "g2", choice: "approve", reason: "", sha: SHA })).status).toBe(404);
    expect((await call("POST", `${f.base}/runs/nope/decisions`, { token: f.token.eko, body: { gate: "g2", choice: "approve", reason: "", sha: SHA } })).status).toBe(404);
    const [row] = await db.select().from(aidlcRuns).where(eq(aidlcRuns.id, other));
    expect(row!.stage).toBe("verified");
  });
});

/** Parked at the CI limit on its first park: recommend() says try again (decision 24). */
const parkedCi = (r: RunState) => {
  let x = decideG1(atG1(r), { person: f.ids.owen, role: "Owner" }, "approve", "", T)!;
  x = effectApplied(x, { kind: "lock", sha: HEAD }, T);
  x = ciResult(buildReady(x, T, M), false, T, 500);
  return ciResult(buildReady(x, T, M), false, T, 500);
};
const followed = async (id: string) => (await db.select({ f: aidlcDecisions.followedRecommendation }).from(aidlcDecisions).where(eq(aidlcDecisions.runId, id)))[0]?.f;

describe("followed_recommendation: the server works it out, the browser cannot claim it (decision 24)", () => {
  it("parked at the CI limit, first park: resume follows the recommendation, close does not", async () => {
    const a = await place(1, parkedCi), b = await place(2, parkedCi);
    expect((await decide("owen", a, { gate: "parked", choice: "resume", reason: "" })).status).toBe(200);
    expect((await decide("owen", b, { gate: "parked", choice: "close", reason: "" })).status).toBe(200);
    expect([await followed(a), await followed(b)]).toEqual([true, false]);
  });
  it("no recommendation was shown: G1 (stage 1 has none) and G2 without its checks store null", async () => {
    const g1 = await place(1, atG1), g2 = await place(2, verified);
    expect((await decide("owen", g1, { gate: "g1", choice: "approve", reason: "", version: BASELINE })).status).toBe(200);
    expect((await decide("owen", g2, { gate: "g2", choice: "approve", reason: "", sha: SHA })).status).toBe(200);
    expect([await followed(g1), await followed(g2)]).toEqual([null, null]);
  });
  it("Q7: G2 with its checks, as the card shows them: approve follows the recommendation when every check passed, rework does not", async () => {
    const ok = { ci: { green: true, round: 1 }, qa: { verdict: "PASS" as const, criteria: [{ criterion: "CSV downloads", met: true, evidence: "test" }] }, lockedUnchanged: true,
      configUnchanged: true, safety: { killSwitchOff: true, security: "passed" as const }, files: [{ path: "src/report.ts", added: 4, removed: 1 }], risk: "Low" as const };
    const withChecks = (r: RunState) => withEvidence(verified(r), ok);
    const a = await place(1, withChecks), b = await place(2, withChecks);
    expect((await decide("owen", a, { gate: "g2", choice: "approve", reason: "", sha: SHA })).status).toBe(200);
    expect((await decide("owen", b, { gate: "g2", choice: "rework", reason: "The header row is missing.", sha: SHA })).status).toBe(200);
    expect([await followed(a), await followed(b)]).toEqual([true, false]);
  });
  it("an answer follows the AI when it is the option the question suggested; no suggestion: null (pesanan C2)", async () => {
    const asked = (hint: object) => (r: RunState) => askQuestion(triaged(intakeDone(r, T), T), "Planner", { text: "Which date format?", options: ["DD/MM/YYYY", "YYYY-MM-DD"], blocking: true, changesScope: false, ...hint }, T);
    const why = { suggested: 1, suggestedWhy: "The report sorts dates this way." };
    const a = await place(1, asked(why)), b = await place(2, asked(why)), c = await place(3, asked({}));
    expect((await decide("owen", a, { gate: "answer", answer: "YYYY-MM-DD" })).status).toBe(200);
    expect((await decide("owen", b, { gate: "answer", answer: "DD/MM/YYYY" })).status).toBe(200);
    expect((await decide("owen", c, { gate: "answer", answer: "YYYY-MM-DD" })).status).toBe(200);
    expect([await followed(a), await followed(b), await followed(c)]).toEqual([true, false, null]);
  });
  it("PRD 4.3 and 7.3: the sender answers the AI's question in their own words, also without Can approve own requests; another Member is refused", async () => {
    const asked = (r: RunState) => askQuestion(triaged(intakeDone(r, T), T), "Planner", { text: "Which date format?", options: ["DD/MM/YYYY", "YYYY-MM-DD"], blocking: true, suggested: 1, suggestedWhy: "It sorts." }, T);
    const own = "Both: the day first,\nthe ISO date in brackets.";
    const id = await place(1, asked, { requester: f.ids.obi });
    const no = await decide("dimas", id, { gate: "answer", answer: own });
    expect([no.status, (await json(no)).error.message]).toEqual([403, "Dimas cannot decide this question: it is decided by the requester, a Product Owner or an Admin."]);
    const card = (await json(await call("GET", "/v1/aidlc/decisions?tab=waitingForMe", { token: f.token.obi }))).items;
    expect(card.map((x: { kind: string }) => x.kind)).toEqual(["answer"]);
    const ok = await decide("obi", id, { gate: "answer", answer: own });
    expect(ok.status).toBe(200);
    expect((await json(ok)).run).toMatchObject({ stage: "planning", question: { answer: own } });
    expect(await followed(id)).toBe(false);
  });
  it("a body that claims it is 400 and writes nothing", async () => {
    const id = await place(1, parkedCi);
    expect((await decide("eko", id, { gate: "parked", choice: "resume", reason: "", followedRecommendation: true })).status).toBe(400);
    expect(await db.select().from(aidlcDecisions)).toHaveLength(0);
  });
});

describe("the run's viewer: what the caller may decide, advisory (design ruling on W1)", () => {
  const viewer = async (who: keyof typeof f.token, id: string) => (await json(await call("GET", `${f.base}/runs/${id}`, { token: f.token[who] }))).viewer;
  it("each gate's block as a code, for the caller only: their own roles, nobody else's", async () => {
    const id = await place(1, atG1);
    const owen = await viewer("owen", id);
    expect(Object.keys(owen).sort()).toEqual(["blocked", "moveFull", "reopen", "review", "roles", "stop"]);
    expect(owen.roles).toEqual(["Owner"]);
    // PRD 0.78: a Product Owner may decide G2 too, so at G1 the only G2 block is that the run is not there yet
    expect(owen.blocked).toEqual({ g1: null, g2: { code: "notAt", d: "g2" },
      g3: { code: "notAt", d: "g3" }, rollback: { code: "notAt", d: "rollback" }, answer: { code: "notAt", d: "answer" }, parked: { code: "notAt", d: "parked" }, release: { code: "notAt", d: "g3" } });
    expect((await viewer("dimas", id)).blocked.g1).toEqual({ code: "needsRole", act: "g1", role: "Owner", escalated: false });
    // a space member with no AI-DLC role never reads the run; a Superadmin reads it as a non-member
    expect((await call("GET", `${f.base}/runs/${id}`, { token: f.token.mira })).status).toBe(403);
    const sa = (await json(await call("GET", `${f.base}/runs/${id}`, { token: f.superadmin }))).viewer;
    expect(sa).toMatchObject({ roles: [], blocked: { g1: { code: "notMember" } } });
    expect(JSON.stringify(owen)).not.toContain(f.ids.owen);
  });

  it("PRD 0.78: the requester may decide, another Member may not; an earlier decision named by display name, never an id", async () => {
    const id = await place(2, verified, { requester: f.ids.reza });
    expect((await viewer("reza", id)).blocked.g2).toBeNull();
    expect((await viewer("dimas", id)).blocked.g2).toEqual({ code: "needsRole", act: "g2", role: "Approver", escalated: false });
    const g1 = (await viewer("owen", id)).blocked.g1;
    expect(g1).toMatchObject({ code: "alreadyDecided", person: "Owen" });
    expect(typeof g1.at).toBe("number");
  });

  it("a recorded run blocks every gate as read-only; an applying run as applying", async () => {
    const rec = await place(3, verified, { source: "recorded" });
    expect(Object.values((await viewer("dimas", rec)).blocked)).toEqual(Array(7).fill({ code: "recorded" }));
    const applying = await place(4, (r) => ({ ...verified(r), applying: { kind: "merge" as const, sha: SHA, by: f.ids.dimas } }));
    expect((await viewer("eko", applying)).blocked.g2).toEqual({ code: "applying" });
  });
});
