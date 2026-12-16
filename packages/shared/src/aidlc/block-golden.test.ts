import { describe, expect, it } from "vitest";
import { viewerFor, type Project } from "./members";
import { blockReason, blockText, decideG2, decisionProblem, withBaseline, withReviewSha, type RunState, type Viewer } from "./run";
import { golden } from "./block-fixtures.test-util";

/**
 * The English block and viewer sentences, byte for byte (design ruling on W1: blockCode must not change them). Written
 * against the code before the codes existed; every sentence the functions can produce has one case here.
 */
const T = 1_800_000_000_000;
const v = (person: string, role: Viewer["role"]): Viewer => ({ person, role });
const project: Project = { highRiskApprovals: 2, delegations: [], members: [{ person: "Obi", roles: ["Observer"] }, { person: "Dimas", roles: ["Approver"] }] };

describe("block sentences, byte for byte", () => {
  const g = golden();
  const cases: [string, string | null, string][] = [
    ["not at g1", blockReason(v("Ana", "Owner"), g.fresh, "g1"), "This run is not waiting for G1."],
    ["not at g2", blockReason(v("Dimas", "Approver"), g.fresh, "g2"), "This run is not waiting for G2."],
    ["not at answer", blockReason(v("Ana", "Owner"), g.fresh, "answer"), "This run has no open question."],
    ["not parked", blockReason(v("Ana", "Owner"), g.fresh, "parked"), "This run is not parked."],
    ["already decided", blockReason(v("Sari", "Owner"), g.verified, "g1"), "Already decided by Ana, at 08:00 UTC."],
    ["applying", blockReason(v("Sari", "Approver"), g.applying, "g2"), "A decision on this run is being applied. Wait for it to finish."],
    ["g1 role", blockReason(v("Dimas", "Approver"), g.atG1, "g1"), "G1 is decided by an Owner. You are viewing as Approver."],
    ["answer role", blockReason(v("Dimas", "Approver"), g.asked, "answer"), "Questions are answered by an Owner. You are viewing as Approver."],
    ["g2 role", blockReason(v("Ana", "Owner"), g.verified, "g2"), "G2 is decided by an Approver. You are viewing as Owner."],
    ["parked role", blockReason(v("Dimas", "Approver"), g.parked, "parked"), "This parked run is decided by an Admin. You are viewing as Approver."],
    ["requested", blockReason(v("Rina", "Approver"), g.verified, "g2"), "You requested this run, so G2 must be decided by another Approver (separation of duties)."],
    ["decided g1", blockReason(v("Ana", "Approver"), g.verified, "g2"), "You decided G1 on this run, so G2 must be decided by someone else (separation of duties)."],
    ["directed", blockReason(v("Owen", "Approver"), g.verified, "g2"), "You directed the code on this run, so G2 must be decided by someone else (separation of duties)."],
    ["approved", blockReason(v("Dimas", "Approver"), decideG2(withHigh(g.verified), v("Dimas", "Approver"), "approve", "ok", T)!, "g2"), "You already approved this commit; another Approver gives the next approval."],
    ["reason", decisionProblem(v("Eko", "Approver"), g.verified, "g2", "reject", ""), "A reason is required to reject."],
    ["baseline", decisionProblem(v("Ana", "Owner"), withBaseline(g.atG1, "v2"), "g1", "approve", "", "v1"), "The Goal Baseline changed (now v2). Read the new version, then decide."],
    ["commit", decisionProblem(v("Eko", "Approver"), withReviewSha(g.verified, "abcdef1234567"), "g2", "approve", "", "1111111"), "The commit changed (now abcdef1). Read the new evidence, then decide."],
    ["recorded", blockText({ code: "recorded" }), "A recorded run is read-only."],
    ["not member", viewerFor(project, "Zed", "g1", g.atG1, T) as string, "Zed is not a member of this project."],
    ["cannot request", viewerFor(project, "Obi", "request", g.atG1, T) as string, "Obi cannot send a request: it needs a Requester or an Owner."],
    ["needs role", viewerFor(project, "Dimas", "g1", g.atG1, T) as string, "Dimas cannot decide G1: it needs an Owner."],
    ["needs role escalated", viewerFor(project, "Dimas", "answer", { ...g.asked, escalated: true }, T) as string, "Dimas cannot decide this question: it needs an Owner or, once escalated, the project Admin."],
    ["needs role kill", viewerFor(project, "Dimas", "kill", g.atG1, T) as string, "Dimas cannot decide the kill switch: it needs an Admin."],
  ];
  it.each(cases)("%s", (_, got, want) => expect(got).toBe(want));
});

function withHigh(r: RunState): RunState { return { ...r, triage: { ...r.triage!, risk: "High" }, g2Approvals: [] }; }
