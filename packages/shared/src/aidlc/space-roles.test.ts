import { describe, expect, it } from "vitest";
import { isSpacePermission, PERMISSIONS } from "../permissions";
import { AIDLC_ROLE_PERMS, AIDLC_SPACE_ROLES, projectFrom, projectRolesOf } from "./space-roles";
import { projectProblem } from "./members";

/** DEC-066: the PRD's project roles come from dedicated space roles; the global permissions are aidlc.view and aidlc.manage. */
describe("aidlc space roles", () => {
  it("each PRD project role has its own space role key", () => {
    expect(AIDLC_SPACE_ROLES).toEqual({ aidlc_requester: "Requester", aidlc_owner: "Owner", aidlc_approver: "Approver", aidlc_admin: "Admin", aidlc_observer: "Observer" });
  });
  it("only aidlc_* roles give PRD roles: a space admin, maker or checker gets none from that alone", () => {
    expect(projectRolesOf(["aidlc_owner", "aidlc_approver", "maker"])).toEqual(["Owner", "Approver"]);
    expect(projectRolesOf(["space_admin", "maker", "checker", "viewer"])).toEqual([]);
  });
  it("a project is built from the space's members and the project's settings", () => {
    const p = projectFrom([
      { userId: "u1", roles: ["aidlc_owner"] },
      { userId: "u2", roles: ["aidlc_approver"] },
      { userId: "u3", roles: ["aidlc_approver", "aidlc_requester"] },
      { userId: "u4", roles: ["checker"] },
    ]);
    expect(p).toEqual({ delegations: [], members: [{ person: "u1", roles: ["Owner"] }, { person: "u2", roles: ["Approver"] }, { person: "u3", roles: ["Requester", "Approver"] }] });
    expect(projectProblem(p)).toBeNull();
  });
  it("aidlc is a space module: aidlc.view, aidlc.manage and aidlc.kill; every aidlc role views, only the Admin manages the project and its members (PRD 4.3), the Product Owner and Admin stop its AI (PRD 0.84)", () => {
    expect(PERMISSIONS).toEqual(expect.arrayContaining(["aidlc.view", "aidlc.manage", "aidlc.kill"]));
    expect(isSpacePermission("aidlc.kill")).toBe(true);
    expect(isSpacePermission("aidlc.parts")).toBe(true);
    expect(isSpacePermission("aidlc.view")).toBe(true);
    expect(AIDLC_ROLE_PERMS).toEqual({ aidlc_requester: ["aidlc.view"], aidlc_owner: ["aidlc.view", "aidlc.kill", "aidlc.parts"], aidlc_approver: ["aidlc.view"], aidlc_admin: ["aidlc.view", "aidlc.manage", "aidlc.kill", "aidlc.parts", "member.manage"], aidlc_observer: ["aidlc.view"] });
  });
});
