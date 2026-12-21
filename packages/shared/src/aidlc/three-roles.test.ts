import { describe, expect, it } from "vitest";
import { projectProblem, viewerCode, type Project } from "./members";
import { buildReady, ciResult, intakeDone, newRun, planReady, qaResult, triaged } from "./run";

/**
 * Q17, the three final roles (PRD 4.3, decision 31 revised, approval rule 1.09): Admin (the app's, given to the rules by
 * the API as a member with "Admin"), Product Owner ("Owner") and Member per project; "can't send requests" is a tick on
 * a Member, not a role.
 */
const T = 1_800_000_000_000;
const team: Project = {
  members: [
    { person: "Owen", roles: ["Owner"] },
    { person: "Rina", roles: ["Member"] },
    { person: "Dimas", roles: ["Member"] },
    { person: "Obi", roles: ["Member"], noRequests: true },
    { person: "Ana", roles: ["Admin"] },
  ],
  delegations: [],
};
const run = (requester: string) => newRun({ id: 1, title: "Show the due date", text: "On each task card.", requester, at: T });
const atG1 = (by: string) => planReady(triaged(intakeDone(run(by), T), T), T, { cost: 0, ms: 1 });
const atG2 = (by: string) => qaResult(ciResult(buildReady(atG1(by), T, { cost: 0, ms: 1 }), true, T, 1), "PASS", T, { cost: 0, ms: 1 });

describe("Q17: Admin, Product Owner, Member", () => {
  it("a Member sends requests; a Member ticked 'can't send requests' does not; PO and Admin do", () => {
    for (const p of ["Rina", "Owen", "Ana"]) expect(viewerCode(team, p, "request", run(p), T)).not.toHaveProperty("code");
    expect(viewerCode(team, "Obi", "request", run("Obi"), T)).toEqual({ code: "cannotRequest" });
  });
  it("a Member decides their own G1 and G2, never someone else's", () => {
    expect(viewerCode(team, "Rina", "g1", atG1("Rina"), T)).toEqual({ person: "Rina", role: "Owner" });
    expect(viewerCode(team, "Rina", "g2", atG2("Rina"), T)).toEqual({ person: "Rina", role: "Approver" });
    expect(viewerCode(team, "Dimas", "g1", atG1("Rina"), T)).toMatchObject({ code: "needsRole" });
    expect(viewerCode(team, "Dimas", "g2", atG2("Rina"), T)).toMatchObject({ code: "needsRole" });
  });
  it("the Product Owner and the app Admin decide anyone's G1 and G2 (fallback)", () => {
    for (const p of ["Owen", "Ana"]) {
      expect(viewerCode(team, p, "g1", atG1("Rina"), T)).not.toHaveProperty("code");
      expect(viewerCode(team, p, "g2", atG2("Rina"), T)).not.toHaveProperty("code");
    }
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
