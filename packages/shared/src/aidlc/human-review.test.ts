import { describe, expect, it } from "vitest";
import { typicalWait } from "./home-runs";
import { reviewCounts, reviewedAs, reviewOpen, workLog } from "./human-review";
import { listRun } from "./lists";
import { plainLine } from "./plain";
import { toEvents } from "./events";
import { computeMetrics } from "./metrics";
import { REVIEW_LABELS, buildReady, ciResult, decideG1, effectApplied, humanReview, intakeDone, newRun, planReady, qaResult, triaged, type RunState } from "./run";

const T = 1_800_000_000_000, M = { cost: 0, ms: 1 };
const atG1 = () => planReady(triaged(intakeDone(newRun({ id: 1, title: "Export monthly report to CSV", text: "Admins download it as CSV.", requester: "Rina", at: T }), T), T), T, M);
const building = () => effectApplied(decideG1(atG1(), { person: "Rina", role: "Owner" }, "approve", "", T)!, { kind: "lock", sha: "d".repeat(40) }, T);
const verified = () => qaResult(ciResult(buildReady(building(), T, M), true, T, 500), "PASS", T, M);
const review = (r: RunState, label: "confirmed" | "qaMissed" | "retracted", person = "Rina") =>
  humanReview(r, { person, role: "Approver" }, { label, blind: true, note: "", verdictSeq: 9 }, T)!;

/** A check stands beside the run's work: days later it moves none of the run's own times (found 28 Dec 2026). */
describe("a check given days after the work", () => {
  const LATER = T + 2 * 86_400_000;
  const late = (r: RunState) => humanReview(r, { person: "Rina", role: "Approver" }, { label: "confirmed", blind: true, note: "" }, LATER)!;
  const merged = (): RunState => ({ ...verified(), stage: "merged", log: [...verified().log, { actor: "Orchestrator", title: "Merged", text: "", at: T + 60_000 }] });

  it("is left out of the run's own work, and every other event stays", () => {
    const r = late(verified());
    expect(r.log).toHaveLength(verified().log.length + 1);
    expect(workLog(r.log)).toEqual(verified().log);
  });

  it("the date a change was added to the app stays, in the whole run and in its list row", () => {
    expect(plainLine(late(merged()))).toEqual({ kind: "added", at: T + 60_000 });
    expect(plainLine(listRun(late(merged())))).toEqual({ kind: "added", at: T + 60_000 });
  });

  it("the typical wait counts from the question, not from the check given while it waited", () => {
    const waited = verified(), asked = waited.log.at(-1)!.at, H = 3_600_000;
    const decided = (r: RunState): RunState => ({ ...r, log: [...r.log, { actor: "Approver", title: "G2 approved", text: "", at: asked + 4 * H, person: "Rina" }] });
    const checked = humanReview(waited, { person: "Rina", role: "Approver" }, { label: "confirmed", blind: true, note: "" }, asked + 3 * H)!;
    const only = (r: RunState): RunState => ({ ...r, log: r.log.filter((e) => !e.title.startsWith("G1")) });
    expect(typicalWait([only(decided(checked))], asked + 5 * H)).toBe(typicalWait([only(decided(waited))], asked + 5 * H));
    expect(typicalWait([only(decided(waited))], asked + 5 * H)).toBe(4 * H);
  });
});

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

  it("says a check counts exactly when the Results metric counts it: every label, blind or not, QA passed or not", () => {
    for (const label of REVIEW_LABELS) for (const blind of [true, false]) for (const verdict of ["PASS", "FAIL"] as const) {
      const judged = qaResult(ciResult(buildReady(building(), T, M), true, T, 500), verdict, T, M);
      const r = humanReview(judged, { person: "Rina", role: "Approver" }, { label, blind, note: "" }, T)!;
      const { qa } = computeMetrics([{ project: "Tasks", run: 1, task: r.title, events: toEvents(r) }]).total;
      expect(qa.passDefect + qa.passClean, `${label} ${blind} ${verdict}`).toBe(reviewCounts(label, blind, verdict === "PASS") ? 1 : 0);
    }
  });

  it("the caller's latest review of a verdict wins; another person's and another verdict's do not count", () => {
    const r = review(review(review(verified(), "qaMissed"), "confirmed"), "retracted", "Dimas");
    expect(reviewedAs(r, "Rina", 9)).toBe("confirmed");
    expect(reviewedAs(r, "Dimas", 9)).toBe("retracted");
    expect(reviewedAs(r, "Rina", 8)).toBeNull();
    expect(reviewedAs(verified(), "Rina", 9)).toBeNull();
  });
});
