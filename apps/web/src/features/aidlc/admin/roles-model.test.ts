import { describe, expect, it } from "vitest";
import { maySendRequest, viewerCode } from "@starterkit/shared/aidlc/members";
import { blockCode } from "@starterkit/shared/aidlc/run";
import { AIDLC_ROLE_PERMS } from "@starterkit/shared/aidlc/space-roles";
import { APP_ADMIN_CAPS, isAppAdmin } from "@starterkit/shared/aidlc/app-admin";
import { MATRIX_ROWS, matrixCell, mayDecide, projectFor, roleMatrix, runAt } from "./roles-model";

/** The table design approved (F-B3, Roles tab), Admin / Product Owner / Member. */
const TABLE = {
  see: ["yes", "yes", "yes"],
  ask: ["yes", "yes", "whenAllowed"],
  plan: ["yes", "yes", "ownWhenAllowed"],
  final: ["yes", "yes", "ownWhenAllowed"],
  answer: ["yes", "yes", "own"],
  manage: ["yes", "yes", "no"],
  stopRequest: ["yes", "yes", "own"],
  stopOne: ["yes", "yes", "no"],
  stopAll: ["yes", "no", "no"],
  deadline: ["yes", "yes", "ownWhenAllowed"],
} as const;

describe("Who can do what (roles-model)", () => {
  it("every cell the rules give is the table's, in its order", () => {
    expect(roleMatrix().map((r) => r.row)).toEqual([...MATRIX_ROWS]);
    for (const { row, cells } of roleMatrix()) expect([cells.admin, cells.owner, cells.member], row).toEqual([...TABLE[row]]);
  });

  it("asking for a change: a Member with canRequest off can't send; on (or unset, a new Member) can; a PO and an Admin always", () => {
    expect(maySendRequest(projectFor("member", { canRequest: false }), "me", 0)).toBe(false);
    expect(maySendRequest(projectFor("member"), "me", 0)).toBe(true);
    expect(maySendRequest(projectFor("member", { canRequest: true }), "me", 0)).toBe(true);
    for (const role of ["owner", "admin"] as const) expect(maySendRequest(projectFor(role, { canRequest: false }), "me", 0), role).toBe(true);
    expect(matrixCell("ask", "member")).toBe("whenAllowed");
  });

  it("a Member decides G1 and G2 of their own request only while canApproveOwn is on, and never someone else's", () => {
    for (const gate of ["g1", "g2"] as const) {
      expect(mayDecide(projectFor("member"), gate, runAt(gate, "me")), gate).toBe(true);
      expect(mayDecide(projectFor("member", { canApproveOwn: false }), gate, runAt(gate, "me")), gate).toBe(false);
      expect(mayDecide(projectFor("member"), gate, runAt(gate, "other")), gate).toBe(false);
      expect(viewerCode(projectFor("member"), "me", gate, runAt(gate, "other"), 0)).toMatchObject({ code: "needsRole" });
    }
  });

  it("a Product Owner and an Admin decide anyone's G1 and G2", () => {
    for (const role of ["owner", "admin"] as const) for (const gate of ["g1", "g2"] as const) {
      expect(mayDecide(projectFor(role), gate, runAt(gate, "other")), `${role} ${gate}`).toBe(true);
    }
  });

  it("the AI's question (PRD 4.3, 7.3): the Product Owner and the Admin answer anyone's; a Member their own, whatever their permissions, never someone else's", () => {
    for (const late of [false, true]) {
      for (const role of ["owner", "admin"] as const) expect(mayDecide(projectFor(role), "answer", runAt("answer", "other", late)), `${role} ${late}`).toBe(true);
      expect(mayDecide(projectFor("member"), "answer", runAt("answer", "me", late))).toBe(true);
      expect(mayDecide(projectFor("member", { canApproveOwn: false }), "answer", runAt("answer", "me", late))).toBe(true);
      expect(mayDecide(projectFor("member"), "answer", runAt("answer", "other", late))).toBe(false);
    }
  });

  it("after a deadline passes the requester with canApproveOwn still decides their own G1 and G2; without it they don't", () => {
    for (const gate of ["g1", "g2"] as const) {
      const own = runAt(gate, "me", true);
      expect(mayDecide(projectFor("member"), gate, own), gate).toBe(true);
      expect(mayDecide(projectFor("member", { canApproveOwn: false }), gate, own), gate).toBe(false);
      expect(mayDecide(projectFor("member"), gate, runAt(gate, "other", true)), gate).toBe(false);
      // The Admin decides the escalated G1 as the Admin seat, so the log says it went through escalation.
      const v = viewerCode(projectFor("admin"), "me", gate, runAt(gate, "other", true), 0);
      expect("code" in v ? null : blockCode(v, runAt(gate, "other", true), gate)).toBeNull();
    }
    expect(matrixCell("deadline", "member")).toBe("ownWhenAllowed");
  });

  it("managing a project and stopping its AI: the Product Owner's space permissions, never a Member's; the Admin's APP_ADMIN_CAPS", () => {
    expect(AIDLC_ROLE_PERMS.aidlc_owner).toEqual(expect.arrayContaining(["aidlc.view", "aidlc.manage", "member.manage", "aidlc.kill"]));
    expect(AIDLC_ROLE_PERMS.aidlc_member).not.toContain("aidlc.manage");
    expect(AIDLC_ROLE_PERMS.aidlc_member).not.toContain("aidlc.kill");
    expect(APP_ADMIN_CAPS).toEqual(expect.arrayContaining(["aidlc.view", "aidlc.manage", "aidlc.members", "aidlc.kill"]));
  });

  it("the Admin column follows APP_ADMIN_CAPS: take one capability away and its row turns to no", () => {
    const without = (cap: string) => APP_ADMIN_CAPS.filter((c) => c !== cap);
    expect(matrixCell("see", "admin", without("aidlc.view"))).toBe("no");
    expect(matrixCell("manage", "admin", without("aidlc.manage"))).toBe("no");
    expect(matrixCell("manage", "admin", without("aidlc.members"))).toBe("no");
    expect(matrixCell("stopOne", "admin", without("aidlc.kill"))).toBe("no");
    for (const row of ["see", "manage", "stopOne"] as const) expect(matrixCell(row, "admin"), row).toBe("yes");
  });

  it("stopping all AI work and the ground rules: the app's Admin only (isAppAdmin, the global roles), never a project role", () => {
    expect(["Admin", "Superadmin"].map((r) => isAppAdmin([r]))).toEqual([true, true]);
    expect(isAppAdmin(["AI-DLC product owner", "AI-DLC member", "Viewer"])).toBe(false);
    expect((["admin", "owner", "member"] as const).map((r) => matrixCell("stopAll", r))).toEqual(["yes", "no", "no"]);
  });
});
