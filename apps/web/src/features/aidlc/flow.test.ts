import { describe, expect, it } from "vitest";
import {
  DUR, POLICY, blockReason, decideG1, decideG2, decideParked, answerQuestion, emptyWorld, find, limits, parseWorld, runCost, setScenario,
  setViewer, status, steps, submitRequest, tick, triage, waitingOn, type Draft, type Outcome, type Person, type Role, type Run, type Scenario,
  type Stage, type World,
} from "./flow";

const T0 = 1_800_000_000_000;
const ok = (o: Outcome | null): World => {
  expect(o).not.toBeNull();
  return o!.world;
};
const LIGHT: Draft = { title: "Fix typo on the settings page", text: "The settings page says Recieve instead of Receive in a label." };
const FULL: Draft = { title: "Export monthly report to CSV", text: "Admins can download the monthly report as CSV. Columns match the table on screen." };
const as = (w: World, person: Person, role: Role) => setViewer(w, { person, role });

/** Rina (Owner) sends `d` with `scenario` injected for this run. */
function sent(d: Draft, scenario: Scenario = "none", now = T0) {
  const w = setScenario(as(emptyWorld(), "Rina", "Owner"), scenario);
  const out = submitRequest(w, d, now)!;
  return { w: out.world, id: out.world.runs.at(-1)!.id, now };
}
const run = (w: World, id: number): Run => find(w, id)!;

/**
 * Moves the clock to the end of each agent step; at G1 the Owner approves, at G2 the Approver (Dimas) approves.
 * Stops when the run rests on `until`, or at a stage that waits for something it does not do.
 */
function drive(w: World, id: number, now: number, until: Stage) {
  for (let guard = 0; guard < 60 && run(w, id).stage !== until; guard++) {
    const r = run(w, id);
    if (r.stage === "g1") { now += 1000; w = ok(decideG1(as(w, "Rina", "Owner"), id, "approve", "", now)); }
    else if (r.stage === "verified") { now += 1000; w = ok(decideG2(as(w, "Dimas", "Approver"), id, "approve", "Evidence read", now)); }
    else if (DUR[r.stage] != null) { now = r.at + DUR[r.stage]!; w = tick(w, now); }
    else break;
  }
  return { w, now, r: run(w, id) };
}
const stagesSeen = (r: Run) => r.log.map((e) => e.title).join(" | ");

describe("flow: triage (PRD 5.2)", () => {
  it("sends a high-risk request down the full path and says which rule decided", () => {
    const t = triage("Biometric login on mobile", "Users sign in with Face ID.");
    expect(t).toMatchObject({ path: "full", risk: "High" });
    expect(t.rule).toMatch(/biometric|login/i);
  });
  it("sends a text change down the light path", () => {
    expect(triage(LIGHT.title, LIGHT.text)).toMatchObject({ path: "light", risk: "Low" });
  });
  it("sends a small bug fix down the light path", () => {
    expect(triage("Report page crashes on empty month", "The page crashes when the month has no rows.").path).toBe("light");
  });
  it("sends a business feature down the full path", () => {
    expect(triage(FULL.title, FULL.text)).toMatchObject({ path: "full", risk: "Medium" });
  });
  it("high risk wins over a low-risk word", () => {
    expect(triage("Change the label on the payment button", "Rename it.").path).toBe("full");
  });
});

describe("flow: a sent request", () => {
  it("starts at intake, sent by the viewer, with the scenario that was set and the scenario cleared for the next run", () => {
    const { w, id } = sent(FULL, "ciFailOnce");
    const r = run(w, id);
    expect(r).toMatchObject({ stage: "intake", requester: "Rina", scenario: "ciFailOnce", title: FULL.title });
    expect(w.scenario).toBe("none");
    expect(r.log[0]).toMatchObject({ actor: "Owner", person: "Rina" });
  });
  it("is refused when empty", () => {
    expect(submitRequest(emptyWorld(), { title: " ", text: "" }, T0)).toBeNull();
  });
  it("only an Owner sends requests", () => {
    expect(submitRequest(as(emptyWorld(), "Dimas", "Approver"), FULL, T0)).toBeNull();
  });
});

