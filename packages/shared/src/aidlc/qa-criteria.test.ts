import { describe, expect, it } from "vitest";
import { EVENT_SCHEMA_VERSION, parseEvent, toEvents } from "./events";
import { EVIDENCE_CRITERIA_MAX, EVIDENCE_TEXT_MAX, notCheckedOf, PROOFS, proofGiven, qaCriteriaOf, whatToTryOf } from "./evidence";
import { buildReady, ciResult, decideG1, intakeDone, newRun, planReady, qaResult, triaged } from "./run";

// Design's ruling on the QA Evaluator view (gap 1): every "QA verdict" event carries the QA Engineer's goals, not only a
// PASS through the Verified PR's evidence. Optional and additive: an older event without it stays valid.
const T = Date.UTC(2026, 11, 18, 9, 0, 0);
const M = { cost: 0.02, tokens: 1000, ms: 1000 };
const atQa = () => {
  let r = triaged(intakeDone(newRun({ id: 9, title: "Fix the count", text: "x", requester: "Rina", at: T }), T), T);
  r = planReady(r, T, M);
  r = decideG1(r, { person: "Rina", role: "Owner" }, "approve", "", T)!;
  return ciResult(buildReady(r, T, M), true, T, 500);
};
const goals = [{ criterion: "Zero shows No open tasks", met: false, evidence: "It still says 0 open tasks." }];

describe("QA verdict events carry the goals", () => {
  it("a FAIL's goals are on its verdict event, and reach the event log", () => {
    const r = qaResult(atQa(), "FAIL", T, M, undefined, undefined, undefined, qaCriteriaOf(goals));
    const verdict = r.log.find((e) => e.title === "QA verdict: FAIL");
    expect(verdict?.criteria).toEqual(goals);
    expect(toEvents(r).find((e) => e.title === "QA verdict: FAIL")?.criteria).toEqual(goals);
  });
  it("what settled each goal rides along: a test, a picture or reading the code; not said stays not said", () => {
    const told = PROOFS.map((proof) => ({ ...goals[0]!, proof }));
    const e = toEvents(qaResult(atQa(), "FAIL", T, M, undefined, undefined, undefined, qaCriteriaOf([...told, ...goals]))).find((x) => x.title === "QA verdict: FAIL")!;
    expect(parseEvent(JSON.parse(JSON.stringify(e)))?.criteria?.map((c) => c.proof)).toEqual([...PROOFS, undefined]);
    expect(e.criteria!.at(-1)).toEqual(goals[0]);
    expect(parseEvent({ ...JSON.parse(JSON.stringify(e)), criteria: [{ ...goals[0], proof: "a feeling" }] })).toBeNull();
    // A picture nobody took proves nothing.
    expect(proofGiven([...told, ...goals], 0).map((c) => c.proof)).toEqual(["test", "code", "code", undefined]);
    expect(proofGiven(told, 2)).toEqual(told);
  });
  it("what QA did not check rides on the verdict too: a list, an empty list (nothing left out), or absent (not told)", () => {
    const say = (left?: string[]) => {
      const e = toEvents(qaResult(atQa(), "PASS", T, M, undefined, undefined, undefined, qaCriteriaOf(goals), left)).find((x) => x.title === "QA verdict: PASS")!;
      expect(parseEvent(JSON.parse(JSON.stringify(e)))?.notChecked).toEqual(left);
      return e.notChecked;
    };
    expect(say(["No browser was opened."])).toEqual(["No browser was opened."]);
    expect(say([])).toEqual([]);
    expect(say()).toBeUndefined();
    const capped = notCheckedOf(Array.from({ length: EVIDENCE_CRITERIA_MAX + 3 }, () => "x".repeat(EVIDENCE_TEXT_MAX + 9)));
    expect([capped.length, capped[0]!.length]).toEqual([EVIDENCE_CRITERIA_MAX, EVIDENCE_TEXT_MAX]);
  });
  it("QA's what to try rides on the verdict as one capped, redacted line; absent when QA said nothing; never a decision", () => {
    const said = whatToTryOf("Open the page,\n  type a name and read the greeting.   ");
    expect(said).toBe("Open the page, type a name and read the greeting.");
    expect(whatToTryOf(" \n ")).toBeNull();
    expect(whatToTryOf("x".repeat(EVIDENCE_TEXT_MAX + 9))!.length).toBe(EVIDENCE_TEXT_MAX);
    expect(whatToTryOf("sign in with secret=ABCDEFGHJKMNPQRS")).not.toContain("ABCDEFGHJKMNPQRS");
    const pass = qaResult(atQa(), "PASS", T, M, undefined, undefined, undefined, qaCriteriaOf(goals), [], said);
    const e = toEvents(pass).find((x) => x.title === "QA verdict: PASS")!;
    expect(parseEvent(JSON.parse(JSON.stringify(e)))?.whatToTry).toBe(said);
    const without = qaResult(atQa(), "PASS", T, M, undefined, undefined, undefined, qaCriteriaOf(goals), []);
    expect(toEvents(without).find((x) => x.title === "QA verdict: PASS")!.whatToTry).toBeUndefined();
    // It decides nothing: the run goes the same way with it or without it.
    expect([pass.stage, pass.verdict]).toEqual([without.stage, without.verdict]);
    const line = { v: EVENT_SCHEMA_VERSION, run: 9, seq: 5, at: T, actor: "QA", source: "agent", basis: "narrative", kind: "step", title: "QA verdict: PASS", text: "", policyVersion: "p" };
    expect(parseEvent(line)).not.toBeNull();
    for (const bad of [1, "", "two\nlines", "x".repeat(EVIDENCE_TEXT_MAX + 1)]) expect(parseEvent({ ...line, whatToTry: bad })).toBeNull();
  });
  it("capped and redacted like the evidence; a line with criteria parses, a bad one does not, an old one without stays valid", () => {
    const many = Array.from({ length: EVIDENCE_CRITERIA_MAX + 4 }, () => ({ criterion: "x".repeat(EVIDENCE_TEXT_MAX + 50), met: true, evidence: "the link had secret=ABCDEFGHJKMNPQRS" }));
    const capped = qaCriteriaOf(many);
    expect(capped).toHaveLength(EVIDENCE_CRITERIA_MAX);
    expect(capped[0]!.criterion.length).toBe(EVIDENCE_TEXT_MAX);
    expect(capped[0]!.evidence).not.toContain("ABCDEFGHJKMNPQRS");
    const line = { v: EVENT_SCHEMA_VERSION, run: 9, seq: 5, at: T, actor: "QA", source: "agent", basis: "narrative", kind: "step", title: "QA verdict: FAIL", text: "", policyVersion: "p", criteria: goals };
    expect(parseEvent(line)?.criteria).toEqual(goals);
    expect(parseEvent({ ...line, criteria: [{ criterion: "a", met: "yes", evidence: "" }] })).toBeNull();
    expect(parseEvent({ ...line, notChecked: [1] })).toBeNull();
    const { criteria: _drop, ...old } = line;
    expect(parseEvent(old)).not.toBeNull();
  });
});
