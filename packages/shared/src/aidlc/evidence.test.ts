import { describe, expect, it } from "vitest";
import { checkList, EVIDENCE_CRITERIA_MAX, EVIDENCE_FILES_MAX, EVIDENCE_TEXT_MAX, evidenceOf, g2Checks, validEvidence, type Evidence } from "./evidence";
import { parseEvent, toEvents } from "./events";
import { buildReady, ciResult, intakeDone, newRun, qaResult, triaged, withEvidence, withModels } from "./run";
import { logEvents, requestRecord } from "./store";

/** PRD §12.13 item 2: the G2 facts as the run log carries them, from what the Orchestrator measured, never an agent's word. */
const facts = {
  ci: { pass: true, round: 1 },
  qa: { verdict: "PASS" as const, findings: [{ criterion: "Zero shows No open tasks", met: true, evidence: "openCount([]) is \"No open tasks\"." }] },
  lockedUnchanged: true,
  configUnchanged: true,
  killSwitchActive: false,
  security: null,
  files: [{ path: "ui/render.ts", added: 2, removed: 1 }, { path: "test/ui.test.ts", added: 3, removed: 0 }],
  risk: "Low" as const,
};

describe("evidence (PRD §12.13 item 2)", () => {
  it("maps the measured facts: CI, QA per criterion, locked and config, safety, files with line counts, risk", () => {
    expect(evidenceOf(facts)).toEqual({
      ci: { green: true, round: 1 },
      qa: { verdict: "PASS", criteria: [{ criterion: "Zero shows No open tasks", met: true, evidence: "openCount([]) is \"No open tasks\"." }] },
      lockedUnchanged: true, configUnchanged: true,
      safety: { killSwitchOff: true, security: "notCalled" },
      files: [{ path: "ui/render.ts", added: 2, removed: 1 }, { path: "test/ui.test.ts", added: 3, removed: 0 }],
      risk: "Low",
    } satisfies Evidence);
  });

  it("security: passed with no findings, lowOnly with Low ones, and a missing CI or QA stays null", () => {
    expect(evidenceOf({ ...facts, security: [] }).safety.security).toBe("passed");
    expect(evidenceOf({ ...facts, security: [{ level: "Low" }] }).safety.security).toBe("lowOnly");
    const none = evidenceOf({ ...facts, ci: null, qa: null, killSwitchActive: true });
    expect(none.ci).toBeNull();
    expect(none.qa).toBeNull();
    expect(none.safety.killSwitchOff).toBe(false);
  });

  it("texts are masked and cut, lists capped", () => {
    const long = "x".repeat(EVIDENCE_TEXT_MAX + 50);
    const e = evidenceOf({
      ...facts,
      qa: { verdict: "PASS", findings: Array.from({ length: EVIDENCE_CRITERIA_MAX + 3 }, () => ({ criterion: long, met: true, evidence: "the link had secret=ABCDEFGHJKMNPQRS" })) },
      files: Array.from({ length: EVIDENCE_FILES_MAX + 5 }, (_, i) => ({ path: `f${i}.ts`, added: 1, removed: 0 })),
    });
    expect(e.qa!.criteria).toHaveLength(EVIDENCE_CRITERIA_MAX);
    expect(e.qa!.criteria[0]!.criterion.length).toBe(EVIDENCE_TEXT_MAX);
    expect(e.qa!.criteria[0]!.evidence).not.toContain("ABCDEFGHJKMNPQRS");
    expect(e.files).toHaveLength(EVIDENCE_FILES_MAX);
    expect(validEvidence(e)).toEqual(e);
  });

  it("the parser refuses a malformed or over-long value", () => {
    const ok = evidenceOf(facts);
    expect(validEvidence(ok)).toEqual(ok);
    expect(validEvidence({ ...ok, risk: "Huge" })).toBeNull();
    expect(validEvidence({ ...ok, lockedUnchanged: "yes" })).toBeNull();
    expect(validEvidence({ ...ok, files: [{ path: 1, added: 0, removed: 0 }] })).toBeNull();
    expect(validEvidence({ ...ok, safety: { killSwitchOff: true, security: "maybe" } })).toBeNull();
    expect(validEvidence({ ...ok, qa: { verdict: "PASS", criteria: [{ criterion: "x".repeat(EVIDENCE_TEXT_MAX + 1), met: true, evidence: "" }] } })).toBeNull();
    expect(validEvidence(null)).toBeNull();
  });

  it("the five G2 checks: green CI, every criterion met, safety, locked and config unchanged", () => {
    expect(g2Checks(evidenceOf(facts))).toEqual({ ci: true, qaAllMet: true, safety: true, lockedUnchanged: true, configUnchanged: true });
    const failing = evidenceOf({ ...facts, qa: { verdict: "PASS", findings: [{ criterion: "a", met: false, evidence: "" }] }, killSwitchActive: true });
    expect(g2Checks(failing)).toMatchObject({ qaAllMet: false, safety: false });
    // Nothing measured is not a pass: no CI or no QA leaves the check out, so no recommendation (fail closed).
    expect(g2Checks(evidenceOf({ ...facts, ci: null, qa: null }))).toEqual({ safety: true, lockedUnchanged: true, configUnchanged: true });
    // The five in the card's order, always: a check that did not run is null (not run), never counted as passed.
    expect(checkList(g2Checks(evidenceOf({ ...facts, ci: null, qa: null })))).toEqual([["ci", null], ["qaAllMet", null], ["safety", true], ["lockedUnchanged", true], ["configUnchanged", true]]);
  });
});

