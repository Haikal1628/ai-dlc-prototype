import { describe, expect, it } from "vitest";
import { makeEvent, type RunEvent } from "./events";
import { longestWait, stepTimes } from "./admin-waits";
import { buildReady, ciResult, decideG2, decideG3, deployReadiness, effectApplied, intakeDone, newRun, productionChecked, qaResult, stagingChecked, triaged, withReviewSha, type RunState, type Viewer } from "./run";

/** Insights / Results (Q9): the step a run spent its recorded time in, from its events only. */
const MIN = 60_000;
let seq = 0;
const ev = (min: number, title: string, extra: Partial<RunEvent> = {}): RunEvent =>
  ({ ...makeEvent({ run: 1, seq: ++seq, at: min * MIN, actor: "Orchestrator", kind: "step", title, text: "", policyVersion: "1" }), ...extra });

describe("stepTimes", () => {
  it("gives each gap to the step the earlier event put the run in, and stops at the end", () => {
    seq = 0;
    const t = stepTimes([
      ev(0, "Request sent"), ev(1, "Triage: full path, risk Low"), ev(5, "Waiting for G1"), ev(65, "G1 approved"),
      ev(70, "CI failed (1/2)"), ev(80, "CI green"), ev(82, "Verified PR: waiting for G2"), ev(200, "G2 approved"), ev(201, "Merged"), ev(500, "Pushed to the remote"),
    ]);
    expect(t).toEqual({ request: MIN, plan: 4 * MIN, planApproval: 60 * MIN, build: 5 * MIN, fixTests: 10 * MIN, checks: 2 * MIN, finalApproval: 118 * MIN, adding: MIN });
  });

  it("a question and a pause return to the step they interrupted; an escalation changes nothing", () => {
    seq = 0;
    const t = stepTimes([
      ev(0, "G1 approved"), ev(10, "Blocking question for the Owner"), ev(40, "Question answered"), ev(50, "Run parked"), ev(80, "Run resumed"), ev(90, "Verified PR: waiting for G2"),
      ev(100, "G2 escalated"), ev(130, "G2 rejected"),
    ]);
    expect(t).toEqual({ build: 30 * MIN, question: 30 * MIN, paused: 30 * MIN, finalApproval: 40 * MIN });
  });

  it("interruptions nest: a run parked during a question resumes to the question; an answer with no known step before it counts nothing", () => {
    seq = 0;
    expect(stepTimes([
      ev(0, "G1 approved"), ev(10, "Blocking question for the Owner"), ev(20, "Run parked"), ev(30, "Run parked"), ev(50, "Run resumed"),
      ev(60, "Question answered"), ev(70, "CI green"), ev(71, "G2 rejected"),
    ])).toEqual({ build: 20 * MIN, question: 20 * MIN, paused: 30 * MIN, checks: MIN });
    seq = 0;
    expect(stepTimes([ev(0, "Blocking question for the Owner"), ev(30, "Question answered"), ev(90, "CI green"), ev(91, "Merged")]))
      .toEqual({ question: 30 * MIN, checks: MIN });
  });

  it("a resume ends the pause and an answer the question, whichever came first: the run waits on what is still open", () => {
    seq = 0;
    expect(stepTimes([
      ev(0, "G1 approved"), ev(10, "Run parked"), ev(20, "Blocking question for the Owner"), ev(30, "Run resumed"),
      ev(50, "Question answered"), ev(60, "CI green"), ev(61, "G2 rejected"),
    ])).toEqual({ build: 20 * MIN, paused: 10 * MIN, question: 30 * MIN, checks: MIN });
  });

  it("leaves out reviews labelled after the fact, counts nothing before the first known step and nothing after the last event", () => {
    seq = 0;
    const review = { verdictSeq: 1, label: "confirmed", blind: true } as unknown as RunEvent["review"];
    expect(stepTimes([ev(0, "Something old"), ev(5, "Request sent"), ev(9, "Human review", { review }), ev(10, "Waiting for G1")])).toEqual({ request: 5 * MIN });
    expect(stepTimes([])).toEqual({});
  });
});

