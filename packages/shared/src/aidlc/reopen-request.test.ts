import { describe, expect, it } from "vitest";
import { stepTimes } from "./admin-waits";
import { computeMetrics } from "./metrics";
import {
  buildReady, ciResult, decideG1, decideParked, effectApplied, intakeDone, isEnded, newRun, parkedWays, planReady, qaResult, reopenProblem, reopenRun, reopenSeat,
  stopRun, triaged, withBaseline, type RunState, type Viewer,
} from "./run";
import { toEvents } from "./events";
import { viewerCode, type Project } from "./members";

/**
 * A closed request is opened again (PRD 1.38): it is paused exactly where it was when it was closed, and the person then
 * chooses on its card. Nothing starts by itself, and what is in the app's code already is never opened again.
 */
const T = 1_800_000_000_000, M = { cost: 0.1, ms: 1000 };
const RINA: Viewer = { person: "Rina", role: "Owner" }, OWEN: Viewer = { person: "Owen", role: "Owner" };
/** A technical block waits on the Approver's seat, which a Product Owner holds too. */
const SEAT: Viewer = { person: "Owen", role: "Approver" };
const FULL = { title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV." };
const sent = () => newRun({ id: 1, ...FULL, requester: "Rina", at: T });
const planning = () => triaged(intakeDone(effectApplied({ ...sent(), applying: { kind: "start" } } as RunState, { kind: "start", sha: "a".repeat(40) }, T), T), T);
const approved = () => decideG1(withBaseline(planReady(planning(), T, M), "a".repeat(64)), OWEN, "approve", "", T)!;
const building = () => effectApplied(approved(), { kind: "lock", sha: "b".repeat(40) }, T);
const blocked = () => qaResult(ciResult(buildReady(building(), T, M), true, T, 500), "BLOCKED", T, M, undefined, "technical");
const closed = (r: RunState, v = r.parkCause === "stopped" ? OWEN : SEAT) => decideParked(r, v, "close", "Not now.", T + 5)!;

describe("opening a closed request again", () => {
  it("it is paused where it was, with the same ways on and the same record; the reason is kept and no agent starts", () => {
    const was = blocked(), end = closed(was);
    expect([was.stage, isEnded(end), reopenProblem(end)]).toEqual(["parked", true, null]);
    const back = reopenRun(end, SEAT, "Needed after all.", T + 9)!;
    expect({ ...back, log: [], at: 0 }).toEqual({ ...was, log: [], at: 0, reopenedAt: T + 9 });
    expect(back).toMatchObject({ stage: "parked", at: T + 9, closed: false });
    expect(back.log.slice(end.log.length)).toEqual([{ actor: "Approver", person: "Owen", title: "Request reopened", text: 'The request is paused again where it was closed. No agent works until a person decides. Reason: "Needed after all.".', at: T + 9 }]);
    expect(parkedWays(back)).toEqual(parkedWays(was));
    expect(decideParked(back, SEAT, "resume", "", T + 10)!.stage).toBe(decideParked(was, SEAT, "resume", "", T + 10)!.stage);
  });

  it("a step not applied yet when it was closed is due again: the branch is still made, the approved tests are still locked", () => {
    for (const [r, kind] of [[{ ...sent(), applying: { kind: "start" } } as RunState, "start"], [approved(), "lock"]] as const) {
      const end = closed(stopRun(r, RINA, "", T + 1)!, RINA);
      expect(end.applying).toBeNull();
      expect(reopenRun(end, RINA, "", T + 9)!.applying).toMatchObject({ kind });
      // Closed before that step was kept with the request: going on would skip it, so it is refused instead.
      const old = { ...end, closedWith: undefined };
      expect([reopenProblem(old), reopenRun(old, RINA, "", T + 9)]).toEqual(["This request was closed before its first steps were done, so it can't be reopened. Send it as a new request.", null]);
    }
    const old = { ...closed(blocked()), closedWith: undefined };
    expect(reopenRun(old, SEAT, "", T + 9)).toMatchObject({ stage: "parked", from: "qa" });
  });

  it("closed and opened twice keeps nothing of the first time", () => {
    const twice = reopenRun(closed(reopenRun(closed(blocked()), SEAT, "", T + 9)!), SEAT, "", T + 12)!;
    expect(twice).toMatchObject({ stage: "parked", closed: false });
    expect("closedWith" in twice).toBe(false);
  });

  it("only a closed request: not one that is open, was rejected at an approval, or whose change is in the app's code", () => {
    const why = (r: RunState) => { expect(reopenRun(r, OWEN, "", T + 9)).toBeNull(); return reopenProblem(r); };
    const open = "This request is not closed, so there is nothing to reopen.";
    expect([why(building()), why(blocked()), why(decideG1(withBaseline(planReady(planning(), T, M), "a".repeat(64)), OWEN, "reject", "No.", T)!)]).toEqual([open, open, open]);
    const deploy = { ...closed(blocked()), parkCause: "deployNotReady" as const, from: "staging" as const };
    expect(why(deploy)).toBe("This request's change is in the app's code already, so it can't be reopened. Send a new request for what is still needed.");
    expect(why({ ...closed(blocked()), parkCause: "projectNotLive" as const })).toBe("This request can't go on in this project, so it can't be reopened. Send it as a new request.");
  });

  it("whoever could decide it before it was closed may open it again, nobody else", () => {
    const team: Project = { delegations: [], members: [{ person: "Rina", roles: ["Member"] }, { person: "Budi", roles: ["Member"] }, { person: "Owen", roles: ["Owner"] }, { person: "Ana", roles: ["Admin"] }] };
    const may = (r: RunState) => ["Rina", "Budi", "Owen", "Ana"].filter((p) => !("code" in viewerCode(team, p, "parked", reopenSeat(r), T)));
    expect(may(closed(stopRun(building(), RINA, "", T + 1)!, RINA))).toEqual(["Rina", "Owen", "Ana"]);
    expect(may(closed(stopRun(building(), OWEN, "", T + 1)!))).toEqual(["Owen", "Ana"]);
    expect(may(closed(blocked()))).toEqual(["Owen", "Ana"]);
    // Rina stopped it, a Product Owner closed it: not hers to open again.
    expect(may(closed(stopRun(building(), RINA, "", T + 1)!))).toEqual(["Owen", "Ana"]);
  });

  it("the numbers read it as paused again, and the time it was closed counts for no step", () => {
    const back = reopenRun(closed(stopRun(building(), OWEN, "", T + 1)!), OWEN, "", T + 60_000)!;
    const log = toEvents(back), last = log.at(-1)!;
    const count = (evs: typeof log) => computeMetrics([{ run: 1, events: evs } as never]);
    expect(JSON.stringify(count(log))).toBe(JSON.stringify(count(log.filter((e) => !/^(Parked run closed|Request reopened)$/.test(e.title)))));
    const merged = (evs: typeof log) => [...evs, { ...last, seq: 999, at: T + 60_000, title: "Merged", text: "", source: "system" as const, person: undefined }];
    const wait = (evs: typeof log) => computeMetrics([{ project: "p", run: 1, events: merged(evs) } as never]).total.humanWaitMinutesPerDelivery!;
    expect(wait(log)).toBeLessThan(0.01);
    const goes = decideParked(back, OWEN, "resume", "", T + 61_000)!;
    const times = stepTimes([...toEvents(goes), { ...last, seq: 999, at: T + 63_000, title: "CI green", text: "" }]);
    // Paused from 1 s until it was closed at 5 ms past the start's clock is nothing; reopened for 1 s; then built for 2 s more.
    expect(times.paused).toBeLessThan(60_000);
    expect(times.build).toBeGreaterThanOrEqual(2000);
  });
});