describe("flow: the clock", () => {
  it("returns the same world when no step is due", () => {
    const { w } = sent(FULL);
    expect(tick(w, T0 + 1)).toBe(w);
  });
  it("catches up several steps missed while the tab was closed", () => {
    const { w, id } = sent(FULL);
    const r = run(tick(w, T0 + DUR.intake! + DUR.triage! + DUR.planning!), id);
    expect(r.stage).toBe("g1");
  });
});

describe("flow: A1 scenarios (PRD 11.4)", () => {
  it("A1-1 light path: merged, Planner and G1 shown as skipped", () => {
    const s = sent(LIGHT);
    const { r } = drive(s.w, s.id, s.now, "merged");
    expect(r.stage).toBe("merged");
    expect(r.triage?.path).toBe("light");
    const st = steps(r);
    expect(st.find((x) => x.key === "planning")?.state).toBe("skipped");
    expect(st.find((x) => x.key === "g1")?.state).toBe("skipped");
    expect(st.find((x) => x.key === "merge")?.state).toBe("done");
  });

  it("A1-2 full path: merged after G1 and G2, both decided by named people", () => {
    const s = sent(FULL);
    const { r } = drive(s.w, s.id, s.now, "merged");
    expect(r.stage).toBe("merged");
    expect(r.log.find((e) => e.actor === "Owner" && /G1/.test(e.title))?.person).toBe("Rina");
    expect(r.log.find((e) => e.actor === "Approver" && /G2/.test(e.title))?.person).toBe("Dimas");
    expect(steps(r).every((x) => x.state === "done")).toBe(true);
  });

  it("A1-3 CI fails once then passes: goes on to QA with CI 1/2 recorded", () => {
    const s = sent(LIGHT, "ciFailOnce");
    const atQa = drive(s.w, s.id, s.now, "qa").r;
    expect(atQa.ci).toBe(1);
    expect(limits(atQa, POLICY).ci).toEqual({ used: 1, max: 2 });
    expect(drive(s.w, s.id, s.now, "merged").r.stage).toBe("merged");
  });

  it("A1-4 CI fails twice: parked with the CI limit as cause", () => {
    const s = sent(LIGHT, "ciFailTwice");
    const { r } = drive(s.w, s.id, s.now, "merged");
    expect(r).toMatchObject({ stage: "parked", parkCause: "ciLimit", ci: 2 });
  });

  it("A1-5 QA fails every time on the full path: rework 2, replan 1, then parked", () => {
    const s = sent(FULL, "qaFailAlways");
    const { r } = drive(s.w, s.id, s.now, "merged");
    expect(r).toMatchObject({ stage: "parked", parkCause: "qaLimit", reworks: 2, replans: 1 });
  });

  it("A1-5 on the light path: rework 2, no replan, then parked", () => {
    const s = sent(LIGHT, "qaFailAlways");
    const { r } = drive(s.w, s.id, s.now, "merged");
    expect(r).toMatchObject({ stage: "parked", parkCause: "qaLimit", reworks: 2, replans: 0 });
  });

  it("A1-6 QA INCONCLUSIVE: parked, never reaches G2", () => {
    const s = sent(LIGHT, "qaInconclusive");
    const { r } = drive(s.w, s.id, s.now, "merged");
    expect(r).toMatchObject({ stage: "parked", parkCause: "inconclusive", verdict: "INCONCLUSIVE" });
    expect(stagesSeen(r)).not.toMatch(/waiting for G2/i);
  });

  it("A1-7 QA BLOCKED: parked and escalated", () => {
    const s = sent(FULL, "qaBlocked");
    const { r } = drive(s.w, s.id, s.now, "merged");
    expect(r).toMatchObject({ stage: "parked", parkCause: "blocked", escalated: true, verdict: "BLOCKED" });
  });

  it("A1-8 G1 timeout: parked, never builds on its own", () => {
    const s = sent(FULL, "g1Timeout");
    const atG1 = drive(s.w, s.id, s.now, "g1");
    const r0 = atG1.r;
    expect(run(tick(atG1.w, r0.at + POLICY.gateTimeoutMs - 1), s.id).stage).toBe("g1");
    // PRD 4.4: past the SLA the gate is escalated to the project Admin first, then parked after a second SLA.
    expect(run(tick(atG1.w, r0.at + POLICY.gateTimeoutMs), s.id)).toMatchObject({ stage: "g1", escalated: true });
    const r = run(tick(atG1.w, r0.at + 2 * POLICY.gateTimeoutMs), s.id);
    expect(r).toMatchObject({ stage: "parked", parkCause: "g1Timeout" });
    expect(run(tick(atG1.w, r0.at + 100 * POLICY.gateTimeoutMs), s.id).stage).toBe("parked");
  });

  it("A1-9 G2 timeout: escalated, still waiting, never auto-approved", () => {
    const s = sent(LIGHT, "g2Timeout");
    let w = s.w, now = s.now;
    for (let i = 0; i < 20 && run(w, s.id).stage !== "verified"; i++) { const r = run(w, s.id); now = r.at + DUR[r.stage]!; w = tick(w, now); }
    const r0 = run(w, s.id);
    expect(r0).toMatchObject({ stage: "verified", escalated: false });
    const later = run(tick(w, r0.at + 100 * POLICY.gateTimeoutMs), s.id);
    expect(later).toMatchObject({ stage: "verified", escalated: true });
    expect(later.log.filter((e) => /escalat/i.test(e.title))).toHaveLength(1);
  });

  it("A1-10 the requester switched to Approver cannot approve G2, and is told why", () => {
    const s = sent(LIGHT);
    let w = s.w, now = s.now;
    for (let i = 0; i < 20 && run(w, s.id).stage !== "verified"; i++) { const r = run(w, s.id); now = r.at + DUR[r.stage]!; w = tick(w, now); }
    const self = as(w, "Rina", "Approver");
    expect(blockReason(self, run(w, s.id), "g2")).toMatch(/requested this run/i);
    expect(decideG2(self, s.id, "approve", "", now + 1)).toBeNull();
    expect(blockReason(as(w, "Dimas", "Approver"), run(w, s.id), "g2")).toBeNull();
  });

  it("A1-11 a blocking question: needs input, waits, then goes on after the Owner answers", () => {
    const s = sent(FULL, "question");
    const d = drive(s.w, s.id, s.now, "needsInput");
    const { now, r } = d;
    let w = d.w;
    expect(r.stage).toBe("needsInput");
    expect(r.question?.blocking).toBe(true);
    expect(run(tick(w, now + 10 * 60_000), s.id).stage).toBe("needsInput");
    expect(answerQuestion(as(w, "Dimas", "Approver"), s.id, r.question!.options[0]!, now)).toBeNull();
    w = ok(answerQuestion(as(w, "Rina", "Owner"), s.id, r.question!.options[1]!, now + 1000));
    expect(run(w, s.id).question?.answer).toBe(r.question!.options[1]);
    expect(drive(w, s.id, now + 1000, "merged").r.stage).toBe("merged");
  });
});

