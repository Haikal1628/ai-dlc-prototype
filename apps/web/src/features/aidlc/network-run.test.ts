import { describe, expect, it } from "vitest";
import {
  askQuestion, answerQuestion, buildReady, ciResult, costOverCap, decideG1, decideG2, decideG3, decideParked, decideRollback, deployReadiness, designReady, effectApplied, gateTimeout,
  intakeDone, kill, newRun, planReady, productionChecked, qaResult, requirementsReady, reviewReady, rosterUpdate, securityResult, stagingChecked, stepInterrupted, systemStop, testsReady, triaged,
  type ConditionalAgent, type RunState, type Viewer,
} from "@starterkit/shared/aidlc/run";
import { makeEvent, toEvents, type RunEvent } from "@starterkit/shared/aidlc/events";
import { deskName, deskStateText, deskStatus, edgeId, edgesOf, handedOn, lineName, lineNote, networkOfRun, type Edge, type Network } from "./network";
import { linePath, pathOf, placesOf, SIZE } from "./network-shape";
import { roleRail } from "./role-rail";
import { officeOf } from "./office-model";
import { placed, stood } from "./run-place";
import { flowRows, kpis } from "./detail-model";
import { steps } from "@starterkit/shared/aidlc/run";
import { getT } from "./i18n";

/**
 * The network through the run's real life: every state below is made by run.ts's own transitions, never by hand, so a state
 * the engine cannot reach is not tested and one it can reach is drawn as it is (PRD §12.10.1 and §12.10.2).
 */
const t = getT("en");
const PO: Viewer = { person: "rina", role: "Owner" }, ADMIN: Viewer = { person: "dimas", role: "Approver" }, BOSS: Viewer = { person: "sari", role: "Admin" };
const M = { cost: 0.01, ms: 1000 };
const ALL: ConditionalAgent[] = ["Architect", "Designer", "Security"], OLD: ConditionalAgent[] = ["BusinessAnalyst", ...ALL, "TestAutomation"];
const full = (roles: readonly ConditionalAgent[] = ALL) => triaged(intakeDone(newRun({ id: 7, title: "Add a date filter", text: "New filter", requester: "rina", at: 0, roles }), 1), 2);
const light = () => triaged(intakeDone(newRun({ id: 8, title: "Fix a typo", text: "Wrong label", requester: "rina", at: 0, roles: ALL }), 1), 2);
const atG1 = (r = full()) => reviewReady(planReady(rosterUpdate(r, "Designer", true, 3), 3, M), 4, M);
const locked = (r: RunState) => effectApplied(r, { kind: "lock", sha: "a".repeat(40) }, 6);
const building = (r = atG1()) => designReady(locked(decideG1(r, PO, "approve", "", 5)!), 7, M);
const atCi = (r = building()) => buildReady(r, 8, M);
const green = (r = atCi()) => ciResult(rosterUpdate(r, "Security", true, 9), true, 9, 100);
const SEV = { Low: 0, Medium: 0, High: 0, Critical: 0 };
const atQa = (r = green()) => securityResult(r, SEV, 10, M);
const verified = (r = atQa()) => qaResult(r, "PASS", 11, M);
const qaFail = (r = atQa()) => qaResult(r, "FAIL", 11, M);
const merged = (deploy = true) => effectApplied(decideG2(verified(), ADMIN, "approve", "", 12)!, { kind: "merge", sha: "b".repeat(40) }, 13, { deploy });
const READY = { config: true, secrets: [{ name: "KEY", set: true }] } as unknown as Parameters<typeof deployReadiness>[1];
const health = (target: "staging" | "production", ok = true) => ({ target, url: "http://127.0.0.1:4100/health", ok, status: ok ? 200 : 500, ms: 12, checks: 1 }) as Parameters<typeof stagingChecked>[1];
const atG3 = () => stagingChecked(deployReadiness(merged(), READY, 14), health("staging"), 15);
const releasing = () => decideG3(atG3(), PO, "release", "", 16)!;
const live = () => productionChecked(releasing(), health("production"), 17);

