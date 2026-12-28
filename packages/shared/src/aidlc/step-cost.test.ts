import { describe, expect, it } from "vitest";
import { parseTitle } from "./event-titles";
import { PARK_CAUSES, buildReady, callFailed, ciResult, decideParked, failureCard, gateFailed, intakeDone, newRun, planCheckDropped, planChecked, planReady, qaResult, stepCostStopped, triaged, waitingOn, withBaseline, runCost } from "./run";

/**
 * The per-step cost guard (PRD 0.98 section 7, keputusan 20; pesanan A4): a step that reaches its own dollar limit parks
 * the run with the cause `stepCostLimit`. It is not the run's cost cap, which only warns (PRD 0.64).
 */
const T = 1_800_000_000_000;
const FULL = { title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV." };
const building = () => {
  const r = triaged(intakeDone(newRun({ id: 1, title: "Fix typo in a label", text: "The label says Recieve.", requester: "Rina", at: T }), T), T);
  expect(r.stage).toBe("building");
  return r;
};

describe("a step that reaches its cost limit parks the run (pesanan A4)", () => {
  it("parks with the cause stepCostLimit; the step's cost is on its event and counts toward the run", () => {
    const r = stepCostStopped(building(), T + 5, { cost: 3.02, ms: 900_000 }, "Builder", 3);
    expect([r.stage, r.parkCause, r.from]).toEqual(["parked", "stepCostLimit", "building"]);
    const e = r.log.find((x) => x.title === "Step stopped at its cost limit")!;
    expect(e).toMatchObject({ actor: "Builder", cost: 3.02, ms: 900_000, text: "This step reached its cost limit of $3.00. It cost $3.02." });
    expect(parseTitle(e.title)).toMatchObject({ key: "stepCostStopped" });
    expect(runCost(r)).toBeCloseTo(3.02);
    expect(PARK_CAUSES).toContain("stepCostLimit");
  });

  it("the failure card says so in plain words, and the same people decide as after a gate refusal", () => {
    const r = stepCostStopped(building(), T + 5, { cost: 3.02, ms: 1 }, "Builder", 3);
    const card = failureCard(r, "This step reached its cost limit.")!;
    expect(card.what).toBe("This step reached its cost limit.");
    expect(card.causedBy).toBe("agent");
    expect(card.attempts).toBe("A step that reaches its cost limit stops at once; there is no automatic retry.");
    expect(waitingOn(r)).toBe("Approver");
  });

  it("try again goes back to the step it stopped in; a full-path run may take a new plan; close ends it", () => {
    const lead = { person: "Dimas", role: "Approver" as const };
    const light = stepCostStopped(building(), T + 5, { cost: 3.02, ms: 1 }, "Builder", 3);
    expect(decideParked(light, lead, "resume", "", T + 9)).toMatchObject({ stage: "building", parkCause: null });
    expect(decideParked(light, lead, "replan", "", T + 9)).toBeNull(); // the light path has no plan to rewrite
    expect(decideParked(light, lead, "close", "", T + 9)).toMatchObject({ stage: "rejected", closed: true });
    // stopped while the plan was written: back to planning, never to code before G1
    const planning = triaged(intakeDone(newRun({ id: 2, ...FULL, requester: "Rina", at: T }), T), T);
    const stopped = stepCostStopped(planning, T + 5, { cost: 1.01, ms: 1 }, "Planner", 1);
    expect(decideParked(stopped, lead, "resume", "", T + 9)).toMatchObject({ stage: "planning", parkCause: null });
    expect(decideParked(stopped, lead, "replan", "", T + 9)).toMatchObject({ stage: "planning", replanning: false });
  });

  it("outside a working stage nothing is stopped", () => {
    const atG1 = planReady(triaged(intakeDone(newRun({ id: 3, ...FULL, requester: "Rina", at: T }), T), T), T, { cost: 0.1, ms: 1 });
    expect(stepCostStopped(atG1, T, { cost: 9, ms: 1 }, "Planner", 1)).toBe(atG1);
    void buildReady;
  });
});

/** An AI call that gave no answer was paid for all the same (E7): the run's cost holds it, or says that it is a lower bound. */
describe("a call that ended without an answer", () => {
  const LOST = "Step interrupted, cost unknown", UNKNOWN = "Its cost is unknown, so the run's cost is shown as a lower bound.";

  it("what it cost counts, on an event of that agent before the outcome's own", () => {
    const r = gateFailed(callFailed(building(), T + 5, "Builder", 1, { cost: 1.37, ms: 60_000 }), "The Software Engineer failed to run.", T + 5);
    expect([r.stage, runCost(r), r.costLowerBound]).toEqual(["parked", 1.37, false]);
    const e = r.log.find((x) => x.title === "Step ended without an answer")!;
    expect(e).toMatchObject({ actor: "Builder", cost: 1.37, ms: 60_000, text: "It cost $1.37, which counts for this run all the same." });
    expect(parseTitle(e.title)).toMatchObject({ key: "stepUnanswered" });
  });

  it("nothing spent, nothing told; no word of the cost makes the run's cost a lower bound", () => {
    const r = building();
    expect(callFailed(r, T, "Builder", 1, { cost: 0, ms: 5 })).toBe(r);
    const lost = callFailed(r, T, "Builder", 2, null);
    expect(lost.costLowerBound).toBe(true);
    expect(lost.log.at(-1)).toMatchObject({ actor: "Orchestrator", title: LOST, text: `Software Engineer, attempt 2, ended without saying what it cost. ${UNKNOWN}` });
  });

  it("QA and the plan check never read as free when nobody knows what they cost", () => {
    const qa = qaResult(ciResult(buildReady(building(), T, { cost: 0.2, ms: 1 }), true, T, 1), "INCONCLUSIVE", T, null, undefined, undefined, "Cut off.");
    expect(qa.log.find((e) => e.title === "QA verdict: INCONCLUSIVE")!.text).toBe("Cut off.");
    const atG1 = withBaseline(planReady(triaged(intakeDone(newRun({ id: 3, ...FULL, requester: "Rina", at: T }), T), T), T, { cost: 0.1, ms: 1 }), "a".repeat(64));
    expect(planChecked(atG1, null, T, null).log.at(-1)!.text).not.toMatch(/Cost/);
    expect(planChecked(atG1, null, T, { cost: 0.1, ms: 1 }).log.at(-1)!.text).toMatch(/ Cost \$0\.10\.$/);
  });

  it("a plan check whose run moved on is dropped, its cost is not", () => {
    const r = building();
    const paid = planCheckDropped(r, T, { cost: 0.12, ms: 9 });
    expect([paid.stage, runCost(paid), paid.planCheck ?? null]).toEqual(["building", 0.12, null]);
    expect(paid.log.at(-1)).toMatchObject({ title: "Plan check gave no suggestion", text: "The run changed before the plan check was done, so its answer is not used. Cost $0.12." });
    expect(planCheckDropped(r, T, null)).toMatchObject({ costLowerBound: true, log: { length: r.log.length + 1 } });
    expect(planCheckDropped(r, T, { cost: 0, ms: 9 })).toBe(r);
  });
});
