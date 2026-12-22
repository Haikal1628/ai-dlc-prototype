import { describe, expect, it } from "vitest";
import { decidesOwn, projectProblem, viewerCode, type Project } from "./members";
import { buildReady, ciResult, decideG1, effectApplied, intakeDone, newRun, planReady, qaResult, triaged, waitingOn, withBaseline } from "./run";

/**
 * Q17, the three final roles (PRD 4.3, decision 31 revised, approval rule 1.09): Admin (the app's, given to the rules by
 * the API as a member with "Admin"), Product Owner ("Owner") and Member per project. A Member's two permissions (PRD
 * 1.18), both on unless a Product Owner or the app Admin turns them off: canRequest and canApproveOwn.
 */
const T = 1_800_000_000_000;
const team: Project = {
  members: [
    { person: "Owen", roles: ["Owner"] },
    { person: "Rina", roles: ["Member"] },
    { person: "Dimas", roles: ["Member"] },
    { person: "Obi", roles: ["Member"], canRequest: false },
    { person: "Eko", roles: ["Member"], canApproveOwn: false },
    { person: "Ana", roles: ["Admin"] },
  ],
  delegations: [],
};
const run = (requester: string) => newRun({ id: 1, title: "Show the due date", text: "On each task card.", requester, at: T });
const atG1 = (by: string) => planReady(triaged(intakeDone(run(by), T), T), T, { cost: 0, ms: 1 });
const atG2 = (by: string) => qaResult(ciResult(buildReady(atG1(by), T, { cost: 0, ms: 1 }), true, T, 1), "PASS", T, { cost: 0, ms: 1 });

describe("Q17: Admin, Product Owner, Member", () => {
  it("a Member sends requests; a Member without canRequest does not; PO and Admin do", () => {
    for (const p of ["Rina", "Owen", "Ana"]) expect(viewerCode(team, p, "request", run(p), T)).not.toHaveProperty("code");
    expect(viewerCode(team, "Obi", "request", run("Obi"), T)).toEqual({ code: "cannotRequest" });
  });
  it("a Member decides their own G1 and G2, never someone else's", () => {
    expect(viewerCode(team, "Rina", "g1", atG1("Rina"), T)).toEqual({ person: "Rina", role: "Owner" });
    expect(viewerCode(team, "Rina", "g2", atG2("Rina"), T)).toEqual({ person: "Rina", role: "Approver" });
    expect(viewerCode(team, "Dimas", "g1", atG1("Rina"), T)).toMatchObject({ code: "needsRole" });
    expect(viewerCode(team, "Dimas", "g2", atG2("Rina"), T)).toMatchObject({ code: "needsRole" });
  });
  it("a Member without canApproveOwn decides none of their own requests; the PO and the app Admin decide them; they still send requests", () => {
    expect(viewerCode(team, "Eko", "g1", atG1("Eko"), T)).toMatchObject({ code: "needsRole" });
    expect(viewerCode(team, "Eko", "g2", atG2("Eko"), T)).toMatchObject({ code: "needsRole" });
    expect(viewerCode(team, "Owen", "g1", atG1("Eko"), T)).not.toHaveProperty("code");
    expect(viewerCode(team, "Ana", "g2", atG2("Eko"), T)).not.toHaveProperty("code");
    expect(viewerCode(team, "Eko", "request", run("Eko"), T)).not.toHaveProperty("code");
  });
  it("decidesOwn, New request's Who decides (PRD 1.18): a Member unless canApproveOwn is off; the PO and the Admin always; no role, no", () => {
    expect(["Owen", "Rina", "Obi", "Ana"].map((p) => decidesOwn(team, p, T))).toEqual([true, true, true, true]);
    expect(decidesOwn(team, "Eko", T)).toBe(false);
    expect(decidesOwn(team, "Nobody", T)).toBe(false);
  });
  it("without canApproveOwn the release (G3) and a rollback of their own request are the PO's and the app Admin's too (PRD 1.18)", () => {
    for (const act of ["g3", "rollback"] as const) {
      expect(viewerCode(team, "Eko", act, atG2("Eko"), T)).toMatchObject({ code: "needsRole" });
      expect(viewerCode(team, "Rina", act, atG2("Rina"), T)).toEqual({ person: "Rina", role: "Owner" });
      expect(viewerCode(team, "Owen", act, atG2("Eko"), T)).not.toHaveProperty("code");
      expect(viewerCode(team, "Ana", act, atG2("Eko"), T)).not.toHaveProperty("code");
    }
  });
  it("neither permission lets a Member decide someone else's request", () => {
    expect(viewerCode(team, "Obi", "g1", atG1("Rina"), T)).toMatchObject({ code: "needsRole" });
    expect(viewerCode(team, "Eko", "g2", atG2("Rina"), T)).toMatchObject({ code: "needsRole" });
  });
  it("the Product Owner and the app Admin decide anyone's G1 and G2 (fallback)", () => {
    for (const p of ["Owen", "Ana"]) {
      expect(viewerCode(team, p, "g1", atG1("Rina"), T)).not.toHaveProperty("code");
      expect(viewerCode(team, p, "g2", atG2("Rina"), T)).not.toHaveProperty("code");
    }
  });
  it("a run parked for the old Approver seat (the CI limit) is decided by the Product Owner and the app Admin, not a Member", () => {
    let r = decideG1(withBaseline(atG1("Rina"), "a".repeat(64)), { person: "Owen", role: "Owner" }, "approve", "", T)!;
    r = effectApplied(r, { kind: "lock", sha: "d".repeat(40) }, T);
    r = ciResult(buildReady(r, T, { cost: 0, ms: 1 }), false, T, 1);
    r = ciResult(buildReady(r, T, { cost: 0, ms: 1 }), false, T, 1);
    expect([r.stage, waitingOn(r)]).toEqual(["parked", "Approver"]);
    expect(viewerCode(team, "Owen", "parked", r, T)).not.toHaveProperty("code");
    expect(viewerCode(team, "Ana", "parked", r, T)).not.toHaveProperty("code");
    expect(viewerCode(team, "Dimas", "parked", r, T)).toMatchObject({ code: "needsRole" });
  });
  it("someone with no role in the project decides nothing (FR-UI-03: a Superadmin without a project role included)", () => {
    expect(viewerCode(team, "Root", "g1", atG1("Rina"), T)).toEqual({ code: "notMember" });
    expect(viewerCode(team, "Root", "request", run("Root"), T)).toEqual({ code: "notMember" });
  });
  it("a project with Members only needs a Product Owner; an Admin alone does not make one", () => {
    expect(projectProblem(team)).toBeNull();
    expect(projectProblem({ members: [{ person: "Rina", roles: ["Member"] }, { person: "Ana", roles: ["Admin"] }], delegations: [] })).toMatch(/one Owner/);
  });
});
