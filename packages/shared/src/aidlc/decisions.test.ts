import { describe, expect, it } from "vitest";
import {
  POLICY, answerQuestion, askQuestion, blockReason, buildReady, ciResult, decideG1, decideG2, decisionProblem, gateTimeout, intakeDone, newRun, planReady,
  qaResult, triaged, withBaseline, withReviewSha, type RunState, type Viewer,
} from "./run";

/** Multi-person decision rules of PRD §4.4 on the run itself (who may decide, how many, bound to what). */
const T = 1_800_000_000_000;
const M = { cost: 0.1, ms: 1000 };
const v = (person: string, role: Viewer["role"]): Viewer => ({ person, role });
const RINA_O = v("Rina", "Owner"), ANA_O = v("Ana", "Owner"), DIMAS = v("Dimas", "Approver"), EKO = v("Eko", "Approver"), SARI_ADMIN = v("Sari", "Admin");
const HIGH = { title: "Change the login rate limit", text: "Sign-in allows 5 attempts per minute instead of 10." };
const FULL = { title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV." };

const atG1 = (t = FULL) => planReady(triaged(intakeDone(newRun({ id: 1, ...t, requester: "Rina", at: T }), T), T), T, M);
function verified(t = FULL, g1By: Viewer = ANA_O): RunState {
  let r = decideG1(atG1(t), g1By, "approve", "", T)!;
  r = buildReady(r, T, M);
  r = ciResult(r, true, T, 500);
  return qaResult(r, "PASS", T, M);
}

describe("decisions: approvals, separation of duties, versions", () => {
  it("high risk needs two approvals from two different people; low risk needs one", () => {
    const r0 = verified(HIGH);
    expect(r0.triage?.risk).toBe("High");
    const r1 = decideG2(r0, DIMAS, "approve", "ok", T)!;
    expect(r1.stage).toBe("verified");
    expect(r1.log.at(-1)?.title).toBe("G2 approval 1 of 2");
    expect(blockReason(DIMAS, r1, "g2")).toMatch(/already approved/i);
    // The last approval leaves the merge to the worker (Option A): applying, not merged yet.
    expect(decideG2(r1, EKO, "approve", "ok", T)!.applying).toMatchObject({ kind: "merge", by: "Eko" });
    expect(decideG2(verified(), DIMAS, "approve", "ok", T)!.applying).toMatchObject({ kind: "merge", by: "Dimas" });
    expect(decideG2(verified(HIGH), DIMAS, "approve", "ok", T, { ...POLICY, highRiskApprovals: 1 })!.applying).toMatchObject({ kind: "merge" });
  });

  it("the requester, the G1 approver and anyone who directed the code are out of the G2 pool", () => {
    const r = verified(FULL, v("Ana", "Owner"));
    expect(blockReason(v("Rina", "Approver"), r, "g2")).toMatch(/requested this run/);
    expect(blockReason(v("Ana", "Approver"), r, "g2")).toMatch(/decided G1/);
    const q = { text: "Which column order?", options: ["A", "B"], blocking: true };
    let d = askQuestion(decideG1(atG1(), ANA_O, "approve", "", T)!, "Builder", q, T);
    d = answerQuestion(d, v("Budi", "Owner"), "A", T)!;
    d = qaResult(ciResult(buildReady(d, T, M), true, T, 500), "PASS", T, M);
    expect(blockReason(v("Budi", "Approver"), d, "g2")).toMatch(/directed the code/);
    const rework = decideG2(verified(), EKO, "rework", "Rename the column", T)!;
    const again = qaResult(ciResult(buildReady(rework, T, M), true, T, 500), "PASS", T, M);
    expect(blockReason(EKO, again, "g2")).toMatch(/directed the code/);
    expect(blockReason(DIMAS, again, "g2")).toBeNull();
  });

  it("the first decision wins: a second one is told who decided and when", () => {
    const done = decideG1(atG1(), RINA_O, "approve", "", T)!;
    expect(blockReason(ANA_O, done, "g1")).toMatch(/^Already decided by Rina, at \d\d:\d\d UTC\.$/);
  });

  it("a rejection needs a reason; one rejection stops the run", () => {
    expect(decisionProblem(RINA_O, atG1(), "g1", "reject", "  ")).toMatch(/reason is required/i);
    expect(decideG1(atG1(), RINA_O, "reject", "", T)).toBeNull();
    expect(decideG1(atG1(), RINA_O, "reject", "Out of scope", T)!.stage).toBe("rejected");
    const half = decideG2(verified(HIGH), DIMAS, "approve", "ok", T)!;
    expect(decideG2(half, EKO, "reject", "Leaks the limit in the error", T)!.stage).toBe("rejected");
  });

  it("G1 is bound to the Goal Baseline version and G2 to the commit; a change voids earlier approvals", () => {
    const g1 = withBaseline(atG1(), "gb-2");
    expect(decisionProblem(RINA_O, g1, "g1", "approve", "", "gb-1")).toMatch(/Goal Baseline changed/);
    expect(decideG1(g1, RINA_O, "approve", "", T, "gb-1")).toBeNull();
    expect(decideG1(g1, RINA_O, "approve", "", T, "gb-2")!.log.at(-1)?.version).toBe("gb-2");
    const r = withReviewSha(verified(HIGH), "abc1234");
    const one = decideG2(r, DIMAS, "approve", "ok", T, undefined, "abc1234")!;
    expect(decisionProblem(EKO, one, "g2", "approve", "", "0000000")).toMatch(/commit changed/);
    const moved = withReviewSha(one, "def5678");
    expect(moved.g2Approvals).toEqual([]);
    expect(moved.log.at(-1)?.title).toBe("G2 approvals void");
    expect(decideG2(moved, EKO, "approve", "ok", T, undefined, "def5678")!.stage).toBe("verified");
  });

  it("an escalated gate adds the project Admin to the pool, still under separation of duties", () => {
    const g1 = atG1();
    expect(blockReason(SARI_ADMIN, g1, "g1")).toMatch(/Owner/);
    expect(blockReason(SARI_ADMIN, gateTimeout(g1, T), "g1")).toBeNull();
    const r = gateTimeout(verified(), T);
    expect(blockReason(SARI_ADMIN, r, "g2")).toBeNull();
    expect(blockReason(v("Rina", "Admin"), r, "g2")).toMatch(/requested this run/);
  });

  it("an Admin decision through escalation says so in the log and names the original pool", () => {
    const g1 = decideG1(gateTimeout(atG1(), T), SARI_ADMIN, "approve", "Owner away", T)!;
    expect(g1.log.at(-1)).toMatchObject({ person: "Sari", actor: "Admin", title: "G1 approved", viaEscalation: true });
    expect(g1.log.at(-1)?.text).toMatch(/through escalation.*Owners/);
    const g2 = decideG2(gateTimeout(verified(), T), SARI_ADMIN, "approve", "ok", T)!;
    expect(g2.log.find((e) => e.title === "G2 approved")?.text).toMatch(/through escalation.*Approvers/);
    expect(decideG1(atG1(), RINA_O, "approve", "", T)!.log.at(-1)?.viaEscalation).toBeUndefined();
  });
});