const desk = (n: Network, id: string) => n.columns.flat().find((d) => d.id === id)!;
const words = (n: Network, id: string) => deskStatus(t, desk(n, id));
const lines = (n: Network) => Object.fromEntries(edgesOf(n).map((e) => [edgeId(e), e.back ? "back" : e.state]));
const line = (n: Network, id: string): Edge => edgesOf(n).find((e) => edgeId(e) === id)!;
const states = (n: Network) => Object.fromEntries(n.columns.flat().map((d) => [d.id, d.state]));
const moving = (n: Network) => edgesOf(n).filter((e) => e.state === "active").map(edgeId);
const AGENT_DESKS = ["planner", "architect", "designer", "builder", "security", "qa"];
/** The run's log as the engine writes it, with one handoff after the entry it follows (engine.ts `handoff`). */
const handoffs = (r: RunState, list: readonly [afterTitle: RegExp, from: string, to: string, file: string][]): RunEvent[] => {
  const out: RunEvent[] = [];
  const left = [...list];
  for (const e of toEvents(r)) {
    out.push(e);
    while (left.length && left[0]![0].test(e.title)) {
      const [, from, to, path] = left.shift()!;
      out.push(makeEvent({ run: r.id, seq: 0, at: e.at, actor: "Orchestrator", kind: "step", title: "Work handed over", text: "", policyVersion: "p", handoff: { from, to, artifacts: [{ path, version: "c".repeat(64) }] } as RunEvent["handoff"] }));
    }
  }
  expect(left).toEqual([]);
  return out.map((e, i) => ({ ...e, seq: i + 1 }));
};

describe("1. a question, and G1: the person asked is the one waited on", () => {
  const Q = { text: "Which date?", options: ["Sent", "Paid"], blocking: true };
  it("the Product Owner's turn; the agent that asked waits for the answer, on the network, the rail and in the office", () => {
    for (const [run, asker, agent] of [[askQuestion(full(), "Planner", Q, 3), "planner", "Planner"], [askQuestion(building(), "Builder", Q, 8), "builder", "Builder"]] as const) {
      const n = networkOfRun(run, { mine: true });
      expect(run.stage).toBe("needsInput");
      expect(desk(n, "owner")).toMatchObject({ state: "waiting", mine: true });
      expect(words(n, asker)).toBe("Waiting for an answer");
      expect(moving(n)).toEqual([]);
      expect(n.still).toBeUndefined();
      expect(roleRail(run, null).find((x) => x.agent === agent)!.state).toBe("asking");
      expect(officeOf(steps(placed(run)), n).chair).toBe("owner");
    }
    const answered = answerQuestion(askQuestion(building(), "Builder", Q, 8), PO, "Sent", 9)!;
    expect(states(networkOfRun(answered))).toMatchObject({ owner: "done", builder: "working" });
  });
  it("nobody answered: the run stands at the agent that asked, not at the request", () => {
    const parked = gateTimeout(gateTimeout(askQuestion(building(), "Builder", Q, 8), 9), 10);
    const n = networkOfRun(parked);
    expect(states(n)).toMatchObject({ owner: "waiting", planner: "done", designer: "done", builder: "stopped", qa: "todo" });
  });
  it("G1: the Product Owner's turn, the planning roles done", () => {
    expect(states(networkOfRun(atG1()))).toMatchObject({ owner: "waiting", planner: "done", architect: "done", builder: "todo" });
    expect(lines(networkOfRun(atG1()))["owner>planner"]).toBe("done");
  });
});

describe("2. after the merge every desk that worked stays done", () => {
  it("test server, G3, releasing, live and rolled back; at G3 the person who decides is waited on", () => {
    const back = effectApplied(decideRollback(live(), PO, "Wrong total", 18)!, { kind: "rollback", sha: "d".repeat(40) }, 19);
    for (const [stage, run] of [["staging", merged()], ["g3", atG3()], ["releasing", releasing()], ["live", live()], ["rolledBack", back], ["merged", merged(false)]] as const) {
      expect(run.stage).toBe(stage);
      const n = networkOfRun(run), s = states(n);
      for (const id of [...AGENT_DESKS, "ci", "approver"]) expect([stage, id, s[id]]).toEqual([stage, id, "done"]);
      expect(s.owner).toBe(stage === "g3" ? "waiting" : "done");
      expect(Object.values(lines(n)).every((x) => x === "done")).toBe(true);
    }
  });
  it("a final approval being applied is no one's turn", () => {
    expect(states(networkOfRun(decideG2(verified(), ADMIN, "approve", "", 12)!)).approver).toBe("done");
    expect(states(networkOfRun(verified())).approver).toBe("waiting");
  });
});

