import { describe, expect, it } from "vitest";
import { makeEvent, parseEvent, toEvents } from "./events";
import { lineCode, statusLine } from "./status";
import {
  CONDITIONAL_AGENTS, POLICY, answerQuestion, buildReady, decideG2, directions, qaResult, upgradeToFull, askQuestion, ciResult, decideG1, decideParked, gateFailed, hasScreenTask, intakeDone, newRun, planReady,
  requirementsReady, rerouteToFull, reviewReady, rosterUpdate, securityResult, status, triaged, turnOf, waitingOn, type ConditionalAgent, type RunState,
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
    expect(statusLine(r)).toBe("The Solution Architect is reviewing the plan before it is approved.");
    r = reviewReady(r, 5, M);
    expect(r.stage).toBe("g1");
    expect(r.log.slice(-2).map((e) => e.actor)).toEqual(["Architect", "Orchestrator"]);
  });

  it("a run with no conditional agent on lists the six too, the three that are off as off (PRD 4.5.3)", () => {
    const r = start([]);
    expect(r.roles).toBeUndefined();
    expect(r.roster?.map((e) => [e.agent, e.assigned, e.reason])).toEqual([
      ["Planner", true, "fullPath"], ["Architect", false, "off"], ["Designer", false, "off"], ["Builder", true, "everyRun"], ["Security", false, "off"], ["QA", true, "everyRun"],
    ]);
    expect(r.log.filter((e) => e.roster).map((e) => e.title)).toEqual(["Agents for this run"]);
    expect(turnOf(r)).toBe("Planner");
    expect(planReady(r, 3, M).stage).toBe("g1");
  });

  it("a light request never calls the UI/UX Designer, also in a project that has it on (a new app's, 28 Dec 2026)", () => {
    const small = { title: "Fix typo in a label", text: "The label says Recieve." };
    const r = triaged(intakeDone(newRun({ id: 1, ...small, requester: "Rina", at: 0, roles: ["Designer"] }), 1), 2);
    expect([r.triage?.path, turnOf(r)]).toEqual(["light", "Builder"]);
    expect(r.roster!.find((e) => e.agent === "Designer")).toEqual({ agent: "Designer", assigned: false, reason: "lightPath" });
    expect(rosterUpdate(r, "Designer", true, 3)).toBe(r);
  });

  it("a list that says the same is not written again, though the database gives its keys back in another order", () => {
    const r = rosterUpdate(start(["Security"]), "Security", false, 3), events = r.log.filter((e) => e.roster).length;
    const back = { ...r, roster: r.roster!.map(({ agent, assigned, reason }) => ({ agent, reason, assigned })) };
    expect(rosterUpdate(back, "Security", false, 4).log.filter((e) => e.roster)).toHaveLength(events);
    expect(rosterUpdate(back, "Security", true, 4).log.filter((e) => e.roster)).toHaveLength(events + 1);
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

  it("a High-risk request has the Security Engineer from the start, whatever its files are called (PRD 5.2); any other waits for the change", () => {
    const security = (r: RunState) => { const e = r.roster!.find((x) => x.agent === "Security")!; return `${e.assigned} ${e.reason}`; };
    const at = (title: string, text: string, roles: readonly ConditionalAgent[] = ["Security"]) => triaged(intakeDone(newRun({ id: 1, title, text, requester: "Rina", at: 0, roles }), 1), 2);
    const checked = (r: RunState, touched: boolean) => ciResult(rosterUpdate({ ...r, stage: "ci" }, "Security", touched, 5), true, 6, 100);
    const high = at("Add QRIS", "Customers pay with a transfer.");
    expect([high.triage!.risk, security(high)]).toEqual(["High", "true highRisk"]);
    expect(high.log.at(-1)!.text).toContain("Security Engineer (the request is high risk)");
    // Its files say nothing (src/kasir.ts): it is still reviewed. A sensitive path among them is the closer reason.
    expect([security(checked(high, false)), turnOf(checked(high, false))]).toEqual(["true highRisk", "Security"]);
    expect([security(checked(high, true)), turnOf(checked(high, true))]).toEqual(["true highRiskPath", "Security"]);
    const medium = at(FEATURE.title, FEATURE.text);
    expect(security(medium)).toBe("false awaitsDiff");
    expect([security(checked(medium, false)), turnOf(checked(medium, false))]).toEqual(["false noHighRiskPath", "QA"]);
    // Moved up because its change touched a sensitive path: high risk from there on.
    const light = at("Fix typo in the greeting label", "The greeting label has a typo that users notice.");
    expect(security(light)).toBe("false awaitsDiff");
    expect(security(rerouteToFull({ ...light, stage: "building" }, "The diff touches the high-risk path auth (src/auth/a.ts).", 5))).toBe("true highRisk");
    // A role that is not enabled is never called.
    expect(security(at("Add QRIS", "Customers pay with a transfer.", ["Architect"]))).toBe("false off");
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

  it("PRD 0.62: the Security event carries its findings in words, redacted, and they survive the log", () => {
    const list = [{ level: "Low" as const, title: "Formula in a cell", file: "src/csv.ts", advice: "Prefix a quote; secret=JBSWY3DPEHPK3PXP" }];
    const sec = toEvents(securityResult(atSecurity(), { ...NONE, Low: 1 }, 6, M, undefined, list)).find((e) => e.security)!;
    expect(sec.findings?.[0]).toMatchObject({ level: "Low", title: "Formula in a cell", file: "src/csv.ts" });
    expect(sec.findings?.[0]?.advice).not.toContain("JBSWY3DPEHPK3PXP");
    expect(parseEvent(JSON.parse(JSON.stringify(sec)))?.findings).toEqual(sec.findings);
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
    expect(sec.findings).toBeUndefined();
    expect(parseEvent({ ...list, roster: [{ agent: "Intern", assigned: true, reason: "fullPath" }] })).toBeNull();
    const hand = makeEvent({ run: 1, seq: 9, at: 1, actor: "Orchestrator", kind: "step", title: "Handoff", text: "", policyVersion: "p", handoff: { from: "Planner", to: "Architect", artifacts: [{ path: "a.md", version: "f".repeat(64) }] } });
    expect(parseEvent(JSON.parse(JSON.stringify(hand)))).toEqual(hand);
    expect(parseEvent({ ...hand, handoff: { from: "Planner", to: "Nobody", artifacts: [] } })).toBeNull();
    expect(parseEvent({ ...hand, v: 2 })).toBeNull();
    expect(parseEvent({ ...list, v: 2 })).toBeNull();
    expect(parseEvent({ ...sec, security: { ...sec.security!, returned: true } })).toBeNull();
    const plain = evs.find((e) => e.actor === "Orchestrator" && !e.roster)!;
    expect(parseEvent({ ...plain, v: 2 })?.v).toBe(4);
  });
});

describe("directions: what people decided, for the agent that acts on it", () => {
  const LEAD = { person: "Eko", role: "Approver" as const };
  const reasons = (r: RunState, k: Parameters<typeof directions>[1]) => directions(r, k).map((d) => d.reason);
  /** A run at G2 with a PASS verdict, on the path its text gets. */
  const atG2 = (t = FEATURE) => {
    let r = triaged(intakeDone(newRun({ id: 1, ...t, requester: "Rina", at: 0, roles: [] }), 1), 2);
    if (r.stage === "planning") r = decideG1(planReady(r, 3, M), OWNER, "approve", "", 4)!;
    return qaResult(ciResult(buildReady(r, 5, M), true, 6, 100), "PASS", 7, M);
  };
  it("a real G1 change request reaches the System Analyst and the Solution Architect, past an answer, until G1 approves the new plan", () => {
    let r = decideG1(planReady(start(["Security"]), 3, M), OWNER, "change", "Only the footer, not the header.", 4)!;
    expect(directions(r, "plan")).toEqual([{ title: "G1: changes requested", reason: "Only the footer, not the header." }]);
    expect(reasons(r, "review")).toEqual(["Only the footer, not the header."]);
    expect(directions(r, "build")).toEqual([]);
    r = answerQuestion(askQuestion(r, "Planner", { text: "Which footer?", options: ["main", "legal"], blocking: true }, 5)!, OWNER, "main", 6)!;
    expect(reasons(r, "plan")).toEqual(["Only the footer, not the header."]);
    r = decideG1(planReady(r, 7, M), OWNER, "approve", "", 8)!;
    expect(directions(r, "plan")).toEqual([]);
  });
  it("a G2 rework request reaches the Builder; reasons keep quotes and survive the escalation note; none is an empty reason", () => {
    const r = decideG2(atG2(), LEAD, "rework", "Use the brand colour.", 9)!;
    expect(directions(r, "build")).toEqual([{ title: "G2: rework requested (1/2)", reason: "Use the brand colour." }]);
    const quoted = decideG1(planReady(start(["Security"]), 3, M), OWNER, "change", 'Label it "Bye". Keep the header.', 4)!;
    expect(reasons(quoted, "plan")).toEqual(['Label it "Bye". Keep the header.']);
    const viaAdmin = decideG1({ ...planReady(start(["Security"]), 3, M), escalated: true }, { person: "Sari", role: "Admin" }, "change", 'Say "Bye".', 4)!;
    expect(viaAdmin.log.at(-1)?.text).toMatch(/escalation/);
    expect(reasons(viaAdmin, "plan")).toEqual(['Say "Bye".']);
    expect(reasons(decideG1(planReady(start(["Security"]), 3, M), OWNER, "change", "", 4)!, "plan")).toEqual([""]);
  });
  it("a later decision never hides an earlier one: a rework request at the limit, then a manual replan", () => {
    const parked = decideG2(atG2(), LEAD, "rework", "Use the brand colour.", 9, { ...POLICY, rework: 0 })!;
    expect(parked.stage).toBe("parked");
    const r = decideParked(parked, { person: "Rina", role: waitingOn(parked)! }, "replan", "Split the page in two.", 10)!;
    expect(directions(r, "plan").map((d) => [d.title, d.reason])).toEqual([["G2: rework requested", "Use the brand colour."], ["Manual replan", "Split the page in two."]]);
    expect(reasons(r, "build")).toEqual(["Use the brand colour."]);
  });
  it("a stopped run sent on with a reason: whoever works next hears it; sent on without a word, nothing is added", () => {
    const parked = gateFailed(decideG1(planReady(start([]), 3, M), OWNER, "approve", "", 4)!, "Outside.", 5, M, "Builder");
    const by = { person: "Eko", role: waitingOn(parked)! };
    for (const k of ["plan", "review", "build"] as const) expect(directions(decideParked(parked, by, "resume", "The test key is back.", 6)!, k), k).toEqual([{ title: "Run resumed", reason: "The test key is back." }]);
    expect(directions(decideParked(parked, by, "resume", "", 6)!, "build")).toEqual([]);
  });
  it("a rework request on the light path, then a move to the full path: the Business Analyst, the System Analyst and the Solution Architect hear of it", () => {
    const light = atG2({ title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." });
    expect(light.triage?.path).toBe("light");
    const r = upgradeToFull(decideG2(light, LEAD, "rework", "The label is wrong on the phone too.", 9)!, OWNER, "Bigger than it looked.", 10)!;
    expect(reasons(r, "plan")).toEqual(["The label is wrong on the phone too.", "Bigger than it looked."]);
    expect(reasons(r, "requirements")).toEqual(["Bigger than it looked."]);
    expect(reasons(r, "review")).toEqual(["Bigger than it looked."]);    // The plan approved at G1 answers both: the Builder never gets the light-path rework request again.
    const approved = decideG1(planReady(r, 11, M), OWNER, "approve", "", 12)!;
    expect(directions(approved, "build")).toEqual([]);
    expect(directions(approved, "plan")).toEqual([]);
  });
});
