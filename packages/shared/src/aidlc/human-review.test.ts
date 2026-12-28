import { describe, expect, it } from "vitest";
import { reviewedAs, reviewOpen } from "./human-review";
import { buildReady, ciResult, decideG1, effectApplied, humanReview, intakeDone, newRun, planReady, qaResult, triaged, type RunState } from "./run";

const T = 1_800_000_000_000, M = { cost: 0, ms: 1 };
const atG1 = () => planReady(triaged(intakeDone(newRun({ id: 1, title: "Export monthly report to CSV", text: "Admins download it as CSV.", requester: "Rina", at: T }), T), T), T, M);
const building = () => effectApplied(decideG1(atG1(), { person: "Rina", role: "Owner" }, "approve", "", T)!, { kind: "lock", sha: "d".repeat(40) }, T);
const verified = () => qaResult(ciResult(buildReady(building(), T, M), true, T, 500), "PASS", T, M);
const review = (r: RunState, label: "confirmed" | "qaMissed" | "retracted", person = "Rina") =>
  humanReview(r, { person, role: "Approver" }, { label, blind: true, note: "", verdictSeq: 9 }, T)!;

describe("a person's check of QA's result (PRD 11.1)", () => {
  it("is taken while the run waits for a person, never while an agent works or an effect is pending", () => {
    expect(reviewOpen(verified())).toBe(true);
    expect(reviewOpen(building())).toBe(false);
    expect(reviewOpen({ ...verified(), applying: { kind: "merge" } } as RunState)).toBe(false);
  });

  it("is taken once the run has ended", () => {
    expect(reviewOpen({ ...verified(), stage: "merged" })).toBe(true);
    expect(reviewOpen({ ...verified(), stage: "killed" })).toBe(true);
  });

  it("the caller's latest review of a verdict wins; another person's and another verdict's do not count", () => {
    const r = review(review(review(verified(), "qaMissed"), "confirmed"), "retracted", "Dimas");
    expect(reviewedAs(r, "Rina", 9)).toBe("confirmed");
    expect(reviewedAs(r, "Dimas", 9)).toBe("retracted");
    expect(reviewedAs(r, "Rina", 8)).toBeNull();
    expect(reviewedAs(verified(), "Rina", 9)).toBeNull();
  });
});