describe("3. an earlier round only when the log proves one", () => {
  const note = (run: RunState, id: string, log: RunEvent[]) => { const e = line(networkOfRun(run), id), h = handedOn(e, log); return h && lineNote(e, h); };
  it("first round: the request was sent; a plan went to the Solution Architect first", () => {
    expect(note(full(), "owner>architect", toEvents(full()))).toBe("sent");
    const reviewing = planReady(rosterUpdate(full(), "Designer", true, 3), 3, M);
    expect(note(reviewing, "planner>designer", handoffs(reviewing, [[/^Goal Baseline/, "Planner", "Architect", "plan.md"]]))).toBe("elsewhere");
    expect(note(reviewing, "owner>architect", handoffs(reviewing, [[/^Goal Baseline/, "Planner", "Architect", "plan.md"]]))).toBeNull();
    const security = green();
    expect(note(security, "ci>qa", handoffs(security, [[/^CI green/, "Builder", "Security", "src/a.ts"]]))).toBeNull();
  });
  it("a fix going through the checks again: QA got the earlier round's files, and the line says so", () => {
    const again = atCi(qaFail()), log = handoffs(again, [[/no blocking finding/, "Security", "QA", "security-review.md"]]);
    expect(note(again, "ci>qa", log)).toBe("earlier");
    expect(lineName(t, line(networkOfRun(again), "ci>qa"))).toBe("Automatic checks to QA Engineer, handed over in an earlier round");
    expect(words(networkOfRun(again), "qa")).toBe("Ran in an earlier round");
  });
  it("a second green CI does not pass the round before's files as this one's", () => {
    const second = green(atCi(qaFail())), log = handoffs(second, [[/^CI green/, "Builder", "Security", "old.ts"]]);
    expect(handedOn(line(networkOfRun(second), "ci>security"), log)).toBeNull();
  });
});

describe("4. an old run with a retired role", () => {
  it("the Business Analyst's work shows on the System Analyst's desk under the old name; nobody else claims it", () => {
    const ba = full(OLD), n = networkOfRun(ba);
    expect(ba.turn).toBe("BusinessAnalyst");
    expect(desk(n, "planner")).toMatchObject({ state: "working", as: "BusinessAnalyst" });
    expect(words(n, "planner")).toBe("Business Analyst: working");
    expect(n.columns.flat().filter((d) => d.state === "working").map((d) => d.id)).toEqual(["planner"]);
    expect(desk(networkOfRun(requirementsReady(ba, 3, M)), "planner").as).toBeUndefined();
  });
  it("the QA Automation Engineer's on the Software Engineer's, at work and parked there", () => {
    const g1 = atG1(requirementsReady(full(OLD), 3, M)), ta = building(g1);
    expect(ta.turn).toBe("TestAutomation");
    const n = networkOfRun(ta, { tasks: { done: 1, total: 4 } });
    expect(words(n, "builder")).toBe("QA Automation Engineer: working");
    expect(desk(n, "builder").task).toBeUndefined();
    const parked = networkOfRun(systemStop(ta, "killSwitch", "On.", 9));
    expect(desk(parked, "builder")).toMatchObject({ state: "stopped", as: "TestAutomation" });
    expect(desk(networkOfRun(testsReady(ta, 9, M)), "builder")).toMatchObject({ state: "working" });
    expect(desk(networkOfRun(testsReady(ta, 9, M)), "builder").as).toBeUndefined();
  });
  it("11. the rail: six roles, the retired ones only where they were assigned", () => {
    expect(roleRail(full(), null).map((x) => x.agent)).toEqual(["Planner", "Architect", "Designer", "Builder", "Security", "QA"]);
    expect(roleRail(full(OLD), null).map((x) => x.agent)).toEqual(["BusinessAnalyst", "Planner", "Architect", "Designer", "TestAutomation", "Builder", "Security", "QA"]);
  });
});

