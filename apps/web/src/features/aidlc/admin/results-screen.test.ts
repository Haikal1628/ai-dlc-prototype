import { describe, expect, it } from "vitest";
import { BY_PROJECT_HEADS } from "./results-screen";

// U5 (PRD l.759) on Insights / Results' By project table: fixed columns, numbers right-aligned.
describe("Results' By project table (U5)", () => {
  it("every column but the project has a fixed width; made, cost and wait are right-aligned", () => {
    expect(BY_PROJECT_HEADS.filter((c) => !/(?<![\w-])w-\d+\b/.test(c.className)).map((c) => c.key)).toEqual(["project"]);
    expect(BY_PROJECT_HEADS.filter((c) => /\btext-right\b/.test(c.className)).map((c) => c.key)).toEqual(["made", "cost", "wait", "view"]);
  });
});