describe("flow: who decides", () => {
  const atG1 = () => { const s = sent(FULL); return drive(s.w, s.id, s.now, "g1"); };
  it("G1 is decided only by an Owner", () => {
    const { w, r, now } = atG1();
    expect(blockReason(as(w, "Dimas", "Approver"), r, "g1")).toMatch(/Owner/);
    expect(blockReason(as(w, "Dimas", "Admin"), r, "g1")).toMatch(/Owner/);
    expect(decideG1(as(w, "Dimas", "Approver"), r.id, "approve", "", now)).toBeNull();
    expect(blockReason(as(w, "Rina", "Owner"), r, "g1")).toBeNull();
  });
  it("G2 is decided only by an Approver; an Admin is not one", () => {
    const s = sent(LIGHT);
    let w = s.w;
    for (let i = 0; i < 20 && run(w, s.id).stage !== "verified"; i++) { const r = run(w, s.id); w = tick(w, r.at + DUR[r.stage]!); }
    expect(blockReason(as(w, "Dimas", "Owner"), run(w, s.id), "g2")).toMatch(/Approver/);
    expect(blockReason(as(w, "Dimas", "Admin"), run(w, s.id), "g2")).toMatch(/Approver/);
  });
  it("a decision on a run that is not at that gate is refused", () => {
    const { w, id } = sent(FULL);
    expect(decideG1(w, id, "approve", "", T0)).toBeNull();
    expect(decideG2(as(w, "Dimas", "Approver"), id, "approve", "", T0)).toBeNull();
    expect(decideG1(w, 9999, "approve", "", T0)).toBeNull();
  });
  it("waitingOn names the role whose turn it is", () => {
    const { r } = atG1();
    expect(waitingOn(r)).toBe("Owner");
    const s = sent(LIGHT);
    expect(waitingOn(run(s.w, s.id))).toBeNull();
  });
});