describe("5, 6 and 12. sent back", () => {
  it("5. by QA or Security: the gate passed, with the PRD's words under it", () => {
    const sec = securityResult(green(), { ...SEV, High: 1 }, 10, M);
    for (const [run, id] of [[qaFail(), "qa"], [sec, "security"]] as const) {
      const n = networkOfRun(run);
      expect(desk(n, "ci").state).toBe("done");
      expect(words(n, "ci")).toBe("Sent back to fix · 1 of 2");
      expect(words(n, id)).toBe("Sent back to fix · 1 of 2");
      expect(lines(n)).toMatchObject({ "builder>ci": "back", [`ci>${id}`]: "back" });
      expect(n.columns.flat().map((d) => deskName(t, d)).join()).not.toContain("Automatic checks, not started");
    }
    expect(officeOf(steps(sec), networkOfRun(sec)).ci).not.toBe("fail");
  });
  it("6. resumed from a limit: still sent back, without a count of 0", () => {
    const ci = decideParked(ciResult(atCi(ciResult(atCi(), false, 9, 1)), false, 10, 1), ADMIN, "resume", "", 11)!;
    let r = qaFail(); r = qaFail(atQa(green(atCi(r)))); r = qaFail(atQa(green(atCi(r)))); // two reworks, then a replan
    r = qaFail(atQa(green(atCi(planReady(r, 12, M)))));
    expect(r).toMatchObject({ stage: "parked", parkCause: "qaLimit" });
    const qa = decideParked(r, ADMIN, "resume", "", 13)!;
    for (const [run, id] of [[ci, "ci"], [qa, "qa"]] as const) {
      const n = networkOfRun(run);
      expect(run.stage).toBe("building");
      expect(words(n, id)).toBe("Sent back to fix");
      expect(n.columns.flat().map((d) => deskName(t, d) + deskStatus(t, d)).join()).not.toMatch(/ent back[^,]* · 0|check round 0/);
    }
  });
  it("a person asked for the fix at the final approval: no check is blamed, and nothing is on its way", () => {
    const n = networkOfRun(decideG2(verified(), ADMIN, "rework", "Wider column", 12)!);
    expect(moving(n)).toEqual([]);
    expect(deskStateText(t, desk(n, "approver"))).toBe("decided in an earlier round");
    expect(words(n, "ci")).toBe("Ran in an earlier round");
  });
  it("12. a second FAIL before the Software Engineer starts: this round's review, not the last round's file", () => {
    const second = qaFail(atQa(green(atCi(qaFail()))));
    const log = handoffs(second, [[/^Rework 1/, "QA", "Builder", "qa-verdict.json"]]);
    const e = line(networkOfRun(second), "builder>ci");
    expect(handedOn(e, log)).toMatchObject({ what: "findings", from: "QA", files: [] });
    const started = handoffs(second, [[/^Rework 1/, "QA", "Builder", "old.json"], [/^Rework 2/, "QA", "Builder", "new.json"]]);
    expect(handedOn(e, started)?.files.map((f) => f.path)).toEqual(["new.json"]);
  });
});

describe("7. a parked run moves nothing", () => {
  it("at any stage, also with someone to decide", () => {
    const stop = (r: RunState) => systemStop(r, "killSwitch", "On.", 20);
    for (const r of [stop(full()), stop(atG1()), stop(building()), stop(atCi()), stop(green()), gateTimeout(gateTimeout(verified(), 20), 21), stop(verified()), qaResult(atQa(), "BLOCKED", 11, M, undefined, "scope"), stagingChecked(deployReadiness(merged(), READY, 14), health("staging", false), 15)]) {
      expect(r.stage).toBe("parked");
      const n = networkOfRun(r, { mine: true });
      expect([r.from, moving(n), n.still]).toEqual([r.from, [], true]);
      expect(n.columns.flat().filter((d) => d.state === "waiting")).toHaveLength(1);
    }
  });
  it("G2 timed out: the evidence did reach the Admin; stopped earlier, nothing did", () => {
    expect(lines(networkOfRun(gateTimeout(gateTimeout(verified(), 20), 21)))["qa>approver"]).toBe("done");
    expect(lines(networkOfRun(systemStop(green(), "liveOff", "Off.", 20)))["security>approver"]).toBe("todo");
  });
});

