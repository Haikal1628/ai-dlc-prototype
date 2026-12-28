import { describe, expect, it } from "vitest";
import { viewerFor, type Project } from "./members";
import { blockReason, blockText, decisionProblem, withBaseline, withReviewSha, type Viewer } from "./run";
import { golden } from "./block-fixtures.test-util";

/**
 * The English block and viewer sentences, byte for byte (design ruling on W1: blockCode must not change them). Written
 * against the code before the codes existed; every sentence the functions can produce has one case here. The site shows them in
 * English, so they say "request", never "run" (PRD 12.9, 28 Dec 2026).
 */
const T = 1_800_000_000_000;
const v = (person: string, role: Viewer["role"]): Viewer => ({ person, role });
const project: Project = { delegations: [], members: [{ person: "Obi", roles: ["Observer"] }, { person: "Dimas", roles: ["Approver"] }] };

describe("block sentences, byte for byte", () => {
  const g = golden();
  const cases: [string, string | null, string][] = [
    ["not at g1", blockReason(v("Ana", "Owner"), g.fresh, "g1"), "This request is not waiting for plan approval."],
    ["not at g2", blockReason(v("Dimas", "Approver"), g.fresh, "g2"), "This request is not waiting for final approval."],
    ["not at answer", blockReason(v("Ana", "Owner"), g.fresh, "answer"), "This request has no open question."],
    ["not parked", blockReason(v("Ana", "Owner"), g.fresh, "parked"), "This request is not paused."],
    ["already decided", blockReason(v("Sari", "Owner"), g.verified, "g1"), "Already decided by Ana, at 08:00 UTC."],
    ["applying", blockReason(v("Sari", "Approver"), g.applying, "g2"), "A decision on this request is being applied. Wait for it to finish."],
    ["g1 role", blockReason(v("Dimas", "Approver"), g.atG1, "g1"), "Plan approval is decided by an Owner. You are viewing as Approver."],
    ["answer role", blockReason(v("Dimas", "Approver"), g.asked, "answer"), "Questions are answered by the requester, an Owner or an Admin. You are viewing as Approver."],
    // PRD 0.78: a G2 role refusal and the three separation-of-duties refusals are no longer produced; their sentences
    // still word an old answer, so blockText keeps them byte for byte.
    ["g2 role", blockText({ code: "wrongRole", d: "g2", need: "Approver", have: "Owner" }), "Final approval is decided by an Approver. You are viewing as Owner."],
    ["parked role", blockReason(v("Dimas", "Approver"), g.parked, "parked"), "This paused request is decided by an Admin. You are viewing as Approver."],
    ["requested", blockText({ code: "requestedRun" }), "You sent this request, so its final approval must come from another Approver (separation of duties)."],
    ["decided g1", blockText({ code: "decidedG1" }), "You approved the plan of this request, so its final approval must come from someone else (separation of duties)."],
    ["directed", blockText({ code: "directedCode" }), "You directed the code on this request, so its final approval must come from someone else (separation of duties)."],
    ["reason", decisionProblem(v("Eko", "Approver"), g.verified, "g2", "reject", ""), "A reason is required to reject."],
    ["baseline", decisionProblem(v("Ana", "Owner"), withBaseline(g.atG1, "v2"), "g1", "approve", "", "v1"), "The plan changed (now v2). Read the new version, then decide."],
    ["commit", decisionProblem(v("Eko", "Approver"), withReviewSha(g.verified, "abcdef1234567"), "g2", "approve", "", "1111111"), "The commit changed (now abcdef1). Read the new evidence, then decide."],
    ["recorded", blockText({ code: "recorded" }), "A recorded request is read-only."],
    ["not member", viewerFor(project, "Zed", "g1", g.atG1, T) as string, "Zed is not a member of this project."],
    ["cannot request", viewerFor(project, "Obi", "request", g.atG1, T) as string, "Obi cannot send a request: it needs a Requester, an Owner or an Admin."],
    ["needs role", viewerFor(project, "Dimas", "g1", g.atG1, T) as string, "Dimas cannot decide the plan approval: it is decided by the requester, a Product Owner or an Admin."],
    ["needs role answer", viewerFor(project, "Dimas", "answer", { ...g.asked, escalated: true }, T) as string, "Dimas cannot decide this question: it is decided by the requester, a Product Owner or an Admin."],
    ["needs role escalated", viewerFor(project, "Obi", "parked", { ...g.parked, parkCause: "g1Timeout", escalated: true }, T) as string, "Obi cannot decide this paused request: it needs an Owner or, once escalated, the project Admin."],
    ["needs role kill", viewerFor(project, "Dimas", "kill", g.atG1, T) as string, "Dimas cannot decide the kill switch: it needs an Admin."],
  ];
  it.each(cases)("%s", (_, got, want) => expect(got).toBe(want));
});

