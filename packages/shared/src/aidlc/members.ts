import { blockReason, blockText, waitingOn, type Act, type BlockCode, type Role, type RunState, type Viewer } from "./run";

export type { Act };

/**
 * Project members and their roles (PRD §4.3). One person may hold several roles in a project; a delegation lends one
 * of the lender's own roles for a period (never passed on).
 */
/**
 * Q17, the three final roles (PRD 4.3, decision 31 revised): "Owner" is the Product Owner, "Member" the member, and
 * "Admin" the app's Admin, which the API adds for every holder of the global Admin role. The old project roles
 * (Requester, Approver, Observer) are read as before, so logged runs and the engine's own tests keep their meaning.
 */
export type ProjectRole = "Requester" | "Owner" | "Approver" | "Admin" | "Observer" | "Member";
/**
 * A Member's two permissions (PRD 1.18), set by a Product Owner or the app Admin; absent means on (the default for a new
 * Member). `canRequest`: sends requests. `canApproveOwn`: decides G1, G2 and G3 of their own requests; without it the
 * project's Product Owner or the app Admin decides them. Neither ever lets them decide someone else's request.
 */
export interface Member { person: string; roles: ProjectRole[]; canRequest?: boolean; canApproveOwn?: boolean }
export interface Delegation { from: string; to: string; role: ProjectRole; start: number; end: number }
export interface Project { members: Member[]; delegations: Delegation[] }

const own = (p: Project, person: string): ProjectRole[] => p.members.find((m) => m.person === person)?.roles ?? [];
const memberOf = (p: Project, person: string) => p.members.find((m) => m.person === person);
const count = (p: Project, role: ProjectRole) => p.members.filter((m) => m.roles.includes(role)).length;

/**
 * The same rule as `projectProblem`, as a code and the counts, for a screen that shows the numbers (PRD 4.3); null: it
 * may run. Since PRD 0.78 only a Product Owner is required; "approvers" is no longer returned (kept in the type for old answers).
 */