describe("8. planning and replanning", () => {
  it("the Product Owner is done with the request, and the line to the working System Analyst is active", () => {
    const replanning = qaFail(atQa(green(atCi(qaFail(atQa(green(atCi(qaFail()))))))));
    expect(replanning).toMatchObject({ stage: "planning", replanning: true });
    for (const r of [full(), replanning, decideG1(atG1(), PO, "change", "Shorter", 5)!]) {
      const n = networkOfRun(r);
      expect(states(n)).toMatchObject({ owner: "done", planner: "working" });
      expect(moving(n)).toEqual(["owner>planner"]);
    }
    expect(words(networkOfRun(replanning), "builder")).toMatch(/^Ran in an earlier round/);
  });
  it("a new plan goes straight to the Software Engineer: that is what the line into it shows", () => {
    const r = planReady(qaFail(atQa(green(atCi(qaFail(atQa(green(atCi(qaFail())))))))), 12, M);
    const log = handoffs(r, [[/^Screen design ready/, "Designer", "Builder", "design.md"], [/^Replan ready/, "Planner", "Builder", "tasks.md"]]);
    // Neither the Solution Architect nor the UI/UX Designer handed anything over in this round: their lines say so.
    const n = networkOfRun(r);
    expect(moving(n)).toEqual([]);
    for (const id of ["planner>designer", "architect>designer", "designer>builder"]) expect(lineName(t, line(n, id))).toMatch(/, handed over in an earlier round$/);
    const plan = line(n, "planner>designer"), made = line(n, "designer>builder");
    expect(handedOn(plan, log)).toMatchObject({ from: "Planner", to: "Builder", files: [{ path: "tasks.md" }] });
    expect(lineNote(plan, handedOn(plan, log)!)).toBe("elsewhere");
    expect(handedOn(made, log)).toMatchObject({ from: "Designer", files: [{ path: "design.md" }] });
    expect(lineNote(made, handedOn(made, log)!)).toBe("earlier");
  });
  it("without a UI/UX Designer the new plan's own line moves, the Solution Architect's does not", () => {
    const start = () => locked(decideG1(reviewReady(planReady(rosterUpdate(full(), "Designer", false, 3), 3, M), 4, M), PO, "approve", "", 5)!);
    expect(moving(networkOfRun(start()))).toEqual(["planner>builder", "architect>builder"]);
    let spent = start();
    for (let i = 0; i < 3; i++) spent = qaFail(atQa(green(atCi(spent))));
    const n = networkOfRun(planReady(spent, 12, M));
    expect(moving(n)).toEqual(["planner>builder"]);
    expect(lineName(t, line(n, "architect>builder"))).toBe("Solution Architect to Software Engineer, handed over in an earlier round");
    // A plan asked again from the start goes through the Solution Architect again.
    expect(moving(networkOfRun(decideG1(atG1(), PO, "change", "Shorter", 5)!))).toEqual(["owner>planner"]);
  });
});

describe("9. the light path", () => {
  it("the request goes straight to the Software Engineer; a skipped agent gets and gives nothing", () => {
    const n = networkOfRun(light());
    expect(states(n)).toMatchObject({ planner: "skipped", architect: "unassigned", designer: "unassigned", builder: "working" });
    expect(lines(n)).toEqual({ "owner>builder": "active", "builder>ci": "todo", "ci>qa": "todo", "qa>approver": "todo" });
    expect(handedOn(line(n, "owner>builder"), toEvents(light()))?.what).toBe("request");
    expect(lineName(t, line(n, "owner>builder"))).toBe("Product Owner to Software Engineer, on its way");
  });
  it("its line rises over the empty circle it would otherwise cross; a line that meets none is drawn as before", () => {
    const n = networkOfRun(light()), p = placesOf(n, SIZE), step = SIZE.w / 7, over = pathOf(n, p, { from: "owner", to: "builder" }, step);
    // Above the System Analyst's circle, so neither its words nor the empty circles are on its way.
    const planner = p.get("planner")!, designer = p.get("designer")!, top = planner.y - planner.r - 8;
    expect(over).toContain(` ${top} L ${designer.x} ${top} C `);
    expect(pathOf(n, p, { from: "builder", to: "ci" }, step)).toBe(linePath(p.get("builder")!, p.get("ci")!, step));
  });
});

