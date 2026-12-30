import { describe, expect, it } from "vitest";
import { EVENT_SCHEMA_VERSION, eventsSince, makeEvent, parseEvent, readEvents, toEvents } from "./events";
import {
  POLICY, buildReady, ciResult, decideG1, effectApplied, runCost, stepRetried, gateFailed, gateTimeout, intakeDone, kill, newRun, planReady, qaResult, triaged, type RunState, type Viewer,
} from "./run";
import { statusLine } from "./status";

/** PRD §12.0: four layers from one event log. Events say their source and whether they are evidence or agent narrative. */
const T = 1_800_000_000_000;
const M = { cost: 0.1, ms: 1000 };
const ANA: Viewer = { person: "Ana", role: "Owner" };
const FULL = { title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV." };
const LIGHT = { title: "Fix typo in a label", text: "The label says Recieve." };
const start = (t = FULL) => triaged(intakeDone(newRun({ id: 3, ...t, requester: "Rina", at: T }), T), T);
const atG1 = () => planReady(start(), T, M);
// The worker locks the acceptance tests before the build goes on (worker.ts applies a pending effect first).
const building = () => effectApplied(decideG1(atG1(), ANA, "approve", "", T)!, { kind: "lock", sha: "a".repeat(40) }, T);
const atCi = () => buildReady(building(), T, M);
const parkedOf = (r: RunState) => r.log.filter((e) => e.title === "Run parked");

describe("failure card: six lines on every park", () => {
  it("CI limit: what, cause, who caused it, impact, attempts and limit left, next step and who decides", () => {
    let r = atCi();
    r = ciResult(r, false, T, 10);
    r = ciResult(buildReady(r, T, M), false, T, 10);
    expect(r.stage).toBe("parked");
    const card = parkedOf(r).at(-1)?.card;
    expect(card).toEqual({
      what: expect.stringMatching(/CI/),
      cause: expect.stringMatching(/failed 2 times/),
      causedBy: "agent",
      impact: expect.stringMatching(/Nothing was added to the app/),
      attempts: expect.stringMatching(/2 of 2.*none left/),
      next: expect.stringMatching(/Approver decides/),
    });
  });
  it("names the cause party: a timeout is a person, BLOCKED on access is an outside service, a gate refusal is the agent", () => {
    const timedOut = gateTimeout(gateTimeout(atG1(), T), T);
    expect(parkedOf(timedOut).at(-1)?.card).toMatchObject({ causedBy: "person", cause: expect.stringMatching(/^Decision not made in time\./), next: expect.stringMatching(/Owner decides/) });
    const qa = qaResult(ciResult(atCi(), true, T, 10), "BLOCKED", T, M, POLICY, "access");
    expect(parkedOf(qa).at(-1)?.card).toMatchObject({ causedBy: "external", next: expect.stringMatching(/Approver decides/) });
    const gate = gateFailed(building(), "The Builder changed a locked acceptance test.", T, M, "Builder");
    expect(parkedOf(gate).at(-1)?.card).toMatchObject({ causedBy: "agent", cause: expect.stringMatching(/locked acceptance test/) });
  });
  it("INCONCLUSIVE never reads as success on the card", () => {
    const r = qaResult(ciResult(atCi(), true, T, 10), "INCONCLUSIVE", T, M);
    expect(parkedOf(r).at(-1)?.card?.what).toMatch(/could not be confirmed/i);
  });
});

describe("L1 status line: stage, who acts, who is waited on", () => {
  it("one sentence per state", () => {
    expect(statusLine(start(LIGHT))).toMatch(/^The Software Engineer is/);
    expect(statusLine(atG1())).toMatch(/Waiting on the requester, a Product Owner or an Admin to approve the plan/);
    expect(statusLine(atCi())).toMatch(/^The automatic checks are running/);
    const parked = gateTimeout(gateTimeout(atG1(), T), T);
    expect(statusLine(parked)).toMatch(/^Paused: .*Waiting on a Product Owner/);
    expect(statusLine(kill(atCi(), { person: "Sari", role: "Admin" }, "stop", T)!)).toMatch(/^Stopped by the kill switch/);
  });
  it("never silent: says when the last event happened", () => {
    expect(statusLine(atG1(), T + 5 * 60_000)).toMatch(/Last event 5 min ago\.$/);
  });
});

describe("event schema v2", () => {
  it("tags the source and keeps evidence apart from agent narrative", () => {
    const evs = toEvents(atCi());
    expect(evs.every((e) => e.v === EVENT_SCHEMA_VERSION && EVENT_SCHEMA_VERSION === 4)).toBe(true);
    expect(evs.find((e) => e.actor === "Owner")).toMatchObject({ source: "human", basis: "decision" });
    expect(evs.find((e) => e.actor === "Planner")).toMatchObject({ source: "agent", basis: "narrative" });
    expect(evs.find((e) => e.actor === "Orchestrator")).toMatchObject({ source: "system", basis: "evidence" });
    const edit = makeEvent({ run: 3, seq: 9, at: T, actor: "Builder", kind: "edit", title: "Edited a.ts", text: "", policyVersion: "p", file: "a.ts" });
    expect(edit).toMatchObject({ source: "agent", basis: "evidence" });
    const ci = makeEvent({ run: 3, seq: 10, at: T, actor: "CI", kind: "command", title: "Ran bun test", text: "", policyVersion: "p", command: "bun test", exit: 0 });
    expect(ci).toMatchObject({ source: "system", basis: "evidence" });
  });
  it("carries the park card and the escalation mark onto the event", () => {
    const r = gateTimeout(gateTimeout(atG1(), T), T);
    expect(toEvents(r).find((e) => e.title === "Run parked")?.card?.causedBy).toBe("person");
    const viaAdmin = decideG1(gateTimeout(atG1(), T), { person: "Sari", role: "Admin" }, "approve", "Owner away", T)!;
    expect(toEvents(viaAdmin).at(-1)).toMatchObject({ viaEscalation: true, person: "Sari" });
  });
  it("still reads a v1 line, upgraded, and refuses an unknown version", () => {
    const v1 = { v: 1, run: 1, seq: 2, at: T, actor: "QA", kind: "step", title: "QA verdict", text: "PASS", policyVersion: "p" };
    expect(parseEvent(v1)).toMatchObject({ v: 4, source: "agent", basis: "narrative", title: "QA verdict" });
    expect(parseEvent({ ...v1, v: 3 })).toBeNull();
    const e = toEvents(atCi())[0]!;
    expect(parseEvent(JSON.parse(JSON.stringify(e)))).toEqual(e);
    expect(parseEvent({ ...e, source: "robot" })).toBeNull();
  });
  it("reading a log counts the lines it refused instead of dropping them silently", () => {
    const good = JSON.stringify(makeEvent({ run: 1, seq: 1, at: T, actor: "QA", kind: "step", title: "QA verdict", text: "PASS", policyVersion: "p" }));
    const posing = JSON.stringify({ ...JSON.parse(good), seq: 2, basis: "evidence" });
    const out = readEvents([good, posing, "{not json", "", "  "].join("\n"));
    expect(out.events.map((e) => e.seq)).toEqual([1]);
    expect(out.refused).toBe(2);
  });
  it("what changed since a time or after a seq, in order", () => {
    const evs = [1, 2, 3, 4].map((n) => makeEvent({ run: 1, seq: n, at: T + n * 1000, actor: "Orchestrator", kind: "step", title: `s${n}`, text: "", policyVersion: "p" }));
    expect(eventsSince(evs, { at: T + 2000 }).map((e) => e.seq)).toEqual([3, 4]);
    expect(eventsSince(evs, { seq: 1 }).map((e) => e.seq)).toEqual([2, 3, 4]);
    expect(eventsSince(evs, {})).toHaveLength(4);
  });
});

describe("a retried step is never hidden", () => {
  it("logs the lost call's cost on the run, as system evidence", () => {
    const r = stepRetried(atCi(), T, 0.25, 1);
    expect(r.log.at(-1)).toMatchObject({ actor: "Orchestrator", title: "Step retried", cost: 0.25 });
    expect(runCost(r)).toBeCloseTo(runCost(atCi()) + 0.25);
    expect(toEvents(r).at(-1)).toMatchObject({ source: "system", basis: "evidence" });
  });
});
