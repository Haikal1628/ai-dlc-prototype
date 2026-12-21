import { describe, expect, it } from "vitest";
import { POLICY, blockCode, decideG2, decisionProblem, type Policy, type Viewer } from "./run";
import { golden } from "./block-fixtures.test-util";

/**
 * `soloDeveloper` (owner's ruling, 2026-12-17) waived separation of duties for a one-developer project. PRD 0.78 removed
 * separation of duties for every project, so the flag is an accepted no-op: an old `.aidlc/project.json` still loads, and
 * a run decides exactly as it would without it.
 */
const T = 1_800_000_000_000;
const v = (person: string, role: Viewer["role"]): Viewer => ({ person, role });
const SOLO: Policy = { ...POLICY, version: `${POLICY.version}+solo`, soloDeveloper: true };

describe("soloDeveloper after PRD 0.78: an accepted no-op", () => {
  const g = golden(); // Rina requested, Ana decided G1, Owen directed the code

  it("the requester, the G1 decider and the code director may decide G2 with or without it", () => {
    for (const p of ["Rina", "Ana", "Owen"]) {
      expect(blockCode(v(p, "Approver"), g.verified, "g2")).toBeNull();
      expect(blockCode(v(p, "Approver"), g.verified, "g2", SOLO)).toBeNull();
    }
  });

  it("the G2 approval reads the same with or without it, and never mentions a waiver", () => {
    const off = decideG2(g.verified, v("Rina", "Approver"), "approve", "Evidence read", T)!;
    const on = decideG2(g.verified, v("Rina", "Approver"), "approve", "Evidence read", T, SOLO)!;
    expect(on.applying).toMatchObject({ kind: "merge", by: "Rina" });
    expect(on.log.at(-1)!.text).toBe(off.log.at(-1)!.text);
    expect(on.log.at(-1)!.text).not.toMatch(/solo developer|waived|separation of duties/i);
  });

  it("the other rules still hold", () => {
    expect(decisionProblem(v("Rina", "Approver"), g.verified, "g2", "reject", "", undefined, SOLO)).toBe("A reason is required to reject.");
    expect(decideG2(g.atG1, v("Rina", "Approver"), "approve", "ok", T, SOLO)).toBeNull();
  });
});
