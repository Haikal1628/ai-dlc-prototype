import { describe, expect, it } from "vitest";
import { isSpacePermission, PERMISSIONS } from "../permissions";
import { projectRoleKey, withProjectRole, AIDLC_ROLE_PERMS, AIDLC_SPACE_ROLES, projectFrom, projectRolesOf } from "./space-roles";
import { projectProblem } from "./members";

/**
 * DEC-066, Q17 (PRD 4.3, 1.18): a project's roles are two space roles, Product Owner and Member; the app's Admin is a
 * global role, not a space role. A Member's two permissions live beside their row (aidlc_member_flags).
 */
describe("aidlc space roles", () => {
  it("the two project roles are aidlc_owner and aidlc_member", () => {
    expect(AIDLC_SPACE_ROLES).toEqual({ aidlc_owner: "Owner", aidlc_member: "Member" });
  });
  it("only aidlc_* roles give project roles: a space admin, maker or checker gets none from that alone", () => {
    expect(projectRolesOf(["aidlc_owner", "aidlc_member", "maker"])).toEqual(["Owner", "Member"]);
    expect(projectRolesOf(["space_admin", "maker", "checker", "viewer"])).toEqual([]);
  });
  it("a project is built from the space's members and a Member's two permissions (absent means on)", () => {
    const p = projectFrom([
      { userId: "u1", roles: ["aidlc_owner"] },
      { userId: "u2", roles: ["aidlc_member"], canRequest: false, canApproveOwn: false },
      { userId: "u3", roles: ["aidlc_member"] },
      { userId: "u4", roles: ["checker"] },
    ]);
    expect(p).toEqual({ delegations: [], members: [
      { person: "u1", roles: ["Owner"] },
      { person: "u2", roles: ["Member"], canRequest: false, canApproveOwn: false },
      { person: "u3", roles: ["Member"] },
    ] });
    expect(projectProblem(p)).toBeNull();
  });
  it("the Product Owner views, manages the project and its members, stops its AI and changes its parts; a Member views", () => {
    expect(PERMISSIONS).toEqual(expect.arrayContaining(["aidlc.view", "aidlc.manage", "aidlc.kill"]));
    expect(isSpacePermission("aidlc.kill")).toBe(true);
    expect(isSpacePermission("aidlc.parts")).toBe(true);
    expect(isSpacePermission("aidlc.view")).toBe(true);
    expect(AIDLC_ROLE_PERMS).toEqual({ aidlc_owner: ["aidlc.view", "aidlc.manage", "aidlc.kill", "aidlc.parts", "member.manage"], aidlc_member: ["aidlc.view"] });
  });
});

describe("one project role per member (the Members dialogs)", () => {
  it("reads the higher role, and setting one keeps the roles of other modules", () => {
    expect(projectRoleKey(["aidlc_member", "aidlc_owner"])).toBe("aidlc_owner");
    expect(projectRoleKey(["space_admin"])).toBeNull();
    expect(withProjectRole(["space_admin", "aidlc_owner", "aidlc_member"], "aidlc_member")).toEqual(["space_admin", "aidlc_member"]);
    expect(withProjectRole(["space_admin"], "aidlc_owner")).toEqual(["space_admin", "aidlc_owner"]);
  });
});
