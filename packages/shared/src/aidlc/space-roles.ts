import type { PermissionName } from "../permissions";
import type { Member, Project, ProjectRole } from "./members";

/**
 * DEC-066, Q17 (PRD 4.3, 1.18): an AI-DLC project lives in a space, and its two project roles are space roles of their
 * own, so the Members tab grants them: Product Owner and Member. The app's Admin is the global role Admin (app-admin.ts),
 * never a space role. A space admin, maker, checker or viewer gets no project role from that alone.
 */
export const AIDLC_SPACE_ROLES = {
  aidlc_owner: "Owner",
  aidlc_member: "Member",
} as const satisfies Record<string, ProjectRole>;
export type AidlcSpaceRole = keyof typeof AIDLC_SPACE_ROLES;

/**
 * The space permissions each role carries: both read the project; the Product Owner manages it (settings) and its
 * members (PRD 4.3, the Members tab, a Member's two permissions included), stops and turns on its AI (aidlc.kill) and
 * changes its parts (aidlc.parts).
 */
export const AIDLC_ROLE_PERMS: Record<AidlcSpaceRole, readonly PermissionName[]> = {
  aidlc_owner: ["aidlc.view", "aidlc.manage", "aidlc.kill", "aidlc.parts", "member.manage"],
  aidlc_member: ["aidlc.view"],
};

/** The role names the seed gives them (unique among roles, like "Space maker"). */
export const AIDLC_ROLE_NAMES: Record<AidlcSpaceRole, string> = {
  aidlc_owner: "AI-DLC product owner",
  aidlc_member: "AI-DLC member",
};

const ORDER = Object.keys(AIDLC_SPACE_ROLES) as AidlcSpaceRole[];

/** A member's PRD roles from their space role keys, in PRD order. */
export function projectRolesOf(keys: readonly string[]): ProjectRole[] {
  return ORDER.filter((k) => keys.includes(k)).map((k) => AIDLC_SPACE_ROLES[k]);
}

/** The one project role a member's keys amount to: a Product Owner's covers a Member's; null when they hold neither. */
export const projectRoleKey = (keys: readonly string[]): AidlcSpaceRole | null => ORDER.find((k) => keys.includes(k)) ?? null;
/** A member's space role keys with their project role set to `role`; roles of other modules stay as they are. */
export const withProjectRole = (keys: readonly string[], role: AidlcSpaceRole): string[] => [...keys.filter((k) => !(ORDER as string[]).includes(k)), role];

/** A space member as the API reads them: their role keys and, for a Member, the two permissions (absent means on). */
export type SpaceMemberRow = { userId: string; roles: readonly string[]; canRequest?: boolean; canApproveOwn?: boolean };

/** The shared `Project` the decision rules read, from the space's members. */
export function projectFrom(members: readonly SpaceMemberRow[]): Project {
  const list: Member[] = members.map((m) => ({
    person: m.userId, roles: projectRolesOf(m.roles),
    ...(m.canRequest === false ? { canRequest: false } : {}), ...(m.canApproveOwn === false ? { canApproveOwn: false } : {}),
  })).filter((m) => m.roles.length);
  return { members: list, delegations: [] };
}