describe("the stepper, the numbers above it and the network stand at the same step", () => {
  const Q = { text: "Which date?", options: ["Sent", "Paid"], blocking: true };
  const stop = (r: RunState) => systemStop(r, "killSwitch", "On.", 20), end = (r: RunState) => kill(r, BOSS, "", 21)!;
  const recorded = (r: RunState): RunState => ({ ...newRun({ id: 9, title: "x", text: "", requester: "rina", at: 0 }), log: r.log });
  const at = (run: RunState, rec = false) => {
    const rows = flowRows(run, toEvents(run), () => undefined, 99, rec), k = kpis(run, toEvents(run), 99, rec);
    expect(rows.filter((r) => r.state === "done")).toHaveLength(k.done!);
    return [rows.find((r) => r.state === "stopped" || r.state === "current")?.key, k.done, k.ended];
  };
  it("parked on a question, killed during one, killed while parked, and a recorded run stored at intake", () => {
    expect(at(gateTimeout(gateTimeout(askQuestion(building(), "Builder", Q, 8), 9), 10))).toEqual(["build", 4, false]);
    expect(at(end(askQuestion(building(), "Builder", Q, 8)))).toEqual(["build", 4, true]);
    expect(at(end(stop(atQa())))).toEqual(["qa", 6, true]);
    expect(at(recorded(atQa()), true)).toEqual(["qa", 6, true]);
    expect(at(recorded(light()), true)).toEqual(["build", 2, true]);
  });
  it("a recorded run took as long as its log says, and does not go on counting", () => {
    expect(kpis(recorded(atQa()), toEvents(atQa()), 9_999, true).ms).toBe(10);
  });
});

describe("resumed by a person, then stopped again: where the log proves it went on", () => {
  const stop = (r: RunState) => systemStop(r, "killSwitch", "On.", 40), end = (r: RunState) => kill(r, BOSS, "", 41)!;
  // Before the engine kept it (e11e44e5), a run killed while parked stood at "parked": only its log says where it stopped.
  const old = (r: RunState): RunState => ({ ...end(r), from: "parked" });
  const resume = (r: RunState) => decideParked(r, r.parkCause === "killSwitch" ? BOSS : ADMIN, "resume", "", 30)!;
  const G1 = (r: RunState) => gateTimeout(gateTimeout(r, 20), 21);
  it("every way back: the network of the run killed while parked again is the one of the run before it", () => {
    let limit = qaFail(); for (let i = 0; i < 2; i++) limit = qaFail(atQa(green(atCi(limit))));
    limit = qaFail(atQa(green(atCi(planReady(limit, 12, M)))));
    const ci = ciResult(atCi(ciResult(atCi(), false, 9, 1)), false, 10, 1);
    const cases: [RunState, string][] = [[limit, "building"], [ci, "building"], [qaResult(atQa(), "BLOCKED", 11, M, undefined, "technical"), "building"],
      [qaResult(atQa(), "INCONCLUSIVE", 11, M), "qa"], [G1(verified()), "verified"], [stop(building()), "building"], [stop(full()), "planning"], [stop(atQa()), "qa"]];
    for (const [parked, stage] of cases) {
      expect([parked.stage, parked.parkCause]).toEqual(["parked", parked.parkCause]);
      const on = resume(parked);
      expect([parked.parkCause, on.stage]).toEqual([parked.parkCause, stage]);
      for (const killed of [end, old]) expect([parked.parkCause, stood(killed(stop(on))).from]).toEqual([parked.parkCause, stage]);
      expect([parked.parkCause, states(networkOfRun(end(on)))]).toEqual([parked.parkCause, states(networkOfRun(old(stop(on))))]);
    }
    const g1 = decideParked(G1(atG1()), PO, "resume", "", 30)!;
    for (const killed of [end, old]) expect(stood(killed(stop(g1))).from).toBe("g1");
  });
  it("an old run whose park is not in the log keeps the last step the log does prove; a new one stands where the engine says", () => {
    const on = resume(ciResult(atCi(ciResult(atCi(), false, 9, 1)), false, 10, 1));
    const bare = { ...on, log: on.log.map(({ card: _card, ...e }) => e) };
    expect(stood(old(stop(bare))).from).toBe("ci");
    expect(stood(end(stop(bare))).from).toBe("building");
  });
});

