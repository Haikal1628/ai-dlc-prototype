import { describe, expect, it } from "vitest";
import { planSummaryOf, shortPlan } from "./plan-summary";
import { newRun, withBaseline, withPlanSummary } from "./run";

/** The plan in short form for the plan approval card (PRD 12.13 item 1, pesanan C1). */
const OK = { build: "Admins download the monthly report as CSV.", criteria: ["AC-1 the file opens in a spreadsheet."], notIncluded: ["PDF export."], fields: ["backend", "frontend"] };
const V = "a".repeat(64);

describe("planSummaryOf", () => {
  it("reads one that has exactly its four keys, trimmed", () => {
    expect(planSummaryOf({ ...OK, build: "  Admins download the monthly report as CSV. " })).toEqual(OK);
    expect(planSummaryOf({ ...OK, notIncluded: [], fields: [] })).toMatchObject({ notIncluded: [], fields: [] });
  });
  it("refuses anything else: a missing or extra key, no criterion, an unknown or repeated field, a line break, too long", () => {
    const { fields: _f, ...noFields } = OK;
    for (const bad of [null, "text", [], noFields, { ...OK, extra: 1 }, { ...OK, criteria: [] }, { ...OK, fields: ["mobile"] }, { ...OK, fields: ["backend", "backend"] },
      { ...OK, build: "two\nlines" }, { ...OK, build: "x".repeat(301) }, { ...OK, criteria: [""] }, { ...OK, notIncluded: [3] }, { ...OK, criteria: Array(21).fill("AC") },
      { ...OK, build: "one\u2028line" }, { ...OK, build: "abc\u202edef" }, { ...OK, criteria: ["tab\there"] }]) {
      expect(planSummaryOf(bad), JSON.stringify(bad)?.slice(0, 60)).toBeNull();
    }
  });
});

describe("bound to the plan version", () => {
  const run = withBaseline(newRun({ id: 1, title: "Export", text: "CSV.", requester: "Rina", at: 1 }), V);
  it("is kept with the version it was read with; the card shows it only for that version", () => {
    const r = withPlanSummary(run, planSummaryOf(OK));
    expect(r.planSummary).toEqual({ ...OK, version: V });
    expect(shortPlan(r.planSummary, V)).toEqual(OK);
    expect(shortPlan(r.planSummary, "b".repeat(64))).toBeNull();
  });
  it("none, or no plan version yet: null, and the card says the plan is not available in short form", () => {
    expect(withPlanSummary(run, null).planSummary).toBeNull();
    expect(withPlanSummary({ ...run, baselineVersion: null }, planSummaryOf(OK)).planSummary).toBeNull();
    expect(shortPlan(undefined, V)).toBeNull();
  });
});
