import type { ProjectRole } from "@starterkit/shared/aidlc/members";
import type { Stage } from "@starterkit/shared/aidlc/run";
import type { AidlcProjectDto } from "@starterkit/shared/contracts/aidlc";
import type { T } from "./i18n";
import { projectRolesOf } from "@starterkit/shared/aidlc/space-roles";

/**
 * The project page's pure parts (PRD 12.4 Project): the board's columns and the tab and view the URL names. A board
 * column is the stages it shows; a stage is decided by the pipeline, never by dragging a card. Ended runs (merged, live,
 * rolled back, rejected, killed) are on no column: the table shows them. Release holds the deploy after the merge (G3).
 */
export type BoardColumn = { id: "triage" | "planner" | "g1" | "build" | "qa" | "g2" | "release" | "parked"; stages: readonly Stage[] };
export const BOARD: readonly BoardColumn[] = [
  { id: "triage", stages: ["intake", "triage"] },
  { id: "planner", stages: ["planning", "needsInput"] },
  { id: "g1", stages: ["g1"] },
  { id: "build", stages: ["building", "ci"] },
  { id: "qa", stages: ["qa"] },
  { id: "g2", stages: ["verified"] },
  { id: "release", stages: ["staging", "g3", "releasing"] },
  { id: "parked", stages: ["parked"] },
];

/** Requests, Members, Parts (PRD 0.85: every member sees the cards), Settings. */
export const PROJECT_TABS = ["runs", "members", "parts", "settings"] as const;
export type ProjectTab = (typeof PROJECT_TABS)[number];
/** The tab in the URL; Settings only for a viewer who may change them (aidlc.manage), else Runs. */
export function projectTab(v: string | null, settings = true): ProjectTab {
  const tab = (PROJECT_TABS as readonly string[]).includes(v ?? "") ? (v as ProjectTab) : "runs";
  return tab === "settings" && !settings ? "runs" : tab;
}
export const projectView = (v: string | null): "table" | "board" => (v === "board" ? "board" : "table");

/**
 * The role a viewer may lend while away (Q17): Owner, from a Product Owner only. Lending Member does nothing, since
 * whoever may take it already sends and decides their own requests.
 */
export type LendRole = "Owner";
export const lendable = (keys: readonly string[]): LendRole[] => (projectRolesOf(keys).includes("Owner") ? ["Owner"] : []);

/**
 * The Mark me away body from the form: `datetime-local` values (the viewer's own time) as instants, and only the roles
 * lent to someone. An end not after the start is refused here; the API checks overlap, membership and roles again.
 */
export function awayBody(start: string, end: string, lends: Partial<Record<LendRole, string>>):
  { start: string; end: string; delegations: { role: LendRole; to: string }[] } | { problem: "period" } {
  const s = Date.parse(start), e = Date.parse(end);
  if (!start || !end || Number.isNaN(s) || Number.isNaN(e) || e <= s) return { problem: "period" };
  const delegations = (Object.entries(lends) as [LendRole, string | undefined][]).filter(([, to]) => !!to).map(([role, to]) => ({ role, to: to! }));
  return { start: new Date(s).toISOString(), end: new Date(e).toISOString(), delegations };
}

/** The Projects list's filter chips (PRD 0.37): All, Working now, Nothing running; Archived (PRD 1.31) is apart from the other three. */
export type ProjectFilter = "all" | "working" | "idle" | "archived";
type Listed = { name: string; idle: boolean; archived: boolean };
/**
 * The Projects list (PRD 0.37): the filter and a name search, projects with nothing running last (dimmed on the page),
 * the rest in the order the API gave (by name). At most 200 projects, Home's bound, so it is filtered here.
 */
export function projectList<P extends Listed>(projects: readonly P[], filter: ProjectFilter, q: string): P[] {
  const needle = q.trim().toLowerCase();
  const shown = projects.filter((x) => (filter === "archived" ? x.archived : !x.archived && (filter === "all" || (filter === "idle") === x.idle)) && (!needle || x.name.toLowerCase().includes(needle)));
  return [...shown.filter((x) => !x.idle), ...shown.filter((x) => x.idle)];
}
export const projectCounts = (projects: readonly Listed[]): Record<ProjectFilter, number> =>
  ({ all: 0, working: 0, idle: 0, archived: 0, ...Object.fromEntries((["all", "working", "idle", "archived"] as const).map((k) => [k, projectList(projects, k, "").length])) });

/** A Member's two permissions (PRD 1.18), as the Members tab reads and sends them. */
export type MemberPermissions = { canRequest: boolean; canApproveOwn: boolean };
export type PermissionCell = ({ kind: "member" } & MemberPermissions) | { kind: "always" } | { kind: "none" } | { kind: "unknown" };
/**
 * What the Members tab shows for one person's two permissions (PRD 4.3, 1.18): a Member their row; a Product Owner has
 * none (they always can); someone without an AI-DLC role nothing. A Member whose row is not in (still loading, or past the
 * first 100 found) is unknown, never a guessed value.
 */
export function permissionCell(spaceRoles: readonly string[], row: MemberPermissions | undefined): PermissionCell {
  const roles = projectRolesOf(spaceRoles);
  if (roles.includes("Owner")) return { kind: "always" };
  if (!roles.includes("Member")) return { kind: "none" };
  return row ? { kind: "member", canRequest: row.canRequest, canApproveOwn: row.canApproveOwn } : { kind: "unknown" };
}
/** The PATCH body of the permissions dialog: only what changed; null when nothing did (the dialog just closes). */
export function permissionsBody(before: MemberPermissions, after: MemberPermissions): Partial<MemberPermissions> | null {
  const b: Partial<MemberPermissions> = {
    ...(after.canRequest !== before.canRequest ? { canRequest: after.canRequest } : {}),
    ...(after.canApproveOwn !== before.canApproveOwn ? { canApproveOwn: after.canApproveOwn } : {}),
  };
  return Object.keys(b).length ? b : null;
}

/**
 * Whether the viewer adds, changes and removes the project's members (PRD 4.3): a Product Owner by member.manage, the
 * app's Admin by aidlc.members. The Admin's never covers themselves (`own`): the API refuses it, since a row of their own
 * would bring the space's settings (apps/api spaces/delegation.ts).
 */
export const managesMembers = (can: readonly string[], own = false): boolean => can.includes("member.manage") || (!own && can.includes("aidlc.members"));

/** The viewer's roles in a project, each word once; a project they reach with no role of their own reads Member. */
export const yourRoles = (t: T, roles: readonly string[]): string =>
  [...new Set(roles.map((r) => t(`projectRole.${r as ProjectRole}`)))].join(", ") || t("projects.member");

/** Why Delete project can't be pressed: only an Admin may, and a live app the engine runs is turned off and has stopped first. */
export const deleteBlock = (admin: boolean, app: AidlcProjectDto["liveApp"]) =>
  !admin ? "projectManage.deleteAdmin" as const : app?.ours && !(app.off && app.check?.why === "off") ? "projectManage.deleteLive" as const : null;