export function projectGap(p: Project): { code: "owner" | "approvers"; owners: number; approvers: number } | null {
  const owners = count(p, "Owner"), approvers = count(p, "Approver");
  return owners < 1 ? { code: "owner", owners, approvers } : null;
}
/** Why the project may not run, or null: it needs at least one Product Owner (PRD 0.78: no second Approver needed). */
export function projectProblem(p: Project): string | null {
  return count(p, "Owner") < 1 ? "The project needs at least one Owner." : null;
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
const ROLE_FOR: Record<Exclude<Act, "parked">, Role> = { g1: "Owner", answer: "Owner", g2: "Approver", kill: "Admin", stop: "Owner", request: "Owner", g3: "Owner", rollback: "Owner" };

/**
 * The viewer a person acts as for one decision on one run, or why they cannot. The run's own rules (escalation, already
 * decided) stay in blockReason; this adds who is a member and which role they hold.
 */
export function viewerFor(p: Project, person: string, act: Act, r: RunState, at: number): Viewer | string {
  const c = viewerCode(p, person, act, r, at);
  return "code" in c ? blockText(c, person) : c;
}
/**
 * Whether a person may send a request to the project now (PRD 4.3, 1.18): a Product Owner or an Admin always; a Member
 * (or an old Requester) unless their "Can send requests" permission is off. The screens read the same answer.
 */
export function maySendRequest(p: Project, person: string, at: number): boolean {
  const roles = rolesAt(p, person, at);
  return roles.includes("Owner") || roles.includes("Admin") || (memberOf(p, person)?.canRequest !== false && (roles.includes("Requester") || roles.includes("Member")));
}

/**
 * Whether a person decides their own requests (PRD 4.3, 1.18): a Product Owner or an Admin always; a Member unless their
 * "Can approve own requests" permission is off. New request's "Who decides" reads the same answer.
 */
export function decidesOwn(p: Project, person: string, at: number): boolean {
  const roles = rolesAt(p, person, at);
  return roles.includes("Owner") || roles.includes("Admin") || (roles.length > 0 && memberOf(p, person)?.canApproveOwn !== false);
}

/** viewerFor as a code: the viewer, or why this person cannot act (notMember, cannotRequest, needsRole). */
export function viewerCode(p: Project, person: string, act: Act, r: RunState, at: number): Viewer | BlockCode {
  const roles = rolesAt(p, person, at);
  if (!roles.length) return { code: "notMember" };
  if (act === "request") {
    // PRD §4.3: "Admin bisa semua", sending a request included.
    return maySendRequest(p, person, at) ? { person, role: "Owner" } : { code: "cannotRequest" };
  }
  // G3 and a rollback (kontrak G3 section 2, read by PRD 0.78 and 1.09): the requester for their own request, a
  // Product Owner or an Admin for anyone's, no escalation needed. The requester takes the Owner seat, as at G1.
  if (act === "g3" || act === "rollback") {
    // PRD 1.18: without "Can approve own requests" a Member's release and rollback go to the PO or the Admin, as G1 and G2.
    if (roles.includes("Owner") || (person === r.requester && memberOf(p, person)?.canApproveOwn !== false)) return { person, role: "Owner" };
    if (roles.includes("Admin")) return { person, role: "Admin" };
    return { code: "needsRole", act, role: "Owner", escalated: false };
  }
  const role: Role = act === "parked" ? waitingOn(r) ?? "Owner" : ROLE_FOR[act];
  if (act === "g1" || act === "g2") {
    // PRD 0.78 (design, 18 Dec 2026): the requester decides their own request; a Product Owner (Owner) or an Admin
    // decides anyone's; a Member (or a logged Requester, Approver, Observer) never someone else's. The seat stays Owner for G1 and
    // Approver for G2, so the log reads as before.
    if (roles.includes("Owner") || (person === r.requester && memberOf(p, person)?.canApproveOwn !== false)) return { person, role };
    // An Admin may decide any request (PRD 4.3, "Admin bisa semua"); on an escalated G1 the log still says it went
    // through escalation (PRD 4.4, the Eskalasi row), so they act as the Admin there, as before.
    if (roles.includes("Admin")) return { person, role: act === "g1" && r.escalated ? "Admin" : role };
    return { code: "needsRole", act, role, escalated: r.escalated };
  }
  // The AI's question (PRD 4.3 and 7.3): the person who sent the request answers it, whatever their two permissions (those
  // are about sending and approving); a Product Owner or an Admin may too. Left unanswered it parks for the same people.
  if (act === "answer" || (act === "parked" && r.parkCause === "questionTimeout")) {
    if (roles.includes("Owner") || person === r.requester) return { person, role: "Owner" };
    if (roles.includes("Admin")) return { person, role: r.escalated ? "Admin" : "Owner" };
    return { code: "needsRole", act, role, escalated: r.escalated };
  }
  // Stopping one request, and letting it go on (PRD 1.33): the person who sent it, whatever their two permissions, a Product
  // Owner or an Admin. What a Product Owner or an Admin stopped is not the sender's to start again.
  if (act === "stop" || (act === "parked" && r.parkCause === "stopped")) {
    if (roles.includes("Owner") || (person === r.requester && (act === "stop" || r.stoppedBy === person))) return { person, role: "Owner" };
    if (roles.includes("Admin")) return { person, role: "Admin" };
    return { code: "needsRole", act, role, escalated: false };
  }
  // Decision 31 revised (PRD 0.43): the Admin gives the final approval. The seat keeps its id, "Approver", in code and in
  // the append-only log; an Admin holds it as well as a former Tech Lead, so no logged run changes meaning.
  // Q17: with the Tech Lead gone, the Approver seat (a run parked for it) is the Product Owner's and the Admin's.
  if (roles.includes(role) || (role === "Approver" && (roles.includes("Admin") || roles.includes("Owner")))) return { person, role };
  // A run stopped with its project waits on its Product Owner, and an Admin may always act on a stop.
  if (act === "parked" && r.parkCause === "killSwitch" && roles.includes("Admin")) return { person, role: "Admin" };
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
