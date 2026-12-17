import { describe, expect, it } from "vitest";
import { makeEvent, parseEvent, toEvents } from "./events";
import { lineCode, statusLine } from "./status";
import {
  CONDITIONAL_AGENTS, answerQuestion, askQuestion, ciResult, decideG1, decideParked, gateFailed, hasScreenTask, intakeDone, newRun, planReady,
  requirementsReady, reviewReady, securityResult, status, triaged, turnOf, waitingOn, type ConditionalAgent, type RunState,
} from "./run";

/** The eight agents of PRD 0.36 section 4.5, as pure transitions. */
const M = { cost: 0.05, ms: 1000 };
const OWNER = { person: "Rina", role: "Owner" as const };
const FEATURE = { title: "Add a farewell message", text: "Users get a farewell message with their name when they leave." };
const NONE = { Low: 0, Medium: 0, High: 0, Critical: 0 };
const start = (roles: readonly ConditionalAgent[] = CONDITIONAL_AGENTS): RunState =>
  triaged(intakeDone(newRun({ id: 1, ...FEATURE, requester: "Rina", at: 0, roles }), 1), 2);
/** A run past CI with the Security Engineer on it. */
function atSecurity(): RunState {
  let r = start(["Security"]);
  r = { ...r, roster: r.roster!.map((e) => (e.agent === "Security" ? { ...e, assigned: true, reason: "highRiskPath" as const } : e)) };
  r = decideG1(planReady(r, 3, M), OWNER, "approve", "", 4)!;
  return ciResult({ ...r, applying: null, stage: "ci" }, true, 5, 100);
}

describe("the eight agents (PRD 4.5)", () => {
  it("the full path starts with the Business Analyst, then the System Analyst and the Solution Architect before G1", () => {
    let r = start();
    expect(turnOf(r)).toBe("BusinessAnalyst");
    expect(status(r).label).toBe("Business Analyst is writing the business requirements");
    r = requirementsReady(r, 3, M);
    expect(turnOf(r)).toBe("Planner");
    r = planReady(r, 4, M, ["A default"]);
    expect([r.stage, turnOf(r)]).toEqual(["planning", "Architect"]);
    expect(lineCode(r)).toEqual({ stage: "planning", turn: "Architect" });
    expect(statusLine(r)).toBe("The Solution Architect is reviewing the plan before G1.");
    r = reviewReady(r, 5, M);
    expect(r.stage).toBe("g1");
    expect(r.log.slice(-2).map((e) => e.actor)).toEqual(["Architect", "Orchestrator"]);
  });

  it("a run without conditional roles reads as before: no list, the core agent of each stage", () => {
    const r = start([]);
    expect(r.roles).toBeUndefined();
    expect(r.roster).toBeUndefined();
    expect(turnOf(r)).toBe("Planner");
    expect(planReady(r, 3, M).stage).toBe("g1");
  });

  it("a question keeps the agent whose turn it was; a replan from a park goes to the System Analyst", () => {
    let r = start();
    r = askQuestion(r, "BusinessAnalyst", { text: "Who is it for?", options: ["Users", "Admins"], blocking: true }, 3, M);
    expect(r.stage).toBe("needsInput");
    r = answerQuestion(r, OWNER, "Users", 4)!;
    expect([r.stage, turnOf(r)]).toEqual(["planning", "BusinessAnalyst"]);
    r = planReady(requirementsReady(r, 5, M), 6, M);
    const parked = gateFailed(r, "A path outside its own.", 7, M, "Architect");
    expect(parked.stage).toBe("parked");
    expect(turnOf(decideParked(parked, { person: "Eko", role: waitingOn(parked)! }, "replan", "Plan again", 8)!)).toBe("Planner");
    // Resumed, it goes back to planning and to the same agent: never to the code before G1.
    const resumed = decideParked(parked, { person: "Eko", role: waitingOn(parked)! }, "resume", "Try again", 8)!;
    expect([resumed.stage, turnOf(resumed)]).toEqual(["planning", "Architect"]);
  });

  it("Security Medium sends the work back and counts as a rework; when the reworks and the replan are used up, the run parks", () => {
    const r = atSecurity();
    expect(turnOf(r)).toBe("Security");
    const clean = securityResult(r, { ...NONE, Low: 2 }, 6, M);
    expect([clean.stage, turnOf(clean)]).toEqual(["qa", "QA"]);
    expect(clean.log.at(-1)?.security).toEqual({ counts: { ...NONE, Low: 2 }, returned: false });
    const back = securityResult(r, { ...NONE, Medium: 1 }, 6, M);
    expect([back.stage, turnOf(back), back.reworks]).toEqual(["building", "Builder", 1]);
    const used = securityResult({ ...r, reworks: 2, replans: 1 }, { ...NONE, High: 1 }, 6, M);
    expect([used.stage, used.parkCause]).toEqual(["parked", "qaLimit"]);
    expect(used.log.at(-1)?.text).toMatch(/Security Engineer's findings were still open/);
  });

  it("the UI/UX Designer's trigger reads task lines only", () => {
    expect(hasScreenTask("# Tasks\n\n- [ ] T1 show the farewell on the page\n")).toBe(true);
    expect(hasScreenTask("# Tasks\n\n- [ ] T1 farewell(name)\n")).toBe(false);
    expect(hasScreenTask("The page stays as it is.\n- [ ] T1 farewell(name)\n")).toBe(false);
  });

  it("event schema v3: the list and the Security counts go through the log; a bad list or handoff is refused", () => {
    const evs = toEvents(securityResult(atSecurity(), { ...NONE, Low: 1 }, 6, M));
    const list = evs.find((e) => e.roster)!;
    expect(parseEvent(JSON.parse(JSON.stringify(list)))).toEqual(list);
    const sec = evs.find((e) => e.security)!;
    expect(parseEvent(JSON.parse(JSON.stringify(sec)))?.security?.counts.Low).toBe(1);
    expect(parseEvent({ ...list, roster: [{ agent: "Intern", assigned: true, reason: "fullPath" }] })).toBeNull();
    const hand = makeEvent({ run: 1, seq: 9, at: 1, actor: "Orchestrator", kind: "step", title: "Handoff", text: "", policyVersion: "p", handoff: { from: "Planner", to: "Architect", artifacts: [{ path: "a.md", version: "f".repeat(64) }] } });
    expect(parseEvent(JSON.parse(JSON.stringify(hand)))).toEqual(hand);
    expect(parseEvent({ ...hand, handoff: { from: "Planner", to: "Nobody", artifacts: [] } })).toBeNull();
    expect(parseEvent({ ...hand, v: 2 })).toBeNull();
    expect(parseEvent({ ...list, v: 2 })).toBeNull();
    expect(parseEvent({ ...sec, security: { ...sec.security!, returned: true } })).toBeNull();
    const plain = evs.find((e) => e.actor === "Orchestrator" && !e.roster)!;
    expect(parseEvent({ ...plain, v: 2 })?.v).toBe(3);
  });
});
