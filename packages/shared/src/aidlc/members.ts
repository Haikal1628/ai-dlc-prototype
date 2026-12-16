import { blockReason, waitingOn, type Decision, type Role, type RunState, type Viewer } from "./run";

/**
 * Project members and their roles (PRD §4.3). One person may hold several roles in a project; a delegation lends one
 * of the lender's own roles for a period (never passed on; separation of duties still applies to the person who acts).
 */
export type ProjectRole = "Requester" | "Owner" | "Approver" | "Admin" | "Observer";
export interface Member { person: string; roles: ProjectRole[] }
export interface Delegation { from: string; to: string; role: ProjectRole; start: number; end: number }
export interface Project { members: Member[]; highRiskApprovals: 1 | 2; delegations: Delegation[] }

const own = (p: Project, person: string): ProjectRole[] => p.members.find((m) => m.person === person)?.roles ?? [];
const count = (p: Project, role: ProjectRole) => p.members.filter((m) => m.roles.includes(role)).length;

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
export type Act = Decision | "kill" | "request";
const ROLE_FOR: Record<Exclude<Act, "parked">, Role> = { g1: "Owner", answer: "Owner", g2: "Approver", kill: "Admin", request: "Owner" };
const NAME: Record<Act, string> = { g1: "G1", g2: "G2", answer: "this question", parked: "this parked run", kill: "the kill switch", request: "a request" };

/**
 * The viewer a person acts as for one decision on one run, or why they cannot. The run's own rules (separation of duties,
 * escalation, already decided) stay in blockReason; this adds who is a member and which role they hold.
 */
export function viewerFor(p: Project, person: string, act: Act, r: RunState, at: number): Viewer | string {
  const roles = rolesAt(p, person, at);
  if (!roles.length) return `${person} is not a member of this project.`;
  if (act === "request") {
    return roles.includes("Requester") || roles.includes("Owner") ? { person, role: "Owner" } : `${person} cannot send a request: it needs a Requester or an Owner.`;
  }
  const role: Role = act === "parked" ? waitingOn(r) ?? "Owner" : ROLE_FOR[act];
  if (roles.includes(role)) return { person, role };
  if (act !== "kill" && roles.includes("Admin") && r.escalated) {
    const asAdmin: Viewer = { person, role: "Admin" };
    if (act === "parked" || !blockReason(asAdmin, r, act)) return asAdmin;
  }
  return `${person} cannot decide ${NAME[act]}: it needs an ${role}${r.escalated ? " or, once escalated, the project Admin" : ""}.`;
}
