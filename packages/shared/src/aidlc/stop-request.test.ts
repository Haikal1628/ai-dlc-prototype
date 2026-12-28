import { describe, expect, it } from "vitest";
import { decider } from "./home";
import { viewerCode, viewerFor, type Project } from "./members";
import { recommend } from "./recommend";
import {
  askQuestion, blockReason, buildReady, ciResult, decideG1, decideParked, effectApplied, intakeDone, newRun, parkedWays, planReady, qaResult, runCostText, stopProblem,
  stopRun, triaged, upgradeToFull, waitingOn, withBaseline, type RunState, type Stage, type Viewer,
} from "./run";
import { statusLine } from "./status";

/**
 * A person stops one request (PRD 1.34): the AI's work on it ends at once and the request is paused, not ended. Nothing
 * failed, so it goes on exactly where it was; or its plan is written anew, or it is closed.
 */
const T = 1_800_000_000_000, M = { cost: 0.1, ms: 1000 };
const RINA: Viewer = { person: "Rina", role: "Owner" }, OWEN: Viewer = { person: "Owen", role: "Owner" }, ANA: Viewer = { person: "Ana", role: "Admin" };
const FULL = { title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV." };
const sent = () => newRun({ id: 1, ...FULL, requester: "Rina", at: T });
const planning = () => triaged(intakeDone(sent(), T), T);
const atG1 = () => withBaseline(planReady(planning(), T, M), "a".repeat(64));
const building = () => effectApplied(decideG1(atG1(), OWEN, "approve", "", T)!, { kind: "lock", sha: "b".repeat(40) }, T);
const asked = () => askQuestion(building(), "Builder", { text: "Which delimiter?", options: ["comma", "semicolon"], blocking: true }, T);
const WORKING: [Stage, RunState][] = [
  ["intake", sent()], ["triage", intakeDone(sent(), T)], ["planning", planning()], ["building", building()],
  ["ci", buildReady(building(), T, M)], ["qa", ciResult(buildReady(building(), T, M), true, T, 500)], ["needsInput", asked()],
];
/** Budi is a member who sent nothing here; Rina sent the request and may do nothing else on her own. */
const team: Project = { delegations: [], members: [
  { person: "Rina", roles: ["Member"], canRequest: false, canApproveOwn: false }, { person: "Budi", roles: ["Member"] },
  { person: "Owen", roles: ["Owner"] }, { person: "Ana", roles: ["Admin"] },
] };

describe("stopping one request", () => {
  it.each(WORKING)("at %s: paused there by a person, with the reason, and nothing about it called a failure", (stage, r) => {
    const s = stopRun(r, RINA, "Wrong page.", T + 1)!;
    expect(s).toMatchObject({ stage: "parked", parkCause: "stopped", stoppedBy: "Rina", from: stage, at: T + 1, escalated: false });
    expect(s.log.slice(r.log.length).map((e) => [e.actor, e.person, e.title])).toEqual([["Owner", "Rina", "Request stopped"], ["Orchestrator", undefined, "Run parked"]]);
    expect(s.log.at(-2)!.text).toBe('The AI stops working on this request. Reason: "Wrong page.".');
    expect(s.log.at(-1)!.card).toEqual({
      what: "A person stopped this request.", cause: 'The work was stopped on purpose; nothing failed. Reason: "Wrong page.".', causedBy: "person",
      impact: "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      attempts: "Nothing failed, so no limit was used: the run goes on where it stopped.",
      next: `An Owner decides: let it go on where it stopped, ${parkedWays(s).includes("replan") ? "replan, " : ""}or close the run.`,
    });
    expect(waitingOn(s)).toBe("Owner");
    expect(statusLine(s)).toBe("Paused: A person stopped this request. Waiting on a Product Owner.");
  });

  it("the agent it cut off is written down, so what the request cost is never shown as exact", () => {
    const s = stopRun(building(), OWEN, "", T + 1, { agent: "Builder", attempt: 2 })!;
    expect(s.log.slice(-3).map((e) => e.title)).toEqual(["Request stopped", "Step interrupted, cost unknown", "Run parked"]);
    expect(s.log.at(-2)!.text).toMatch(/^Software Engineer, attempt 2, was cut off because a person stopped the work\./);
    expect(runCostText(s)).toMatch(/^at least /);
    expect(s.log.at(-1)!.card!.cause).toBe("The work was stopped on purpose; nothing failed. No reason given.");
  });

  it("goes on exactly where it was: the same stage, counters, verdict and open question", () => {
    for (const [stage, r] of WORKING) {
      const was = { ...r, ci: 1, reworks: 2, replans: 1, verdict: "FAIL" as const };
      const back = decideParked(stopRun(was, RINA, "", T + 1)!, RINA, "resume", "Carry on.", T + 2)!;
      expect(back).toMatchObject({ stage, at: T + 2, ci: 1, reworks: 2, replans: 1, totals: was.totals, verdict: "FAIL", parkCause: null, from: null, question: was.question, resume: was.resume });
      expect(back.log.at(-1)).toMatchObject({ person: "Rina", title: "Run resumed", text: 'The run goes on where it stopped. Reason: "Carry on.".' });
    }
  });

  it("a new plan, on the full path only, starts the limits again; closing it ends it without a merge", () => {
    const full = stopRun(building(), OWEN, "", T)!, light = stopRun({ ...building(), triage: { ...building().triage!, path: "light" } }, OWEN, "", T)!;
    expect([parkedWays(full), parkedWays(light), parkedWays(stopRun(sent(), OWEN, "", T)!)]).toEqual([["replan", "resume", "close"], ["resume", "close"], ["resume", "close"]]);
    expect(decideParked({ ...full, reworks: 2 }, OWEN, "replan", "", T)).toMatchObject({ stage: "planning", reworks: 0 });
    expect(decideParked(light, OWEN, "replan", "", T)).toBeNull();
    expect(decideParked(full, OWEN, "close", "Not needed.", T)).toMatchObject({ stage: "rejected", closed: true });
  });

  it("a request nobody works on is not stopped: it waits for a decision, is being released, is paused already or has ended", () => {
    const why = (r: RunState) => { expect(stopRun(r, OWEN, "", T)).toBeNull(); return stopProblem(r); };
    const at = (stage: Stage, more: Partial<RunState> = {}) => ({ ...building(), stage, ...more });
    for (const r of [atG1(), qaResult(ciResult(buildReady(building(), T, M), true, T, 500), "PASS", T, M), at("g3"), at("staging"), at("releasing"), at("live", { applying: { kind: "rollback", by: "Owen" } })]) {
      expect(why(r)).toBe("This request waits for a decision or is being released, so no AI is stopped here. Decide it on its card.");
    }
    expect(why(stopRun(building(), OWEN, "", T)!)).toBe("This request is paused already.");
    for (const stage of ["merged", "live", "rolledBack", "rejected", "killed"] as const) expect(why(at(stage))).toBe("This request has ended.");
    for (const [, r] of WORKING) expect(stopProblem(r)).toBeNull();
  });

  it("the person who sent it, whatever their two permissions, a Product Owner or an Admin stops it; nobody else", () => {
    const r = building(), seat = (p: string) => viewerCode(team, p, "stop", r, T);
    expect([seat("Rina"), seat("Owen"), seat("Ana")]).toEqual([RINA, OWEN, ANA]);
    expect(seat("Budi")).toEqual({ code: "needsRole", act: "stop", role: "Owner", escalated: false });
    expect(viewerFor(team, "Budi", "stop", r, T)).toBe("Budi cannot decide whether this request stops: it is decided by the requester, a Product Owner or an Admin.");
    expect(stopRun(r, { person: "Dimas", role: "Approver" }, "", T)).toBeNull();
  });

  it("whoever sent it lets their own stop go on; what a Product Owner or an Admin stopped is not theirs to start again", () => {
    const seat = (p: string, s: RunState) => { const v = viewerCode(team, p, "parked", s, T); return "code" in v ? v.code : blockReason(v, s, "parked") ?? v.role; };
    const mine = stopRun(building(), RINA, "", T)!, theirs = stopRun(building(), OWEN, "", T)!, admins = stopRun(building(), ANA, "", T)!;
    expect(["Rina", "Budi", "Owen", "Ana"].map((p) => seat(p, mine))).toEqual(["Owner", "needsRole", "Owner", "Admin"]);
    for (const s of [theirs, admins]) expect(["Rina", "Budi", "Owen", "Ana"].map((p) => seat(p, s))).toEqual(["needsRole", "needsRole", "Owner", "Admin"]);
    // Stopped again by someone else: the first stop no longer counts.
    expect(seat("Rina", stopRun(decideParked(mine, RINA, "resume", "", T)!, OWEN, "", T)!)).toBe("needsRole");
  });

  it("the AI recommends nothing: a person knows why they stopped it", () => {
    for (const risk of ["High", "Low"] as const) expect(recommend({ gate: "parked", run: stopRun({ ...building(), triage: { ...building().triage!, risk } }, OWEN, "", T)! })).toBeNull();
  });

  it("stopped before a step of git was done (its branch, the test lock), it is still someone's decision on Home", () => {
    const waiting: RunState = { ...sent(), applying: { kind: "start" } };
    const s = stopRun(waiting, RINA, "", T)!;
    expect(s.applying).toEqual({ kind: "start" });
    expect(["Rina", "Owen", "Budi"].map((p) => decider(team, p, s, "parked", T)?.person ?? null)).toEqual(["Rina", "Owen", null]);
    expect(decideParked(s, RINA, "resume", "", T)).toMatchObject({ stage: "intake", applying: { kind: "start" } });
  });

  it("moving a light request up while it works, then stopping it, keeps the full path", () => {
    const up = upgradeToFull({ ...building(), triage: { path: "light", risk: "Low", rule: "Small." } }, OWEN, "", T)!;
    expect(decideParked(stopRun(up, OWEN, "", T)!, OWEN, "resume", "", T)).toMatchObject({ stage: "planning", triage: { path: "full" } });
  });
});
