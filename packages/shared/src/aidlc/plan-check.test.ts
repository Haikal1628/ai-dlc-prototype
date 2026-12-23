import { describe, expect, it } from "vitest";
import { PLAN_CHECK_MAX, planCheckDue, planCheckFor, planCheckOf } from "./plan-check";
import { recommend } from "./recommend";
import { decideG1, intakeDone, newRun, planChecked, planReady, runCost, triaged, withBaseline, withPlanSummary, type RunState } from "./run";
import { parseEvent, toEvents } from "./events";

const T = Date.UTC(2026, 11, 23, 5), M = { cost: 0.04, ms: 900 };
const V = "a".repeat(64), V2 = "b".repeat(64);
const PLAN = { build: "A CSV export of the monthly report.", criteria: ["The file opens in a spreadsheet"], notIncluded: [], fields: [] };
const YES = { recommend: "approve" as const, reasons: ["The criterion covers the export.", "Nothing extra is planned."], check: ["Which columns do you want?"] };
const atG1 = (): RunState => {
  const r = planReady(triaged(intakeDone(newRun({ id: 1, title: "Export monthly report to CSV", text: "Download the monthly report as CSV.", requester: "Rina", at: T }), T), T), T, M);
  return withPlanSummary(withBaseline(r, V), PLAN);
};

describe("the plan check (PRD 12.13 item 4)", () => {
  it("takes approve or change with two or three reasons; anything else, a reject included, is no check", () => {
    expect(planCheckOf(YES)).toEqual(YES);
    expect(planCheckOf({ ...YES, recommend: "change", check: [] })?.recommend).toBe("change");
    for (const bad of [null, "approve", { ...YES, recommend: "reject" }, { ...YES, reasons: ["One."] }, { ...YES, reasons: ["1", "2", "3", "4"] }, { ...YES, reasons: ["a", " "] },
      { ...YES, check: undefined }, { ...YES, check: Array(PLAN_CHECK_MAX.check + 1).fill("x") }, { ...YES, reasons: ["a", 2] }]) expect(planCheckOf(bad)).toBeNull();
  });
  it("each line is one row, capped and redacted", () => {
    const c = planCheckOf({ ...YES, reasons: ["a\nb\u202ec", "x".repeat(400)], check: ["secret=ABCDEFGHJKMNPQRS"] })!;
    expect(c.reasons[0]).toBe("a b c");
    expect(c.reasons[1]).toHaveLength(PLAN_CHECK_MAX.text);
    expect(c.check[0]).not.toContain("ABCDEFGHJKMNPQRS");
  });
  it("due once per plan version, only at the plan approval, never on a high-risk run or without the short plan", () => {
    const r = atG1();
    expect(r.stage).toBe("g1");
    expect(planCheckDue(r)).toBe(true);
    expect(planCheckDue(planChecked(r, YES, T, M))).toBe(false);
    expect(planCheckDue(planChecked(r, null, T, M))).toBe(false);
    expect(planCheckDue(withPlanSummary(withBaseline(planChecked(r, YES, T, M), V2), PLAN))).toBe(true);
    expect(planCheckDue({ ...r, planSummary: null })).toBe(false);
    expect(planCheckDue({ ...r, triage: { ...r.triage!, risk: "High" } })).toBe(false);
    expect(planCheckDue(decideG1(r, { person: "Rina", role: "Owner" }, "approve", "", T, V)!)).toBe(false);
  });
  it("suggests on the card only for the version it read; its cost and event are on the run", () => {
    const r = planChecked(atG1(), YES, T, M);
    expect(recommend({ gate: "g1", run: r })).toEqual({ choice: "approve", because: "planChecked" });
    expect(planCheckFor(r)).toEqual(YES);
    expect(recommend({ gate: "g1", run: withBaseline(r, V2) })).toBeNull();
    expect(recommend({ gate: "g1", run: planChecked(atG1(), null, T, M) })).toBeNull();
    expect(recommend({ gate: "g1", run: { ...r, triage: { ...r.triage!, risk: "High" } } })).toBeNull();
    expect(runCost(r)).toBeCloseTo(0.08);
    const e = toEvents(r).at(-1)!;
    expect(e).toMatchObject({ actor: "Orchestrator", title: "Plan check: approve suggested", version: V });
    expect(parseEvent(JSON.parse(JSON.stringify(e)))).not.toBeNull();
  });
  it("a run already decided is left as it is", () => {
    const gone = decideG1(atG1(), { person: "Rina", role: "Owner" }, "change", "Add the totals", T, V)!;
    expect(planChecked(gone, YES, T, M)).toBe(gone);
  });
});