describe("flow: gate options", () => {
  it("G1 change sends the plan back to the Planner, G1 again after", () => {
    const s = sent(FULL);
    const { w, now } = drive(s.w, s.id, s.now, "g1");
    const w2 = ok(decideG1(w, s.id, "change", "Add the totals row", now + 1));
    expect(run(w2, s.id).stage).toBe("planning");
    expect(drive(w2, s.id, now + 1, "g1").r.stage).toBe("g1");
  });
  it("G1 reject stops the run with the reason in the log", () => {
    const s = sent(FULL);
    const { w, now } = drive(s.w, s.id, s.now, "g1");
    const r = run(ok(decideG1(w, s.id, "reject", "Not needed this quarter", now + 1)), s.id);
    expect(r.stage).toBe("rejected");
    expect(r.log.at(-1)?.text).toMatch(/Not needed this quarter/);
  });
  it("G2 rework sends the code back to the Builder and counts as a rework", () => {
    const s = sent(LIGHT);
    let w = s.w, now = s.now;
    for (let i = 0; i < 20 && run(w, s.id).stage !== "verified"; i++) { const r = run(w, s.id); now = r.at + DUR[r.stage]!; w = tick(w, now); }
    const r = run(ok(decideG2(as(w, "Dimas", "Approver"), s.id, "rework", "Rename the variable", now + 1)), s.id);
    expect(r).toMatchObject({ stage: "building", reworks: 1 });
  });
});

describe("flow: parked runs (FR-UI-09)", () => {
  const parkedCi = () => { const s = sent(LIGHT, "ciFailTwice"); return drive(s.w, s.id, s.now, "merged"); };
  it("is decided by the Approver for a CI cause, not by the Owner", () => {
    const { w, r } = parkedCi();
    expect(waitingOn(r)).toBe("Approver");
    expect(blockReason(as(w, "Rina", "Owner"), r, "parked")).toMatch(/Approver/);
  });
  it("resume gives the run fresh limits and it can finish", () => {
    const { w, r, now } = parkedCi();
    const w2 = ok(decideParked(as(w, "Dimas", "Approver"), r.id, "resume", "Flaky runner fixed", now + 1));
    const r2 = run(w2, r.id);
    expect(r2).toMatchObject({ stage: "building", ci: 0, scenario: "none" });
    expect(drive(w2, r.id, now + 1, "merged").r.stage).toBe("merged");
  });
  it("close ends it as rejected and closed", () => {
    const { w, r, now } = parkedCi();
    const r2 = run(ok(decideParked(as(w, "Dimas", "Approver"), r.id, "close", "Out of scope", now + 1)), r.id);
    expect(r2).toMatchObject({ stage: "rejected", closed: true });
  });
  it("a G1 timeout is decided by the Owner and resumes at G1", () => {
    const s = sent(FULL, "g1Timeout");
    const atG1 = drive(s.w, s.id, s.now, "g1");
    const w = tick(atG1.w, atG1.r.at + 2 * POLICY.gateTimeoutMs);
    expect(waitingOn(run(w, s.id))).toBe("Owner");
    const r = run(ok(decideParked(as(w, "Rina", "Owner"), s.id, "resume", "", atG1.r.at + 2 * POLICY.gateTimeoutMs + 1)), s.id);
    expect(r.stage).toBe("g1");
  });
});

