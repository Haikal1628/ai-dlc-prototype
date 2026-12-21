import { describe, expect, it } from "vitest";
import { makeEvent, type RunEvent } from "./events";
import { longestWait, stepTimes } from "./admin-waits";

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