describe("Release approval (G3, kontrak G3)", () => {
  it("counts from Waiting for G3 until the release is decided; merging ends the run's own work, so nothing after it counts before that", () => {
    seq = 0;
    expect(stepTimes([
      ev(0, "Verified PR: waiting for G2"), ev(10, "G2 approved"), ev(11, "Merged"), ev(15, "Deploy readiness checked"), ev(20, "Test server healthy"),
      ev(20, "Waiting for G3"), ev(80, "G3 released"), ev(90, "Production healthy"), ev(91, "Live"),
    ])).toEqual({ finalApproval: 10 * MIN, adding: MIN, releaseApproval: 60 * MIN });
    seq = 0;
    // A hold keeps the request waiting for the release: it counts until the release or the cancel.
    expect(stepTimes([ev(0, "Waiting for G3"), ev(30, "G3 held"), ev(200, "G3 cancelled"), ev(201, "Test server stopped")])).toEqual({ releaseApproval: 200 * MIN });
    seq = 0;
    expect(stepTimes([ev(20, "Waiting for G3"), ev(45, "G3 held"), ev(300, "G3 released"), ev(310, "Live")])).toEqual({ releaseApproval: 280 * MIN });
    seq = 0;
    // A park while held is a pause, not the release decision; the resume goes back to waiting for it.
    expect(stepTimes([ev(0, "Waiting for G3"), ev(10, "G3 held"), ev(40, "Run parked"), ev(100, "Run resumed"), ev(130, "G3 released")])).toEqual({ releaseApproval: 70 * MIN, paused: 60 * MIN });
    seq = 0;
    expect(stepTimes([ev(0, "Waiting for G3"), ev(30, "Run parked"), ev(50, "Run resumed"), ev(60, "G3 released")])).toEqual({ releaseApproval: 40 * MIN, paused: 20 * MIN });
  });

  it("a release turned back waits on a person again; one asked again after it was closed counts its own wait only (PRD 19.6)", () => {
    seq = 0;
    expect(stepTimes([ev(0, "Merged"), ev(1, "Waiting for G3"), ev(11, "G3 released"), ev(12, "Release not started"), ev(12, "Waiting for G3"), ev(32, "G3 released"), ev(33, "Live")])).toEqual({ releaseApproval: 30 * MIN });
    seq = 0;
    expect(stepTimes([ev(0, "Merged"), ev(1, "Run parked"), ev(5, "Parked run closed"), ev(100, "Release asked again"), ev(101, "Waiting for G3"), ev(106, "G3 released"), ev(107, "Live")])).toEqual({ releaseApproval: 5 * MIN });
  });

  it("after the merge a park outside the release decision counts nothing: deploy not ready, a rollback that failed after Live", () => {
    seq = 0;
    expect(stepTimes([
      ev(0, "G2 approved"), ev(1, "Merged"), ev(2, "Run parked"), ev(290, "Run resumed"), ev(300, "Waiting for G3"), ev(330, "G3 released"),
      ev(340, "Live"), ev(5000, "Roll back asked"), ev(5001, "Rollback failed"), ev(5001, "Run parked"), ev(8000, "Run resumed"),
    ])).toEqual({ adding: MIN, releaseApproval: 30 * MIN });
  });

  it("parity with the run rules: the titles a real deploy writes give the wait between the test server and the decision", () => {
    const MS = { cost: 0.1, ms: 1000 }, at = (m: number) => 1_800_000_000_000 + m * MIN;
    const who = (person: string, role: Viewer["role"]): Viewer => ({ person, role });
    const health = { target: "staging" as const, url: "http://127.0.0.1:4801/health", status: 200, ms: 5, ok: true, checks: 1 };
    const start = triaged(intakeDone(newRun({ id: 1, title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice.", requester: "Rina", at: at(0) }), at(0)), at(0));
    const verified = withReviewSha(qaResult(ciResult(buildReady(start, at(1), MS), true, at(2), 500), "PASS", at(3), MS), "c".repeat(40));
    const merged = effectApplied(decideG2(verified, who("Dimas", "Approver"), "approve", "ok", at(10))!, { kind: "merge", sha: "d".repeat(40) }, at(11), { deploy: true });
    const g3 = stagingChecked(deployReadiness(merged, { config: true, secrets: [] }, at(12)), health, at(20));
    // As the store keeps them: one event per log entry, in order.
    const log = (r: RunState) => r.log.map((e, i) => makeEvent({ run: 1, seq: i + 1, at: e.at, actor: e.actor, kind: "step", title: e.title, text: e.text, policyVersion: "1" }));
    // Events after the decision, so a decision title that stopped nothing would show as a longer wait.
    const releasing = decideG3(g3, who("Owen", "Owner"), "release", "Looks right.", at(80))!;
    const live = productionChecked(releasing, { ...health, target: "production", url: "http://127.0.0.1:4802/health" }, at(200));
    expect(stepTimes(log(live)).releaseApproval).toBe(60 * MIN);
    const held = decideG3(g3, who("Owen", "Owner"), "hold", "Wait for the demo.", at(45))!;
    const cancelled = effectApplied(decideG3(held, who("Owen", "Owner"), "cancel", "Not this week.", at(400))!, { kind: "stopStaging", sha: "" }, at(401));
    expect(stepTimes(log(cancelled)).releaseApproval).toBe(380 * MIN);
  });
});

describe("longestWait", () => {
  it("the step with the most time over all the runs, with its share", () => {
    seq = 0;
    const a = [ev(0, "Waiting for G1"), ev(30, "G1 approved"), ev(40, "CI green")];
    const b = [ev(0, "Verified PR: waiting for G2"), ev(50, "G2 approved"), ev(60, "Merged")];
    expect(longestWait([a, b])).toEqual({ step: "finalApproval", share: 50 / 100 });
  });

  it("a tie goes to the earlier step; no time at all is null", () => {
    seq = 0;
    expect(longestWait([[ev(0, "Waiting for G1"), ev(10, "Verified PR: waiting for G2"), ev(20, "G2 rejected")]])?.step).toBe("planApproval");
    expect(longestWait([])).toBeNull();
    expect(longestWait([[ev(0, "Merged")]])).toBeNull();
  });
});
