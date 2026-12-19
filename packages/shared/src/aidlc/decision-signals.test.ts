import { describe, expect, it } from "vitest";
import { decisionSignals } from "./decision-signals";

const row = (gate: string, choice: string, followedRecommendation: boolean | null, reason = "") => ({ gate, choice, followedRecommendation, reason });

describe("decisionSignals (decision 24, PRD 6)", () => {
  it("the follow rate counts only decisions that had a recommendation", () => {
    const s = decisionSignals([row("g2", "approve", true), row("parked", "close", false), row("g1", "approve", null), row("g2", "approve", true)]);
    expect(s.follow).toEqual({ withRecommendation: 3, followed: 2, rate: 2 / 3 });
  });
  it("with no recommendation shown the rate is not measured (null), never 0", () => {
    expect(decisionSignals([row("g1", "approve", null)]).follow.rate).toBeNull();
    expect(decisionSignals([]).follow).toEqual({ withRecommendation: 0, followed: 0, rate: null });
  });
  it("an approval at G1 or G2 without a comment is a rubber-stamp signal; blank space is no comment, other choices don't count", () => {
    const s = decisionSignals([row("g1", "approve", null, ""), row("g2", "approve", true, "  "), row("g2", "approve", true, "Tried the export, rows match."),
      row("g2", "rework", false, ""), row("parked", "resume", true, "")]);
    expect(s.noComment).toEqual({ approvals: 3, withoutComment: 2, rate: 2 / 3 });
  });
});
