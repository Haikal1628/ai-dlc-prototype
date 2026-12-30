import { describe, expect, it } from "vitest";
import { buildReady, decideParked, failureCard, intakeDone, newRun, parkedWays, planReady, SYSTEM_STOPS, systemStop, triaged, waitingOn, withBaseline } from "./run";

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
    ["projectNotLive", "This project is not live, so no agent works on it. Send the request again in a live project.", "This project is not live, and this worker runs live projects only."],
    ["stepFailed", "The system could not finish this step.", "It was tried several times and failed each time."],
  ] as const)("%s: parked, caused by the system, for the project Admin, the reason on the card; resume returns to where it stopped", (cause, what, why) => {
    const r = systemStop(building(), cause, why, T);
    expect(r).toMatchObject({ stage: "parked", parkCause: cause, from: "building" });
    expect(r.log.at(-1)?.card).toMatchObject({ what, cause: why, causedBy: "system" });
    expect(r.log.at(-1)?.card?.next).toMatch(/^The project Admin decides/);
    expect(waitingOn(r)).toBe("Admin");
    expect(decideParked(r, { person: "Dimas", role: "Approver" }, "resume", "", T)).toBeNull();
    // A project that is not live only closes (its own case below): a resume would park again.
    expect(decideParked(r, { person: "Sari", role: "Admin" }, "resume", "Fixed", T)?.stage).toBe(cause === "projectNotLive" ? undefined : "building");
  });

  it("stopped with its project alone: the Product Owner or the Admin resumes; an organisation stop stays the Admin's (Alvien, 23 Dec 2026)", () => {
    const PO = { person: "Owen", role: "Owner" as const }, ADMIN = { person: "Sari", role: "Admin" as const };
    const r = systemStop(building(), "killSwitch", "Stop", T, true);
    expect(waitingOn(r)).toBe("Owner");
    expect(r.log.at(-1)?.card?.attempts).toBe("No agent works on this run until the Product Owner resumes it.");
    for (const v of [PO, ADMIN]) expect(decideParked(r, v, "resume", "Fixed", T)?.stage).toBe("building");
    expect(decideParked(r, { person: "Dimas", role: "Approver" }, "resume", "", T)).toBeNull();
    // Stopped again, now by the organisation: the mark of the first stop is gone.
    const again = systemStop(decideParked(r, PO, "resume", "Fixed", T)!, "killSwitch", "Stop all", T);
    expect(waitingOn(again)).toBe("Admin");
    expect(decideParked(again, PO, "resume", "", T)).toBeNull();
  });

  it("the rows above cover every system stop", () => {
    expect([...SYSTEM_STOPS].sort()).toEqual(["killSwitch", "liveOff", "projectNotLive", "repoMissing", "stepFailed"]);
  });

  it("a run waiting at a gate parks too and goes back to that gate; a parked or ended run is left as it is", () => {
    const g1 = systemStop(atG1(), "killSwitch", "Stop", T);
    expect(g1).toMatchObject({ stage: "parked", from: "g1" });
    expect(decideParked(g1, { person: "Sari", role: "Admin" }, "resume", "Lifted", T)?.stage).toBe("g1");
    expect(systemStop(g1, "repoMissing", "x", T)).toBe(g1);
    const ended = { ...building(), stage: "merged" as const };
    expect(systemStop(ended, "liveOff", "x", T)).toBe(ended);
  });

  it("the ways a card offers are exactly the ways the decision accepts, for every system stop on both paths", () => {
    for (const cause of SYSTEM_STOPS) {
      for (const path of ["light", "full"] as const) {
        const r = systemStop({ ...building(), triage: { ...building().triage!, path } }, cause as "repoMissing", "Why.", T);
        const accepted = (["replan", "resume", "close"] as const).filter((d) => decideParked(r, { person: "Sari", role: "Admin" }, d, "Ok", T) !== null);
        expect(parkedWays(r)).toEqual(accepted);
      }
    }
  });

  it("projectNotLive: only closing is offered and accepted, since a resume would park again", () => {
    const r = systemStop(building(), "projectNotLive", "This project is not live, and this worker runs live projects only.", T);
    expect(parkedWays(r)).toEqual(["close"]);
    expect(decideParked(r, { person: "Sari", role: "Admin" }, "resume", "Try", T)).toBeNull();
    expect(failureCard(r, "Why.")?.next).toBe("The project Admin decides: close the run.");
  });

  it("the card's next step names only the ways the decision accepts: no replan for a full-path run stopped at the test server", () => {
    const full = { ...building(), triage: { ...building().triage!, path: "full" as const } };
    const r = systemStop({ ...full, stage: "staging" as const }, "killSwitch", "Paused.", T);
    expect(parkedWays(r)).toEqual(["resume", "close"]);
    expect(failureCard(r, "Why.")?.next).toBe("The project Admin decides: resume with the limits reset, or close the run.");
  });

  it("projectNotLive: the attempts line promises no resume either", () => {
    const r = systemStop(building(), "projectNotLive", "Why.", T);
    expect(failureCard(r, "Why.")?.attempts).toBe("No agent works on this run. It can only be closed.");
  });
});
