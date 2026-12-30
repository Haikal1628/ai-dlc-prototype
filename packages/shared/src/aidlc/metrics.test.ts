import { describe, expect, it } from "vitest";
import { makeEvent, parseEvent, toEvents, type RunEvent } from "./events";
import { computeMetrics, METRICS_LABEL, type RunLog } from "./metrics";
import { buildReady, effectApplied, humanReview, type ReviewLabel, ciResult, decideG2, intakeDone, newRun, qaResult, stepInterrupted, triaged, type RunState, type Viewer } from "./run";

/** PRD §11.1: the five decision metrics, computed from event logs only. Exploration numbers, labelled as such. */
const T = 1_800_000_000_000;
const MIN = 60_000;
const M = (cost: number) => ({ cost, ms: 1000 });
const DIMAS: Viewer = { person: "Dimas", role: "Approver" };
const EKO: Viewer = { person: "Eko", role: "Approver" };
const LIGHT = { title: "Fix typo in a label", text: "The label says Recieve." };

function verified(id: number, cost = 0.1, t = LIGHT): RunState {
  let r = triaged(intakeDone(newRun({ id, ...t, requester: "Rina", at: T }), T), T);
  r = buildReady(r, T + MIN, M(cost));
  r = ciResult(r, true, T + 2 * MIN, 500);
  return qaResult(r, "PASS", T + 3 * MIN, M(cost));
}
/** Approved at G2, then merged by the worker (Option A: the merge is its own effect). */
const merged = (id: number, cost = 0.1) => effectApplied(decideG2(verified(id, cost), DIMAS, "approve", "ok", T + 13 * MIN)!, { kind: "merge", sha: "f".repeat(40) }, T + 13 * MIN);
function parked(id: number): RunState {
  let r = triaged(intakeDone(newRun({ id, ...LIGHT, requester: "Rina", at: T }), T), T);
  r = buildReady(r, T, M(0.2));
  return qaResult(ciResult(r, true, T, 10), "INCONCLUSIVE", T, M(0.2));
}
const log = (r: RunState, project = "a", task = r.title): RunLog => ({ project, run: r.id, task, events: toEvents(r) });

