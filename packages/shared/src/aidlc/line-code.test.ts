import { describe, expect, it } from "vitest";
import { lineCases } from "./line-fixtures.test-util";
import { lineCode } from "./status";
import { failureCode, PARK_CAUSES, POLICY, STAGES } from "./run";

/** The L1 line and the failure card as codes (design ruling on W1): the web words them, the English stays the record's. */
const cases = Object.fromEntries(lineCases());
describe("L1 line code", () => {
  it("names the stage and what its words need", () => {
    expect(lineCode(cases["planning replanning"]!)).toEqual({ stage: "planning", replanning: true });
    expect(lineCode(cases["g1 escalated"]!)).toEqual({ stage: "g1", escalated: true });
    expect(lineCode(cases["building rework"]!)).toEqual({ stage: "building", reworks: 2 });
    expect(lineCode(cases["verified 2 approvals escalated"]!)).toEqual({ stage: "verified", approvals: 2, escalated: true });
    expect(lineCode(cases["parked blocked by spec"]!)).toEqual({ stage: "parked", cause: "blocked", by: "Owner" });
    expect(lineCode(cases["rejected closed"]!)).toEqual({ stage: "rejected", closed: true });
    expect(lineCode(cases["merged"]!)).toEqual({ stage: "merged" });
    for (const s of STAGES) expect(lineCode(cases[s]!).stage).toBe(s);
  });
});
describe("failure card code", () => {
  it("is null unless parked with a cause", () => expect(failureCode(cases["ci"]!, POLICY)).toBeNull());
  it("carries the cause, who caused it, the attempts' numbers and who decides next", () => {
    expect(failureCode(cases["parked ciLimit one left"]!, POLICY)).toEqual({
      cause: "ciLimit", causedBy: "agent", attempts: { kind: "ci", used: 1, max: 2, total: 5 }, by: "Approver", escalated: false, full: false,
    });
    expect(failureCode(cases["parked qaLimit escalated full"]!, POLICY)).toMatchObject({ attempts: { kind: "qa", reworks: 1, rework: 2, replans: 0, replan: 1 }, escalated: true, full: true });
    expect(failureCode(cases["parked blocked by access"]!, POLICY)).toMatchObject({ causedBy: "external", attempts: { kind: "default", reworks: 1, rework: 2, ci: 2, ciMax: 2 } });
    expect(failureCode(cases["parked budget"]!, POLICY)).toMatchObject({ causedBy: "system", attempts: { kind: "budget" }, by: "Admin" });
    expect(failureCode(cases["parked g2Timeout"]!, POLICY)).toMatchObject({ causedBy: "person", attempts: { kind: "timeout" } });
    expect(failureCode(cases["parked killSwitch"]!, POLICY)).toMatchObject({ attempts: { kind: "systemStop" } });
  });
  it("every park cause gives a code", () => {
    for (const c of PARK_CAUSES) expect(failureCode(cases[`parked ${c}`]!, POLICY)?.cause).toBe(c);
  });
});
