import { describe, expect, it } from "vitest";
import { projectGap, projectProblem, rolesAt, viewerFor, type Project } from "./members";
import { decideG1, gateTimeout, intakeDone, newRun, planReady, triaged } from "./run";

const T = 1_800_000_000_000, H = 3_600_000;
const project = (over: Partial<Project> = {}): Project => ({
  members: [
    { person: "Rina", roles: ["Requester", "Owner"] },
    { person: "Dimas", roles: ["Approver"] },
    { person: "Eko", roles: ["Approver"] },
    { person: "Sari", roles: ["Admin"] },
    { person: "Lia", roles: ["Observer"] },
  ],
  delegations: [],
  ...over,
});
const atG1 = () => planReady(triaged(intakeDone(newRun({ id: 1, title: "Export monthly report to CSV", text: "Admins download it as CSV.", requester: "Rina", at: T }), T), T), T, { cost: 0, ms: 1 });

describe("project members (PRD 4.3)", () => {
  it("a project is active only with at least one Owner and two Approvers", () => {
    expect(projectProblem(project())).toBeNull();
    expect(projectProblem(project({ members: [{ person: "Rina", roles: ["Owner"] }, { person: "Dimas", roles: ["Approver"] }] }))).toMatch(/two Approvers/);
    expect(projectProblem(project({ members: [{ person: "Dimas", roles: ["Approver"] }, { person: "Eko", roles: ["Approver"] }] }))).toMatch(/one Owner/);
  });
  it("projectGap says the same rule as a code with the counts", () => {
    expect(projectGap(project())).toBeNull();
    expect(projectGap(project({ members: [{ person: "Rina", roles: ["Owner"] }, { person: "Dimas", roles: ["Approver"] }] }))).toEqual({ code: "approvers", owners: 1, approvers: 1 });
    expect(projectGap(project({ members: [{ person: "Dimas", roles: ["Approver"] }] }))).toEqual({ code: "owner", owners: 0, approvers: 1 });
  });

  it("a delegation lends a role for its period only, and cannot be passed on", () => {
    const p = project({ delegations: [{ from: "Dimas", to: "Lia", role: "Approver", start: T, end: T + 24 * H }, { from: "Lia", to: "Budi", role: "Approver", start: T, end: T + 24 * H }] });
    expect(rolesAt(p, "Lia", T + H)).toContain("Approver");
    expect(rolesAt(p, "Lia", T + 25 * H)).not.toContain("Approver");
    expect(rolesAt(p, "Budi", T + H)).not.toContain("Approver");
    expect(rolesAt(project({ delegations: [{ from: "Rina", to: "Lia", role: "Approver", start: T, end: T + H }] }), "Lia", T)).not.toContain("Approver");
  });

  it("viewerFor picks the role a person decides with, or says why they cannot", () => {
    const g1 = atG1();
    expect(viewerFor(project(), "Rina", "g1", g1, T)).toEqual({ person: "Rina", role: "Owner" });
    expect(viewerFor(project(), "Lia", "g1", g1, T)).toMatch(/Lia cannot decide G1/);
    expect(viewerFor(project(), "Sari", "g1", g1, T)).toMatch(/Sari cannot decide G1/);
    expect(viewerFor(project(), "Sari", "g1", gateTimeout(g1, T), T)).toEqual({ person: "Sari", role: "Admin" });
    expect(viewerFor(project(), "Nobody", "g1", g1, T)).toMatch(/not a member/);
    const decided = decideG1(g1, { person: "Rina", role: "Owner" }, "approve", "", T)!;
    expect(viewerFor(project(), "Dimas", "g2", decided, T)).toEqual({ person: "Dimas", role: "Approver" });
    expect(viewerFor(project(), "Sari", "kill", decided, T)).toEqual({ person: "Sari", role: "Admin" });
    expect(viewerFor(project(), "Rina", "request", decided, T)).toEqual({ person: "Rina", role: "Owner" });
    expect(viewerFor(project(), "Dimas", "request", decided, T)).toMatch(/Requester or an Owner/);
  });
});