describe("the office says what the network says", () => {
  const office = (r: RunState) => officeOf(steps(placed(r)), networkOfRun(r));
  it("2. an ended run waits on no one: killed, rejected, closed, rolled back, a recorded one that never finished", () => {
    const back = effectApplied(decideRollback(live(), PO, "Wrong total", 18)!, { kind: "rollback", sha: "d".repeat(40) }, 19);
    const closed = decideParked(systemStop(building(), "killSwitch", "On.", 20), BOSS, "close", "", 21)!;
    for (const r of [kill(building(), BOSS, "", 20)!, kill(atG1(), BOSS, "", 20)!, decideG1(atG1(), PO, "reject", "No", 5)!, decideG2(verified(), ADMIN, "reject", "No", 12)!, closed, back]) {
      const s = office(r);
      expect([r.stage, s.stage, s.chair, s.table, s.release]).toEqual([r.stage, "ended", null, "dim", "off"]);
      expect(Object.values(s.who).filter((w) => w.doing !== "idle" || w.place === "table")).toEqual([]);
    }
    const rec = stood(verified(), true);
    expect(officeOf(steps(rec), networkOfRun(verified(), { recorded: true }))).toMatchObject({ stage: "ended", chair: null });
    expect(office(systemStop(building(), "killSwitch", "On.", 20)).chair).toBe("approver");
  });
  it("6. the rack's lamp is the gate's: passed while a later check's finding is fixed, failed only when the checks failed", () => {
    const sec = securityResult(green(), { ...SEV, High: 1 }, 10, M);
    expect([office(qaFail()).ci, office(sec).ci, office(ciResult(atCi(), false, 9, 1)).ci, office(atCi()).ci, office(building()).ci, office(atQa()).ci]).toEqual(["pass", "pass", "fail", "run", "off", "pass"]);
  });
  it("8. releasing is not live yet; live is", () => {
    expect(office(releasing())).toMatchObject({ stage: "merge", release: "off" });
    expect(office(live())).toMatchObject({ stage: "done", release: "live" });
  });
});

describe("ended and recorded runs", () => {
  it("killed while the Security Engineer reviewed: it stopped there, and QA claims nothing", () => {
    expect(states(networkOfRun(kill(green(), BOSS, "", 20)!))).toMatchObject({ builder: "done", ci: "done", security: "stopped", qa: "todo" });
    expect(states(networkOfRun(kill(planReady(full(), 3, M), BOSS, "", 20)!))).toMatchObject({ planner: "done", architect: "stopped" });
  });
  it("killed while parked: at the stage it was parked at", () => {
    const parked = systemStop(atQa(), "liveOff", "Off.", 20), n = networkOfRun(kill(parked, BOSS, "", 21)!);
    expect(states(n)).toMatchObject({ builder: "done", ci: "done", security: "done", qa: "stopped" });
    expect(n).toMatchObject({ still: true, ended: true });
  });
  it("an ended run never says a line is still to come", () => {
    expect(lineName(t, line(networkOfRun(kill(building(), BOSS, "", 20)!), "ci>qa"))).toBe("Automatic checks to QA Engineer, not handed over");
  });
  it("a recorded run: the path and the agents its log names, still, and no one's turn", () => {
    const recorded = (r: RunState, stage = r.stage): RunState => ({ ...newRun({ id: 9, title: "x", text: "", requester: "rina", at: 0 }), stage, log: r.log });
    expect(states(networkOfRun(recorded(merged(false)), { recorded: true }))).toMatchObject({ architect: "done", designer: "done", security: "done" });
    const typo = networkOfRun(recorded(light(), "intake"), { recorded: true });
    expect(states(typo)).toMatchObject({ planner: "skipped", builder: "stopped" });
    // The word above the flow and the Files tab read the path here (run-screen.tsx).
    expect(placed(recorded(light(), "intake")).triage?.path).toBe("light");
    const g2 = networkOfRun(recorded(verified()), { recorded: true });
    expect([g2.columns.flat().some((d) => d.state === "waiting"), moving(g2), g2.ended]).toEqual([false, [], true]);
  });
  it("entries that move nothing change nothing", () => {
    const r = building();
    expect(states(networkOfRun(stepInterrupted(costOverCap(r, 0, 8), 9, "Builder", 1)))).toEqual(states(networkOfRun(r)));
  });
});
