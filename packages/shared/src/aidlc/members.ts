import { blockReason, blockText, isSoloRun, waitingOn, type Act, type BlockCode, type Role, type RunState, type Viewer } from "./run";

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
/**
 * A person's roles at `at`: their own, plus roles lent to them by a delegation running then (start inclusive, end
 * exclusive), only while the delegate is still a project member and the lender still holds the role as their own.
 */
export function rolesAt(p: Project, person: string, at: number): ProjectRole[] {
  const member = own(p, person).length > 0;
  const lent = member ? p.delegations.filter((d) => d.to === person && d.start <= at && at < d.end && own(p, d.from).includes(d.role)).map((d) => d.role) : [];
  return [...new Set([...own(p, person), ...lent])];
}
const ROLE_FOR: Record<Exclude<Act, "parked">, Role> = { g1: "Owner", answer: "Owner", g2: "Approver", kill: "Admin", request: "Owner", g3: "Owner", rollback: "Owner" };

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
  // G3 and a rollback (kontrak G3 section 2): an Owner or an Admin, no escalation needed; in a solo-developer project
  // its developer, who holds the final approval seat, too.
  if (act === "g3" || act === "rollback") {
    if (roles.includes("Owner")) return { person, role: "Owner" };
    if (roles.includes("Admin")) return { person, role: "Admin" };
    if (isSoloRun(r) && roles.includes("Approver")) return { person, role: "Approver" };
    return { code: "needsRole", act, role: "Owner", escalated: false };
  }
  const role: Role = act === "parked" ? waitingOn(r) ?? "Owner" : ROLE_FOR[act];
  // Decision 31 revised (PRD 0.43): the Admin gives the final approval. The seat keeps its id, "Approver", in code and in
  // the append-only log; an Admin holds it as well as a former Tech Lead, so no logged run changes meaning.
  if (roles.includes(role) || (role === "Approver" && roles.includes("Admin"))) return { person, role };
  if (act !== "kill" && roles.includes("Admin") && r.escalated) {
    const asAdmin: Viewer = { person, role: "Admin" };
    if (act === "parked" || !blockReason(asAdmin, r, act)) return asAdmin;
  }
  return { code: "needsRole", act, role, escalated: r.escalated };
}

/** Why a member may not mark themselves away with these delegations (PRD 4.4), as a code; null: they may. */
export type AwayProblem = "notMember" | "period" | "overlap" | "self" | "delegateNotMember" | "notOwnRole" | "delegateHolds" | "roleTwice";
export interface AwayPlan { start: number; end: number; delegations: readonly { role: ProjectRole; to: string }[] }
/**
 * `others`: the person's other away periods not ended yet. A period ends after it starts and after `now`, and never
 * overlaps another of theirs, so one role has one delegate at a time. A delegate is another project member who does not
 * hold the role; the role is one the person holds as their own, so a borrowed role is never lent on.
 */
export function awayProblem(p: Project, person: string, plan: AwayPlan, others: readonly { start: number; end: number }[], now: number): AwayProblem | null {
  const mine = own(p, person);
  if (!mine.length) return "notMember";
  if (!(plan.end > plan.start) || plan.end <= now) return "period";
  if (others.some((o) => o.start < plan.end && plan.start < o.end)) return "overlap";
  const seen = new Set<ProjectRole>();
  for (const d of plan.delegations) {
    if (d.to === person) return "self";
    if (!own(p, d.to).length) return "delegateNotMember";
    if (!mine.includes(d.role)) return "notOwnRole";
    if (own(p, d.to).includes(d.role)) return "delegateHolds";
    if (seen.has(d.role)) return "roleTwice";
    seen.add(d.role);
  }
  return null;
}
