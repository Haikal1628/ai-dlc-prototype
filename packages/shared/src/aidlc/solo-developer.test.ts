import { describe, expect, it } from "vitest";
import { POLICY, blockCode, decideG2, decisionProblem, separationCode, type Policy, type Viewer } from "./run";
import { golden } from "./block-fixtures.test-util";

/** A project with one developer (owner's ruling, 2026-12-17): the requester, who also decided G1, approves at G2. */
const T = 1_800_000_000_000;
const v = (person: string, role: Viewer["role"]): Viewer => ({ person, role });
const SOLO: Policy = { ...POLICY, version: `${POLICY.version}+solo`, soloDeveloper: true };

describe("solo developer: G2 separation of duties waived by the project's policy", () => {
  const g = golden(); // Rina requested, Ana decided G1, Owen directed the code

  it("off by default: the requester, the G1 decider and the code director are still refused", () => {
    expect(blockCode(v("Rina", "Approver"), g.verified, "g2")).toEqual({ code: "requestedRun" });
    expect(blockCode(v("Ana", "Approver"), g.verified, "g2")).toEqual({ code: "decidedG1" });
    expect(blockCode(v("Owen", "Approver"), g.verified, "g2")).toEqual({ code: "directedCode" });
    expect(decideG2(g.verified, v("Rina", "Approver"), "approve", "ok", T)).toBeNull();
  });

  it("on: none of the three refuses, so the one developer may approve their own run", () => {
    for (const p of ["Rina", "Ana", "Owen"]) {
      expect(separationCode(v(p, "Approver"), g.verified, SOLO)).toBeNull();
      expect(blockCode(v(p, "Approver"), g.verified, "g2", SOLO)).toBeNull();
    }
  });

  it("on: the approval merges and its log entry says separation of duties was waived", () => {
    const r = decideG2(g.verified, v("Rina", "Approver"), "approve", "Evidence read", T, SOLO)!;
    expect(r.applying).toMatchObject({ kind: "merge", by: "Rina" });
    const e = r.log.at(-1)!;
    expect(e).toMatchObject({ title: "G2 approved", person: "Rina" });
    expect(e.text).toContain("Solo developer: separation of duties waived by the project's policy.");
    expect(e.text).toContain('Reason: "Evidence read".');
  });

  it("on: a person who was never blocked gets no waiver note", () => {
    const r = decideG2(g.verified, v("Eko", "Approver"), "approve", "ok", T, SOLO)!;
    expect(r.log.at(-1)!.text).not.toContain("Solo developer");
  });

  it("on: roles and the other rules still hold", () => {
    expect(blockCode(v("Rina", "Owner"), g.verified, "g2", SOLO)).toEqual({ code: "wrongRole", d: "g2", need: "Approver", have: "Owner" });
    expect(decisionProblem(v("Rina", "Approver"), g.verified, "g2", "reject", "", undefined, SOLO)).toBe("A reason is required to reject.");
    expect(decideG2(g.atG1, v("Rina", "Approver"), "approve", "ok", T, SOLO)).toBeNull();
  });
});
