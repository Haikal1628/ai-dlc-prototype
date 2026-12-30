import { describe, expect, it } from "vitest";
import { evidenceOf, type Proof } from "@starterkit/shared/aidlc/evidence";
import { buildReady, ciResult, intakeDone, newRun, qaResult, triaged, withEvidence, type RunState } from "@starterkit/shared/aidlc/run";
import { g2View } from "./g2-model";

const facts = {
  ci: { pass: true, round: 1 },
  qa: { verdict: "PASS" as const, findings: [{ criterion: "Zero shows No open tasks", met: true, evidence: "openCount([]) is right." }] },
  lockedUnchanged: true, configUnchanged: true, killSwitchActive: false, security: null,
  files: [{ path: "ui/render.ts", added: 2, removed: 1 }], risk: "Low" as const,
};
const verified = (): RunState => {
  const r = ciResult(buildReady(triaged(intakeDone(newRun({ id: 1, title: "Fix the header text", text: "Fix the header text when no task is open.", requester: "Rina", at: 1 }), 1), 1), 2, { cost: 0.03, ms: 9 }), true, 3, 100);
  return qaResult(r, "PASS", 4, { cost: 0.01, ms: 5 });
};

describe("the G2 card from the run's evidence (PRD §12.13 item 2)", () => {
  it("no evidence (a run verified before it was logged): nothing to show, so the card keeps 'not available' and no checks", () => {
    expect(g2View(verified())).toEqual({ files: null, checks: null, criteria: [], notChecked: null, notes: [], whatToTry: null, said: [] });
  });

  it("files with line counts, the five checks in order, the criteria for the details", () => {
    const v = g2View(withEvidence(verified(), evidenceOf(facts)));
    expect(v.files).toEqual([{ path: "ui/render.ts", added: 2, removed: 1 }]);
    expect(v.checks).toEqual({ ci: true, qaAllMet: true, safety: true, lockedUnchanged: true, configUnchanged: true });
    expect(v.criteria).toEqual([{ criterion: "Zero shows No open tasks", met: true, evidence: "openCount([]) is right." }]);
  });

  it("the checks in one line, each from the evidence; a check that did not run says so and never reads as passed", () => {
    const said = (f: Partial<Parameters<typeof evidenceOf>[0]>) => g2View(withEvidence(verified(), evidenceOf({ ...facts, ...f }))).said;
    expect(said({ security: [] })).toEqual(["ciPassed", "qaPassed", "securityChecked"]);
    expect(said({})).toEqual(["ciPassed", "qaPassed", "securityNotCalled"]);
    expect(said({ security: [{ level: "Low" }] })).toEqual(["ciPassed", "qaPassed", "securityNotes"]);
    expect(said({ ci: null, qa: null })).toEqual(["ciNotRun", "qaNotRun", "securityNotCalled"]);
    expect(said({ ci: { pass: false, round: 2 } })[0]).toBe("ciFailed");
  });

  it("a goal that was only read in the code is said in that line, and each goal keeps its kind of proof", () => {
    const goal = facts.qa.findings[0]!, of = (...proofs: Proof[]) => g2View(withEvidence(verified(), evidenceOf({ ...facts, qa: { verdict: "PASS", findings: proofs.map((proof) => ({ ...goal, proof })) } })));
    expect(of("test", "picture").said).toEqual(["ciPassed", "qaPassed", "securityNotCalled"]);
    expect(of("test", "code").said).toEqual(["ciPassed", "qaPassed", "qaReadOnly", "securityNotCalled"]);
    expect(of("test", "code").criteria.map((c) => c.proof)).toEqual(["test", "code"]);
  });

  it("what to try is QA's own sentence from its last verdict; none said, none shown", () => {
    const r = ciResult(buildReady(triaged(intakeDone(newRun({ id: 1, title: "Fix the header text", text: "Fix the header text when no task is open.", requester: "Rina", at: 1 }), 1), 1), 2, { cost: 0.03, ms: 9 }), true, 3, 100);
    const told = qaResult(r, "PASS", 4, { cost: 0, ms: 1 }, undefined, undefined, undefined, undefined, [], "Open Reports and press Export CSV.");
    expect(g2View(told).whatToTry).toBe("Open Reports and press Export CSV.");
    expect(g2View(verified()).whatToTry).toBeNull();
  });

  it("Low Security findings become notes, titles only, from the last Security event; Medium and up never reach G2", () => {
    const r = withEvidence(verified(), evidenceOf({ ...facts, security: [{ level: "Low" }] }));
    const sec = { actor: "Security" as const, title: "Security review: passed", text: "", at: 3, findings: [
      { level: "Low" as const, title: "A cell starting with = could run as a formula", advice: "Quote it." },
      { level: "Low" as const, title: "Logs name the file", advice: "Log the count." },
    ] };
    const withSec = { ...r, log: [...r.log.slice(0, -2), sec, ...r.log.slice(-2)] };
    expect(g2View(withSec).notes).toEqual(["A cell starting with = could run as a formula", "Logs name the file"]);
  });
});
