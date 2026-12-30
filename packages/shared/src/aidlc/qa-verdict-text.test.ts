import { describe, expect, it } from "vitest";
import { isQaVerdictText, QA_VERDICT_TEXT } from "./run";

describe("the engine's own sentence on a QA verdict event", () => {
  it("each default is recognised, BLOCKED for every reason; the QA Engineer's own words are not", () => {
    expect(isQaVerdictText(QA_VERDICT_TEXT.PASS)).toBe(true);
    expect(isQaVerdictText(QA_VERDICT_TEXT.FAIL)).toBe(true);
    expect(isQaVerdictText(QA_VERDICT_TEXT.INCONCLUSIVE)).toBe(true);
    for (const by of ["spec", "scope", "lockedTest", "access", "technical"] as const) expect(isQaVerdictText(QA_VERDICT_TEXT.BLOCKED(by))).toBe(true);
    expect(isQaVerdictText("The export test needs the staging database.")).toBe(false);
  });
});
