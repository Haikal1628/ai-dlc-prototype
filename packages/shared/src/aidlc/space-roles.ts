import type { PermissionName } from "../permissions";
import type { Member, Project, ProjectRole } from "./members";

/**
 * DEC-066: an AI-DLC project lives in a space, and its PRD roles (§4.3) are space roles of their own, so the space's
 * member screen grants them. A space admin, maker, checker or viewer gets no PRD role from that alone.
 */
export const AIDLC_SPACE_ROLES = {
  aidlc_requester: "Requester",
  aidlc_owner: "Owner",
  aidlc_approver: "Approver",
  aidlc_admin: "Admin",
  aidlc_observer: "Observer",
} as const satisfies Record<string, ProjectRole>;
export type AidlcSpaceRole = keyof typeof AIDLC_SPACE_ROLES;

/**
 * The space permissions each role carries: every aidlc role reads the project; only its Admin manages it (settings)
 * and its members (PRD 4.3, the Members tab), within the space's own delegation rules. Its Product Owner and Admin
 * stop and turn on its AI (aidlc.kill, PRD 0.84) and change its parts (aidlc.parts, PRD 0.85).
 */
export const AIDLC_ROLE_PERMS: Record<AidlcSpaceRole, readonly PermissionName[]> = {
  aidlc_requester: ["aidlc.view"],
  aidlc_owner: ["aidlc.view", "aidlc.kill", "aidlc.parts"],
  aidlc_approver: ["aidlc.view"],
  aidlc_admin: ["aidlc.view", "aidlc.manage", "aidlc.kill", "aidlc.parts", "member.manage"],
  aidlc_observer: ["aidlc.view"],
};

/** The role names the seed gives them (unique among roles, like "Space maker"). */
export const AIDLC_ROLE_NAMES: Record<AidlcSpaceRole, string> = {
  aidlc_requester: "AI-DLC requester",
  aidlc_owner: "AI-DLC product owner",
  aidlc_approver: "AI-DLC tech lead",
  aidlc_admin: "AI-DLC project admin",
  aidlc_observer: "AI-DLC observer",
};

const ORDER = Object.keys(AIDLC_SPACE_ROLES) as AidlcSpaceRole[];

/** A member's PRD roles from their space role keys, in PRD order. */
export function projectRolesOf(keys: readonly string[]): ProjectRole[] {
  return ORDER.filter((k) => keys.includes(k)).map((k) => AIDLC_SPACE_ROLES[k]);
}

/** The shared `Project` the decision rules read, from the space's members. */
export function projectFrom(members: readonly { userId: string; roles: readonly string[] }[]): Project {
  const list: Member[] = members.map((m) => ({ person: m.userId, roles: projectRolesOf(m.roles) })).filter((m) => m.roles.length);
  return { members: list, delegations: [] };
}
