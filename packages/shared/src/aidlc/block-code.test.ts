import { describe, expect, it } from "vitest";
import { viewerCode, type Project } from "./members";
import { BLOCK_CODES, blockCode, blockText, decisionCode, type BlockCode, type Viewer } from "./run";
import { golden } from "./block-fixtures.test-util";

/** Block reasons as codes (design ruling, W1): the web words them in the viewer's language, the API keeps the English. */
const T = 1_800_000_000_000;
const v = (person: string, role: Viewer["role"]): Viewer => ({ person, role });
const project: Project = { delegations: [], members: [{ person: "Obi", roles: ["Observer"] }, { person: "Dimas", roles: ["Approver"] }] };

describe("block codes", () => {
  const g = golden();
  const cases: [BlockCode | null, BlockCode][] = [
    [blockCode(v("Ana", "Owner"), g.fresh, "g1"), { code: "notAt", d: "g1" }],
    [blockCode(v("Sari", "Owner"), g.verified, "g1"), { code: "alreadyDecided", person: "Ana", at: T }],
    [blockCode(v("Sari", "Approver"), g.applying, "g2"), { code: "applying" }],
    // the API gives this one (a recorded run is read-only, aidlc service), not a run rule
    [{ code: "recorded" }, { code: "recorded" }],
    [blockCode(v("Dimas", "Approver"), g.atG1, "g1"), { code: "wrongRole", d: "g1", need: "Owner", have: "Approver" }],
    [decisionCode(v("Eko", "Approver"), g.verified, "g2", "reject", ""), { code: "reasonRequired" }],
    [decisionCode(v("Eko", "Approver"), { ...g.verified, untried: { kind: "flutter", missing: ["Flutter"] } }, "g2", "approve", ""), { code: "untriedUnread" }],
    [decisionCode(v("Ana", "Owner"), { ...g.atG1, baselineVersion: "v2" }, "g1", "approve", "", "v1"), { code: "baselineChanged", version: "v2" }],
    [decisionCode(v("Eko", "Approver"), { ...g.verified, reviewSha: "abcdef1234567" }, "g2", "approve", "", "1111111"), { code: "commitChanged", sha: "abcdef1" }],
    [viewerCode(project, "Zed", "g1", g.atG1, T) as BlockCode, { code: "notMember" }],
    [viewerCode(project, "Obi", "request", g.atG1, T) as BlockCode, { code: "cannotRequest" }],
    [viewerCode(project, "Dimas", "g1", g.atG1, T) as BlockCode, { code: "needsRole", act: "g1", role: "Owner", escalated: false }],
  ];
  it("each rule gives its code with the parameters the words need", () => {
    for (const [got, want] of cases) expect(got).toEqual(want);
  });
  // Retired by PRD 0.78 (separation of duties removed): kept in BLOCK_CODES and the API contract so an old answer still
  // reads, never produced by a rule.
  const RETIRED = ["requestedRun", "decidedG1", "directedCode"];
  it("every code is reachable (BLOCK_CODES lists exactly the codes the rules give, plus the retired ones)", () => {
    // notLatestRelease is the API's (apps/api aidlc service.ts): only it sees which of the project's releases is live.
    // killSwitchOn, productionBusy and newerLive too: the project's kill switch and its other runs.
    expect(new Set([...cases.map(([, w]) => w.code), ...RETIRED, "notLatestRelease", "killSwitchOn", "productionBusy", "newerLive"])).toEqual(new Set(BLOCK_CODES));
  });
  it("blockText is the English sentence; a viewer code names the person it was asked for", () => {
    expect(blockText({ code: "alreadyDecided", person: "Ana", at: T })).toBe("Already decided by Ana, at 08:00 UTC.");
    expect(blockText({ code: "notMember" }, "Zed")).toBe("Zed is not a member of this project.");
    expect(blockText({ code: "notLatestRelease", run: 4 })).toBe("Only the latest release can be rolled back: request 4 is live now.");
    expect(blockText({ code: "productionBusy", run: 6 })).toBe("Production is being changed by request 6: release once it has finished.");
    expect(blockCode(v("Ana", "Approver"), g.atG1, "g1")).toEqual({ code: "wrongRole", d: "g1", need: "Owner", have: "Approver" });
    expect(blockCode(v("Ana", "Owner"), g.atG1, "g1")).toBeNull();
  });
  it("PRD 0.78: the requester, the G1 decider and the code director may decide G2", () => {
    for (const person of ["Rina", "Ana", "Owen"]) expect(blockCode(v(person, "Approver"), g.verified, "g2")).toBeNull();
  });
});