describe("metrics from event logs (PRD 11.1)", () => {
  it("VDR counts merged runs over runs that settled; open runs are left out and counted apart", () => {
    const m = computeMetrics([log(merged(1)), log(parked(2)), log(verified(3))]).total;
    expect(m).toMatchObject({ runs: 3, settled: 2, open: 1, delivered: 1, vdr: 0.5 });
    expect(m.label).toBe(METRICS_LABEL);
    expect(METRICS_LABEL).toMatch(/exploration/i);
  });
  it("CVD divides the cost of every run, failed ones included, by the deliveries; a lower-bound cost says so", () => {
    const a = computeMetrics([log(merged(1, 0.1)), log(parked(2))]).total;
    expect(a.cost).toBeCloseTo(0.2 + 0.4);
    expect(a.cvd).toBeCloseTo(0.6);
    expect(a.costLowerBound).toBe(false);
    const b = computeMetrics([log(stepInterrupted(merged(1), T, "Builder", 1))]).total;
    expect(b.costLowerBound).toBe(true);
    expect(computeMetrics([log(parked(2))]).total.cvd).toBeNull();
  });
  // PRD §11.1's goals: 6 of 10 approved without a revision, 8 of 10 with one at most.
  it("a delivered run counts by how often a person sent its checked work back: never, or once at most", () => {
    const again = (r: RunState) => qaResult(ciResult(buildReady(decideG2(r, DIMAS, "rework", "Use a longer label", T + 5 * MIN)!, T + 6 * MIN, M(0.1)), true, T + 7 * MIN, 500), "PASS", T + 8 * MIN, M(0.1));
    const approve = (r: RunState) => effectApplied(decideG2(r, DIMAS, "approve", "ok", T + 13 * MIN)!, { kind: "merge", sha: "f".repeat(40) }, T + 13 * MIN);
    const m = computeMetrics([log(merged(1)), log(approve(again(verified(2)))), log(approve(again(again(verified(3))))), log(again(verified(4))), log(parked(5))]).total;
    expect(m).toMatchObject({ settled: 4, delivered: 3, approved: { asIs: 1, oneRound: 2 } });
  });
  it("a rework QA asked for itself is no revision by a person", () => {
    let r = triaged(intakeDone(newRun({ id: 8, ...LIGHT, requester: "Rina", at: T }), T), T);
    r = qaResult(ciResult(buildReady(r, T, M(0.1)), true, T, 10), "FAIL", T, M(0.1));
    r = qaResult(ciResult(buildReady(r, T, M(0.1)), true, T, 10), "PASS", T, M(0.1));
    r = effectApplied(decideG2(r, DIMAS, "approve", "ok", T)!, { kind: "merge", sha: "f".repeat(40) }, T);
    expect(computeMetrics([log(r)]).total.approved).toEqual({ asIs: 1, oneRound: 1 });
  });
  const review = (r: RunState, label: ReviewLabel, blind = true, note = "") => humanReview(r, EKO, { label, blind, note }, T + 20 * MIN)!;
  it("False PASS QA: blind reviews only, QA's judged verdict against the label; only 'QA missed' is a QA defect", () => {
    const runs = [review(merged(1), "qaMissed"), review(merged(2), "confirmed"), review(parked(3), "confirmed"), review(merged(4), "qaMissed", false), review(merged(5), "acGap"), merged(6)];
    const m = computeMetrics(runs.map((r) => log(r))).total;
    expect(m.qa).toEqual({ passDefect: 1, passClean: 1, notPassDefect: 0, notPassClean: 1, labelled: 3, falsePassRate: 0.5 });
    expect(m.acGap).toEqual({ reviews: 5, gaps: 1, rate: 0.2 });
  });
  it("the review is a 'Human review' event bound to the verdict it judged (its seq), with blind as declared", () => {
    const r = review(merged(1), "acGap", false, "No criterion covers anonymous traffic.");
    const evs = toEvents(r), last = evs.at(-1)!;
    const verdict = evs.find((e) => e.title === "QA verdict: PASS")!;
    expect(last).toMatchObject({ title: "Human review", person: "Eko", basis: "decision", review: { label: "acGap", blind: false, verdictSeq: verdict.seq } });
    expect(last.text).toMatch(/acceptance criteria gap/);
    expect(parseEvent(JSON.parse(JSON.stringify(last)))?.review).toEqual(last.review);
    expect(parseEvent({ ...JSON.parse(JSON.stringify(last)), review: "defect" })).toBeNull();
  });
  it("a label binds to the verdict it judged, not the run's last one: a FAIL then PASS keeps the FAIL's label on the FAIL", () => {
    let r = triaged(intakeDone(newRun({ id: 7, ...LIGHT, requester: "Rina", at: T }), T), T);
    r = qaResult(ciResult(buildReady(r, T, M(0.1)), true, T, 10), "FAIL", T, M(0.1));
    r = review(r, "confirmed");
    r = qaResult(ciResult(buildReady(r, T, M(0.1)), true, T, 10), "PASS", T, M(0.1));
    expect(computeMetrics([log(r)]).total.qa).toMatchObject({ passClean: 0, notPassClean: 1, labelled: 1 });
  });
  it("one review counts per (verdict, reviewer): the latest label wins; another reviewer counts apart", () => {
    let r = review(merged(1), "qaMissed");
    r = review(r, "confirmed");
    const once = computeMetrics([log(r)]).total;
    expect(once.qa).toMatchObject({ passDefect: 0, passClean: 1, labelled: 1 });
    expect(once.acGap).toEqual({ reviews: 1, gaps: 0, rate: 0 });
    r = humanReview(r, { person: "Fajar", role: "Approver" }, { label: "acGap", blind: true, note: "" }, T + 30 * MIN)!;
    expect(computeMetrics([log(r)]).total.acGap).toEqual({ reviews: 2, gaps: 1, rate: 0.5 });
  });
  it("a 'retracted' review by the same reviewer of the same verdict takes that review out of the metrics; the log keeps both", () => {
    let r = review(merged(1), "acGap");
    r = review(r, "retracted", true, "Bound to the wrong verdict.");
    const m = computeMetrics([log(r)]).total;
    expect(m.acGap).toEqual({ reviews: 0, gaps: 0, rate: null });
    expect(m.qa.labelled).toBe(0);
    expect(toEvents(r).filter((e) => e.review).map((e) => e.review!.label)).toEqual(["acGap", "retracted"]);
    expect(r.log.at(-1)?.text).toMatch(/^Retracted/);
  });
  it("a review is an Approver's, after QA judged: an Owner never labels, a run with no verdict is refused", () => {
    expect(humanReview(merged(1), { person: "Rina", role: "Owner" }, { label: "confirmed", blind: true, note: "" }, T)).toBeNull();
    const building = buildReady(triaged(intakeDone(newRun({ id: 9, ...LIGHT, requester: "Rina", at: T }), T), T), T, M(0));
    expect(humanReview({ ...building, stage: "building" }, EKO, { label: "confirmed", blind: true, note: "" }, T)).toBeNull();
  });
  it("human minutes per delivery: how long merged runs waited on people, from decision timestamps", () => {
    const m = computeMetrics([log(merged(1)), log(merged(2))]).total;
    expect(m.humanDecisions).toBe(4);
    expect(m.humanWaitMinutesPerDelivery).toBeCloseTo(10);
  });
  it("pass^3: a task counts when its first three runs all reached a verified pull request; fewer than three runs are left out", () => {
    const runs = [1, 2, 3].map((id) => log(verified(id), "a", "T1"));
    const failing = [log(verified(4), "a", "T2"), log(verified(5), "a", "T2"), log(parked(6), "a", "T2")];
    const m = computeMetrics([...runs, ...failing, log(verified(7), "a", "T3")]).total;
    // Six runs compared, one of them parked: a single try passed 5 of 6 times (pass^1).
    expect(m.pass3).toEqual({ tasks: 2, passed: 1, triesPassed: 5, rate: 0.5 });
  });
  it("per project and in total", () => {
    const out = computeMetrics([log(merged(1), "a"), log(parked(2), "b")]);
    expect(out.byProject.a).toMatchObject({ delivered: 1, vdr: 1 });
    expect(out.byProject.b).toMatchObject({ delivered: 0, vdr: 0, cvd: null });
    expect(out.total).toMatchObject({ runs: 2, delivered: 1 });
  });
  it("only events count: a log with a refused line still reads", () => {
    const evs: RunEvent[] = [makeEvent({ run: 1, seq: 1, at: T, actor: "Owner", person: "Rina", kind: "decision", title: "Request sent", text: "", policyVersion: "p" })];
    expect(computeMetrics([{ project: "a", run: 1, task: "x", events: evs }]).total).toMatchObject({ runs: 1, open: 1, delivered: 0, vdr: null });
  });
});
