import { APP_ADMIN_CAPS, APP_ADMIN_ROLE, isAppAdmin } from "@starterkit/shared/aidlc/app-admin";
import { maySendRequest, type Project, type ProjectRole, viewerCode } from "@starterkit/shared/aidlc/members";
import { blockCode, newRun, type RunState } from "@starterkit/shared/aidlc/run";
import { AIDLC_ROLE_PERMS, type AidlcSpaceRole } from "@starterkit/shared/aidlc/space-roles";

/**
 * People and access / Roles (F-B3): "Who can do what" for the three roles, read only. Every cell is worked out from the
 * rules the API and the engine apply (members.ts, run.ts, space-roles.ts, app-admin.ts), never typed by hand, so the
 * page can't promise what the app refuses.
 */
export const MATRIX_ROLES = ["admin", "owner", "member"] as const;
export type MatrixRole = (typeof MATRIX_ROLES)[number];
export const MATRIX_ROWS = ["see", "ask", "plan", "final", "answer", "manage", "stopRequest", "stopOne", "stopAll", "deadline"] as const;
export type MatrixRow = (typeof MATRIX_ROWS)[number];
/** yes / no, on their own requests alone, or yes only while a Member's permission is on: sending requests, or deciding their own. */
export type MatrixCell = "yes" | "no" | "own" | "whenAllowed" | "ownWhenAllowed";

const ME = "me", OTHER = "other", AT = 0;
const PROJECT_ROLE: Record<MatrixRole, ProjectRole> = { admin: "Admin", owner: "Owner", member: "Member" };
const SPACE_ROLE: Record<Exclude<MatrixRole, "admin">, AidlcSpaceRole> = { owner: "aidlc_owner", member: "aidlc_member" };
/**
 * The column's global roles: the Admin column is the global role Admin; a project role gives none. (A Superadmin opens the
 * admin pages but holds no project capability without the role Admin: they decide through a project role.)
 */
const globalRoles = (role: MatrixRole): readonly string[] => (role === "admin" ? [APP_ADMIN_ROLE] : []);

/** A project where `me` holds the role (the API adds "Admin" for the app's Admin) beside a Product Owner, with a Member's two permissions. */
export function projectFor(role: MatrixRole, perms: { canRequest?: boolean; canApproveOwn?: boolean } = {}): Project {
  return { members: [{ person: ME, roles: [PROJECT_ROLE[role]], ...perms }, { person: OTHER, roles: ["Owner"] }], delegations: [] };
}

type Gate = "g1" | "g2" | "answer";
const STAGE = { g1: "g1", g2: "verified", answer: "needsInput" } as const;
/** A run waiting at `gate`, asked by `requester`; `escalated`: its deadline passed and it went to the Admin. */
export function runAt(gate: Gate, requester: string, escalated = false): RunState {
  return { ...newRun({ id: 1, title: "Change", text: "A change.", requester, at: AT }), stage: STAGE[gate], escalated };
}
/** Whether `me` may take this decision on the run now: who they are in the project (viewerCode), then the run's own rules (blockCode). */
export function mayDecide(p: Project, gate: Gate, r: RunState): boolean {
  const v = viewerCode(p, ME, gate, r, AT);
  return !("code" in v) && blockCode(v, r, gate) === null;
}

/** A decision row: yes on anyone's request; on their own only while "Can approve own requests" is on; else no. */
function decides(role: MatrixRole, gates: readonly Gate[], escalated: boolean): MatrixCell {
  const all = (p: Project, requester: string) => gates.every((g) => mayDecide(p, g, runAt(g, requester, escalated)));
  if (all(projectFor(role), OTHER)) return "yes";
  return all(projectFor(role), ME) && !all(projectFor(role, { canApproveOwn: false }), ME) ? "ownWhenAllowed" : "no";
}
/** What a sender may do on their own request whatever their two permissions (answer the AI, stop it), and others on anyone's. */
function ownOr(role: MatrixRole, may: (p: Project, requester: string) => boolean): MatrixCell {
  if (may(projectFor(role), OTHER)) return "yes";
  return may(projectFor(role, { canRequest: false, canApproveOwn: false }), ME) ? "own" : "no";
}
/** Space capabilities: the Admin's from APP_ADMIN_CAPS (every AI-DLC project), a project role's from AIDLC_ROLE_PERMS. */
const capsOf = (role: MatrixRole, adminCaps: readonly string[]): readonly string[] => (role === "admin" ? adminCaps : AIDLC_ROLE_PERMS[SPACE_ROLE[role]]);
/** Managing members: a Product Owner by member.manage, the Admin by aidlc.members (the two AI-DLC roles). */
const MANAGE: Record<MatrixRole, readonly string[]> = { admin: ["aidlc.manage", "aidlc.members"], owner: ["aidlc.manage", "member.manage"], member: ["aidlc.manage", "member.manage"] };
const yes = (b: boolean): MatrixCell => (b ? "yes" : "no");

/** The cell of one row and role; `adminCaps` is APP_ADMIN_CAPS (a parameter for the test that takes one away). */
export function matrixCell(row: MatrixRow, role: MatrixRole, adminCaps: readonly string[] = APP_ADMIN_CAPS): MatrixCell {
  const holds = (perms: readonly string[]) => perms.every((x) => capsOf(role, adminCaps).includes(x));
  switch (row) {
    case "see": return yes(holds(["aidlc.view"]));
    case "ask": {
      const on = maySendRequest(projectFor(role), ME, AT), off = maySendRequest(projectFor(role, { canRequest: false }), ME, AT);
      return on && off ? "yes" : on ? "whenAllowed" : "no";
    }
    case "plan": return decides(role, ["g1"], false);
    case "final": return decides(role, ["g2"], false);
    case "answer": return ownOr(role, (p, requester) => mayDecide(p, "answer", runAt("answer", requester)));
    case "manage": return yes(holds(MANAGE[role]));
    case "stopRequest": return ownOr(role, (p, requester) => !("code" in viewerCode(p, ME, "stop", { ...runAt("g1", requester), stage: "building" }, AT)));
    case "stopOne": return yes(holds(["aidlc.kill"]));
    // The organisation's switch, ground rules and AI helpers: requireAppAdmin, the global roles only.
    case "stopAll": return yes(isAppAdmin(globalRoles(role)));
    case "deadline": return decides(role, ["g1", "g2"], true);
  }
}

/** The whole matrix, row by row in the page's order. */
export const roleMatrix = (): { row: MatrixRow; cells: Record<MatrixRole, MatrixCell> }[] =>
  MATRIX_ROWS.map((row) => ({ row, cells: { admin: matrixCell(row, "admin"), owner: matrixCell(row, "owner"), member: matrixCell(row, "member") } }));