describe("evidence on the log: the Verified PR event carries it, through events and the store", () => {
  const verified = () => {
    let r = buildReady(triaged(intakeDone(newRun({ id: 7, title: "Fix the header text", text: "Fix the header text when no task is open.", requester: "Rina", at: 1 }), 1), 1), 2, { cost: 0.03, ms: 9 });
    r = ciResult(r, true, 3, 100);
    return qaResult(r, "PASS", 4, { cost: 0.01, ms: 5 });
  };

  it("withEvidence puts it on the last Verified PR entry only; the event and the store's events keep it; v3 refuses it", () => {
    const e = evidenceOf(facts);
    const r = withEvidence(verified(), e);
    expect(r.log.filter((x) => x.evidence)).toHaveLength(1);
    expect(r.log.find((x) => x.evidence)?.title).toBe("Verified PR: waiting for G2");
    const ev = toEvents(r).find((x) => x.evidence)!;
    expect(ev.evidence).toEqual(e);
    expect(parseEvent(JSON.parse(JSON.stringify(ev)))?.evidence).toEqual(e);
    expect(parseEvent({ ...JSON.parse(JSON.stringify(ev)), v: 3 })).toBeNull();
    expect(parseEvent({ ...JSON.parse(JSON.stringify(ev)), evidence: { ...e, risk: "Huge" } })).toBeNull();
    const rec = requestRecord({ id: 7, title: "Fix the header text", text: "x", requester: "Rina", at: 1 }).record;
    expect(logEvents({ ...rec, run: r, logged: 0, seq: 0 }).events.find((x) => x.evidence)?.evidence).toEqual(e);
    // Not verified: nothing to put it on, the run is unchanged.
    const building = buildReady(triaged(intakeDone(newRun({ id: 8, title: "t", text: "Fix the label text.", requester: "R", at: 1 }), 1), 1), 2, { cost: 0, ms: 1 });
    expect(withEvidence(building, e)).toBe(building);
  });

  it("withModels fills the models a request recorded as not recorded, and keeps recorded ones", () => {
    const r = newRun({ id: 9, title: "t", text: "x", requester: "R", at: 1 });
    expect(r.models.Builder).toBe("not recorded");
    const filled = withModels(r, { Planner: "sonnet (claude 2.1)", Builder: "sonnet (claude 2.1)", QA: "sonnet (claude 2.1)" });
    expect(filled.models).toMatchObject({ Planner: "sonnet (claude 2.1)", Builder: "sonnet (claude 2.1)", QA: "sonnet (claude 2.1)" });
    expect(withModels(filled, { Planner: "opus", Builder: "opus", QA: "opus" }).models.Builder).toBe("sonnet (claude 2.1)");
    expect(withModels(filled, { Planner: "opus", Builder: "opus", QA: "opus" })).toBe(filled);
  });
});