describe("flow: who decides a parked run follows its cause (design review, 2026-12-16)", () => {
  it("BLOCKED on a locked-test change request is a business call: the Owner decides", () => {
    const s = sent(FULL, "qaBlockedSpec");
    const { r } = drive(s.w, s.id, s.now, "merged");
    expect(r).toMatchObject({ stage: "parked", parkCause: "blocked", blockedBy: "lockedTest", escalated: true });
    expect(waitingOn(r)).toBe("Owner");
  });
  it("technical BLOCKED goes to the Approver", () => {
    const s = sent(FULL, "qaBlocked");
    const { r } = drive(s.w, s.id, s.now, "merged");
    expect(r.blockedBy).toBe("technical");
    expect(waitingOn(r)).toBe("Approver");
  });
  it("an Approver's rework request past the limit parks the run with that cause", () => {
    const s = sent(LIGHT);
    let w = s.w, now = s.now;
    // Whoever asks for a rework directs the code and leaves the G2 pool, so each request needs another Approver; with a rework
    // limit of 1, Dimas uses it and Eko's request parks the run.
    const p = { ...POLICY, rework: 1 };
    for (const who of ["Dimas", "Eko"] as const) {
      for (let i = 0; i < 20 && run(w, s.id).stage !== "verified"; i++) { const r = run(w, s.id); now = r.at + DUR[r.stage]!; w = tick(w, now); }
      now += 1000;
      expect(decideG2(as(w, "Dimas", "Approver"), s.id, "rework", "Again", now, p) === null).toBe(who === "Eko");
      w = ok(decideG2(as(w, who, "Approver"), s.id, "rework", "Rename it", now, p));
    }
    const r = run(w, s.id);
    expect(r).toMatchObject({ stage: "parked", parkCause: "reworkRequestLimit", reworks: 1 });
    expect(waitingOn(r)).toBe("Approver");
  });
  it("resume resets the limits but keeps every attempt in the totals and the log", () => {
    const s = sent(LIGHT, "ciFailTwice");
    const p = drive(s.w, s.id, s.now, "merged");
    const r = run(ok(decideParked(as(p.w, "Dimas", "Approver"), s.id, "resume", "", p.now + 1)), s.id);
    expect(r.ci).toBe(0);
    expect(r.totals.ci).toBe(2);
    expect(r.log.filter((e) => e.actor === "CI" && /failed/i.test(e.title))).toHaveLength(2);
  });
});

describe("flow: transparency (TR-02, TR-06, TR-12)", () => {
  it("every event names its actor; human events name the person", () => {
    const s = sent(FULL);
    const { r } = drive(s.w, s.id, s.now, "merged");
    for (const e of r.log) {
      expect(e.actor).toBeTruthy();
      if (e.actor === "Owner" || e.actor === "Approver" || e.actor === "Admin") expect(e.person).toBeTruthy();
    }
  });
  it("agent steps carry cost and duration, and the run's cost is their sum, failed attempts included", () => {
    const s = sent(LIGHT, "qaFailAlways");
    const { r } = drive(s.w, s.id, s.now, "merged");
    const agent = r.log.filter((e) => e.actor === "Builder" || e.actor === "QA" || e.actor === "Planner");
    expect(agent.length).toBeGreaterThan(0);
    for (const e of agent) { expect(e.cost).toBeGreaterThan(0); expect(e.ms).toBeGreaterThan(0); }
    expect(runCost(r)).toBeCloseTo(r.log.reduce((n, e) => n + (e.cost ?? 0), 0));
  });
  it("records the model per agent role and the policy version", () => {
    const { w, id } = sent(FULL);
    const r = run(w, id);
    expect(r.models.Builder).toBeTruthy();
    expect(r.models.QA).toBeTruthy();
    expect(r.policyVersion).toBeTruthy();
  });
});

describe("flow: status", () => {
  it("maps every stage to one of the five run states with a text label", () => {
    const kinds = new Set(["working", "waiting", "parked", "done", "rejected"]);
    const s = sent(FULL, "question");
    const { r } = drive(s.w, s.id, s.now, "needsInput");
    expect(status(r).kind).toBe("waiting");
    expect(kinds.has(status(r).kind)).toBe(true);
    expect(status(run(s.w, s.id)).kind).toBe("working");
  });
});

describe("flow: parseWorld", () => {
  it("reads back what was stored", () => {
    const s = sent(FULL);
    const { w } = drive(s.w, s.id, s.now, "g1");
    expect(parseWorld(JSON.parse(JSON.stringify(w)))).toEqual(w);
  });
  it("drops what does not parse", () => {
    expect(parseWorld(null)).toBeNull();
    expect(parseWorld({ runs: "x" })).toBeNull();
    const back = parseWorld({ runs: [{ id: 1, stage: "staging" }, null], next: 5 })!;
    expect(back.runs).toEqual([]);
  });
});
