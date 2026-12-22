import { describe, expect, it } from "vitest";
import { buildReady, decideParked, intakeDone, newRun, planReady, systemStop, triaged, waitingOn, withBaseline } from "./run";

/**
 * Design ruling on WB 5 (principle 11, no silent skips): a run the worker cannot move on parks with a system cause, for the
 * project Admin: the repository is missing, live mode is on in a build without it, or the project's kill switch is on.
 */
const T = 1_800_000_000_000;
const base = () => newRun({ id: 1, title: "Fix typo in a label", text: "Recieve.", requester: "Rina", at: T });
const building = () => ({ ...buildReady(triaged(intakeDone(base(), T), T), T, { cost: 0.1, ms: 1 }), stage: "building" as const });
const atG1 = () => withBaseline(planReady(triaged(intakeDone({ ...base(), title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV." }, T), T), T, { cost: 0, ms: 1 }), "a".repeat(64));

describe("systemStop", () => {
  it.each([
    ["repoMissing", "Repository not found.", "No folder named tasks-app in the repositories root."],
    ["liveOff", "Live mode is not available on this server. An Admin can turn on live mode.", "This project is set to live, and this worker runs simulations only."],
    ["killSwitch", "The project's kill switch is on.", "Agents edited the wrong files."],
  ] as const)("%s: parked, caused by the system, for the project Admin, the reason on the card; resume returns to where it stopped", (cause, what, why) => {
    const r = systemStop(building(), cause, why, T);
    expect(r).toMatchObject({ stage: "parked", parkCause: cause, from: "building" });
    expect(r.log.at(-1)?.card).toMatchObject({ what, cause: why, causedBy: "system" });
    expect(r.log.at(-1)?.card?.next).toMatch(/^The project Admin decides/);
    expect(waitingOn(r)).toBe("Admin");
    expect(decideParked(r, { person: "Dimas", role: "Approver" }, "resume", "", T)).toBeNull();
    expect(decideParked(r, { person: "Sari", role: "Admin" }, "resume", "Fixed", T)?.stage).toBe("building");
  });

  it("budget: the worker's hard cost limit (a run's own limit, owner 22 Dec 2026) parks the run before an agent step, for the Admin", () => {
    const r = systemStop(building(), "budget", "This run has spent $7.40; its next step could pass its $10.00 limit.", T);
    expect(r).toMatchObject({ stage: "parked", parkCause: "budget", from: "building" });
    expect(r.log.at(-2)).toMatchObject({ title: "Cost limit reached" });
    expect(r.log.at(-1)?.card).toMatchObject({ what: "Budget limit reached.", causedBy: "system" });
    expect(waitingOn(r)).toBe("Admin");
    expect(decideParked(r, { person: "Sari", role: "Admin" }, "resume", "Limit raised", T)?.stage).toBe("building");
  });

  it("a run waiting at a gate parks too and goes back to that gate; a parked or ended run is left as it is", () => {
    const g1 = systemStop(atG1(), "killSwitch", "Stop", T);
    expect(g1).toMatchObject({ stage: "parked", from: "g1" });
    expect(decideParked(g1, { person: "Sari", role: "Admin" }, "resume", "Lifted", T)?.stage).toBe("g1");
    expect(systemStop(g1, "repoMissing", "x", T)).toBe(g1);
    const ended = { ...building(), stage: "merged" as const };
    expect(systemStop(ended, "liveOff", "x", T)).toBe(ended);
  });
});
