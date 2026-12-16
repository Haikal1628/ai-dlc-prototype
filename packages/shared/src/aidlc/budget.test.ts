import { describe, expect, it } from "vitest";
import { statusLine } from "./status";
import { budgetStop, buildReady, decideParked, intakeDone, newRun, triaged, waitingOn } from "./run";

/** Design ruling on E5.6 F2: a spend cap stop is the system's, decided by the Admin, never a gate refusal by an agent. */
const T = 1_800_000_000_000;
const building = () => ({ ...buildReady(triaged(intakeDone(newRun({ id: 1, title: "Fix typo in a label", text: "Recieve.", requester: "Rina", at: T }), T), T), T, { cost: 0.1, ms: 1 }), stage: "building" as const });

describe("budget stop", () => {
  it("parks as 'Budget limit reached', caused by the system, decided by the Admin", () => {
    const r = budgetStop(building(), "Batch cap reached: $2.950 of $3 spent.", T);
    expect(r).toMatchObject({ stage: "parked", parkCause: "budget", from: "building" });
    const card = r.log.at(-1)?.card;
    expect(card).toMatchObject({ what: "Budget limit reached.", causedBy: "system" });
    expect(card?.cause).toMatch(/Batch cap reached/);
    expect(card?.next).toMatch(/^The project Admin decides/);
    expect(r.log.some((e) => e.title === "Gate failed")).toBe(false);
    expect(waitingOn(r)).toBe("Admin");
    expect(statusLine(r)).toMatch(/Waiting on the Project Admin\.$/);
  });
  it("only the Admin acts on it; resume goes back to the step that was stopped", () => {
    const r = budgetStop(building(), "cap", T);
    expect(decideParked(r, { person: "Dimas", role: "Approver" }, "resume", "", T)).toBeNull();
    expect(decideParked(r, { person: "Sari", role: "Admin" }, "resume", "Budget raised", T)?.stage).toBe("building");
  });
});
