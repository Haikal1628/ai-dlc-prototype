import { blockReason, blockText, waitingOn, type Act, type BlockCode, type Role, type RunState, type Viewer } from "./run";

export type { Act };

/**
 * Project members and their roles (PRD §4.3). One person may hold several roles in a project; a delegation lends one
 * of the lender's own roles for a period (never passed on; separation of duties still applies to the person who acts).
 */
export type ProjectRole = "Requester" | "Owner" | "Approver" | "Admin" | "Observer";
export interface Member { person: string; roles: ProjectRole[] }
export interface Delegation { from: string; to: string; role: ProjectRole; start: number; end: number }
export interface Project { members: Member[]; delegations: Delegation[] }

const own = (p: Project, person: string): ProjectRole[] => p.members.find((m) => m.person === person)?.roles ?? [];
const count = (p: Project, role: ProjectRole) => p.members.filter((m) => m.roles.includes(role)).length;

/** The same rule as `projectProblem`, as a code and the counts, for a screen that shows the numbers (PRD 4.3); null: it may run. */
export function projectGap(p: Project): { code: "owner" | "approvers"; owners: number; approvers: number } | null {
  const owners = count(p, "Owner"), approvers = count(p, "Approver");
  if (owners < 1) return { code: "owner", owners, approvers };
  if (approvers < 2) return { code: "approvers", owners, approvers };
  return null;
}
/** Why the project may not run, or null: at least one Owner and two Approvers, so an Approver who did not ask always exists. */
export function projectProblem(p: Project): string | null {
  if (count(p, "Owner") < 1) return "The project needs at least one Owner.";
  if (count(p, "Approver") < 2) return "The project needs at least two Approvers, so one who did not send the request can decide G2.";
  return null;
}
/** A person's roles at `at`: their own, plus roles lent to them by a delegation running then (only roles the lender holds). */
export function rolesAt(p: Project, person: string, at: number): ProjectRole[] {
  const lent = p.delegations.filter((d) => d.to === person && d.start <= at && at < d.end && own(p, d.from).includes(d.role)).map((d) => d.role);
  return [...new Set([...own(p, person), ...lent])];
}
const ROLE_FOR: Record<Exclude<Act, "parked">, Role> = { g1: "Owner", answer: "Owner", g2: "Approver", kill: "Admin", request: "Owner" };

/**
 * The viewer a person acts as for one decision on one run, or why they cannot. The run's own rules (separation of duties,
 * escalation, already decided) stay in blockReason; this adds who is a member and which role they hold.
 */
export function viewerFor(p: Project, person: string, act: Act, r: RunState, at: number): Viewer | string {
  const c = viewerCode(p, person, act, r, at);
  return "code" in c ? blockText(c, person) : c;
}
/** viewerFor as a code: the viewer, or why this person cannot act (notMember, cannotRequest, needsRole). */
export function viewerCode(p: Project, person: string, act: Act, r: RunState, at: number): Viewer | BlockCode {
  const roles = rolesAt(p, person, at);
  if (!roles.length) return { code: "notMember" };
  if (act === "request") {
    return roles.includes("Requester") || roles.includes("Owner") ? { person, role: "Owner" } : { code: "cannotRequest" };
  }
  const role: Role = act === "parked" ? waitingOn(r) ?? "Owner" : ROLE_FOR[act];
  if (roles.includes(role)) return { person, role };
  if (act !== "kill" && roles.includes("Admin") && r.escalated) {
    const asAdmin: Viewer = { person, role: "Admin" };
    if (act === "parked" || !blockReason(asAdmin, r, act)) return asAdmin;
  }
  return { code: "needsRole", act, role, escalated: r.escalated };
}
