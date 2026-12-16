import { describe, expect, it } from "vitest";
import { makeEvent, parseEvent, toEvents, type RunEvent } from "./events";
import { computeMetrics, METRICS_LABEL, type RunLog } from "./metrics";
import { blindReview, buildReady, ciResult, decideG2, intakeDone, newRun, qaResult, stepInterrupted, triaged, type RunState, type Viewer } from "./run";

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
const merged = (id: number, cost = 0.1) => decideG2(verified(id, cost), DIMAS, "approve", "ok", T + 13 * MIN)!;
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
  it("False PASS QA: a full confusion matrix of QA's verdict against a blind human review", () => {
    const passDefect = blindReview(merged(1), EKO, true, "The label is still wrong on the second screen.", T + 20 * MIN)!;
    const passClean = blindReview(merged(2), EKO, false, "", T + 20 * MIN)!;
    const notPassClean = blindReview(parked(3), EKO, false, "", T + 20 * MIN)!;
    const m = computeMetrics([log(passDefect), log(passClean), log(notPassClean), log(merged(4))]).total;
    expect(m.qa).toEqual({ passDefect: 1, passClean: 1, notPassDefect: 0, notPassClean: 1, labelled: 3, falsePassRate: 0.5 });
    expect(toEvents(passDefect).at(-1)).toMatchObject({ review: "defect", person: "Eko", basis: "decision" });
    expect(parseEvent(JSON.parse(JSON.stringify(toEvents(passDefect).at(-1))))).toMatchObject({ review: "defect" });
  });
  it("a blind review is a person's, after QA judged: an agent never labels, a run still building is refused", () => {
    expect(blindReview(merged(1), { person: "Rina", role: "Owner" }, false, "", T)).toBeNull();
    const building = buildReady(triaged(intakeDone(newRun({ id: 9, ...LIGHT, requester: "Rina", at: T }), T), T), T, M(0));
    expect(blindReview({ ...building, stage: "building" }, EKO, false, "", T)).toBeNull();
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
    expect(m.pass3).toEqual({ tasks: 2, passed: 1, rate: 0.5 });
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
