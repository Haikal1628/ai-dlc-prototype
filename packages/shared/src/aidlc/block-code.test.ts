import { describe, expect, it } from "vitest";
import { viewerCode, type Project } from "./members";
import { BLOCK_CODES, blockCode, blockText, decisionCode, decideG2, type BlockCode, type Viewer } from "./run";
import { golden } from "./block-fixtures.test-util";

/** Block reasons as codes (design ruling, W1): the web words them in the viewer's language, the API keeps the English. */
const T = 1_800_000_000_000;
const v = (person: string, role: Viewer["role"]): Viewer => ({ person, role });
const project: Project = { highRiskApprovals: 2, delegations: [], members: [{ person: "Obi", roles: ["Observer"] }, { person: "Dimas", roles: ["Approver"] }] };

describe("block codes", () => {
  const g = golden();
  const high = { ...g.verified, triage: { ...g.verified.triage!, risk: "High" as const }, g2Approvals: [] };
  const cases: [BlockCode | null, BlockCode][] = [
    [blockCode(v("Ana", "Owner"), g.fresh, "g1"), { code: "notAt", d: "g1" }],
    [blockCode(v("Sari", "Owner"), g.verified, "g1"), { code: "alreadyDecided", person: "Ana", at: T }],
    [blockCode(v("Sari", "Approver"), g.applying, "g2"), { code: "applying" }],
    // the API gives this one (a recorded run is read-only, aidlc service), not a run rule
    [{ code: "recorded" }, { code: "recorded" }],
    [blockCode(v("Dimas", "Approver"), g.atG1, "g1"), { code: "wrongRole", d: "g1", need: "Owner", have: "Approver" }],
    [blockCode(v("Rina", "Approver"), g.verified, "g2"), { code: "requestedRun" }],
    [blockCode(v("Ana", "Approver"), g.verified, "g2"), { code: "decidedG1" }],
    [blockCode(v("Owen", "Approver"), g.verified, "g2"), { code: "directedCode" }],
    [blockCode(v("Dimas", "Approver"), decideG2(high, v("Dimas", "Approver"), "approve", "ok", T)!, "g2"), { code: "alreadyApproved" }],
    [decisionCode(v("Eko", "Approver"), g.verified, "g2", "reject", ""), { code: "reasonRequired" }],
    [decisionCode(v("Ana", "Owner"), { ...g.atG1, baselineVersion: "v2" }, "g1", "approve", "", "v1"), { code: "baselineChanged", version: "v2" }],
    [decisionCode(v("Eko", "Approver"), { ...g.verified, reviewSha: "abcdef1234567" }, "g2", "approve", "", "1111111"), { code: "commitChanged", sha: "abcdef1" }],
    [viewerCode(project, "Zed", "g1", g.atG1, T) as BlockCode, { code: "notMember" }],
    [viewerCode(project, "Obi", "request", g.atG1, T) as BlockCode, { code: "cannotRequest" }],
    [viewerCode(project, "Dimas", "g1", g.atG1, T) as BlockCode, { code: "needsRole", act: "g1", role: "Owner", escalated: false }],
  ];
  it("each rule gives its code with the parameters the words need", () => {
    for (const [got, want] of cases) expect(got).toEqual(want);
  });
  it("every code is reachable (BLOCK_CODES lists exactly the codes the rules give)", () => {
    expect(new Set(cases.map(([, w]) => w.code))).toEqual(new Set(BLOCK_CODES));
  });
  it("blockText is the English sentence; a viewer code names the person it was asked for", () => {
    expect(blockText({ code: "alreadyDecided", person: "Ana", at: T })).toBe("Already decided by Ana, at 08:00 UTC.");
    expect(blockText({ code: "notMember" }, "Zed")).toBe("Zed is not a member of this project.");
    expect(blockCode(v("Ana", "Approver"), g.atG1, "g1")).toEqual({ code: "wrongRole", d: "g1", need: "Owner", have: "Approver" });
    expect(blockCode(v("Ana", "Owner"), g.atG1, "g1")).toBeNull();
  });
});
