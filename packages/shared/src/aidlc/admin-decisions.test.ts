import { describe, expect, it } from "vitest";
import { answerOf, AUDIT_GATES, choicesOf, DECISION_OUTCOMES, DECISION_SERIES, decisionOutcome, seriesOf, suggestionOf, weekIndex, weekStarts } from "./admin-decisions";
import { jakartaDayStart } from "./caps";

const DAY = 86_400_000;

describe("decisionOutcome", () => {
  it("names each stored choice in the table's words", () => {
    expect([..."approve change rework reject answer resume replan close reopen again release hold cancel rollback kill".split(" ")].map(decisionOutcome)).toEqual([
      "approved", "sentBack", "sentBack", "rejected", "answered", "tryAgain", "newPlan", "closed", "reopened", "releaseAsked", "released", "held", "cancelled", "rolledBack", "stopped",
    ]);
  });
  it("an unknown choice is no outcome the table invents", () => expect(decisionOutcome("maybe")).toBeNull());
  it("choicesOf is the inverse: every outcome has its choices, and each choice one outcome", () => {
    const all = DECISION_OUTCOMES.flatMap((o) => choicesOf(o).map((c) => [c, o] as const));
    for (const [c, o] of all) expect(decisionOutcome(c)).toBe(o);
    expect(new Set(all.map(([c]) => c)).size).toBe(all.length);
    expect(DECISION_OUTCOMES.every((o) => choicesOf(o).length > 0)).toBe(true);
  });
});

describe("seriesOf", () => {
  it("stacks the four PRD kinds, Release (G3 and a rollback) and a stopped request, so the chart counts every decision", () => {
    expect(AUDIT_GATES.map(seriesOf)).toEqual(["planApproval", "finalApproval", "release", "release", "question", "paused", "stopped"]);
    expect(DECISION_SERIES).toEqual(["planApproval", "finalApproval", "question", "paused", "release", "stopped"]);
  });
});

describe("suggestionOf", () => {
  it("reads followed_recommendation: true, false, or no suggestion shown", () => {
    expect([true, false, null].map(suggestionOf)).toEqual(["followed", "wentAgainst", "none"]);
  });
});

describe("weeks", () => {
  // Tuesday 22 Dec 2026, 13:00 in Jakarta.
  const now = Date.UTC(2026, 11, 22, 6);
  const today = jakartaDayStart(now);
  it("ends with the week of today: seven Jakarta days up to and including today, oldest first", () => {
    const starts = weekStarts(now, 5);
    expect(starts).toHaveLength(5);
    expect(starts.at(-1)).toBe(today - 6 * DAY);
    expect(starts[0]).toBe(today - 34 * DAY);
  });
  it("puts a moment in its week, counted back from the last; before the first is out", () => {
    expect(weekIndex(now, now, 5)).toBe(4);
    expect(weekIndex(today - 6 * DAY, now, 5)).toBe(4);
    expect(weekIndex(today - 6 * DAY - 1, now, 5)).toBe(3);
    expect(weekIndex(today - 34 * DAY, now, 5)).toBe(0);
    expect(weekIndex(today - 34 * DAY - 1, now, 5)).toBeNull();
  });
});

describe("answerOf: the option picked, from the answer's event", () => {
  it("reads the option after the question, also with the escalation sentence or a question that quotes", () => {
    expect(answerOf('"Which list first?" Answer: Yes, overdue first.')).toBe("Yes, overdue first");
    expect(answerOf('"Sort by date?" Answer: No. Decided through escalation by the project Admin; the decision belonged to the Owners.')).toBe("No");
    expect(answerOf('"Use "Answer: A" or B?" Answer: B.')).toBe("B");
  });
  it("is null for any other text", () => {
    expect(answerOf("G1 approved")).toBeNull();
    expect(answerOf("")).toBeNull();
  });
});
