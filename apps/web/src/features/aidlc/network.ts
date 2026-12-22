import type { Actor, Agent, Limit, Step, StepKey, StepState } from "@starterkit/shared/aidlc/run";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import type { T } from "./i18n";
import type { RailRole, RailState } from "./role-rail";

/**
 * The network view's model (PRD §12.10.1, decision 22, v3): Product Owner; System Analyst, Solution Architect; UI/UX
 * Designer; Software Engineer; the automatic checks' gate; Security Engineer, QA Engineer; Admin. Six agents, two people
 * and one gate, with lines between neighbouring columns. Pure: the desks come from the stepper's steps and the run's role
 * rail (`roleRail`), what a line carried from the run's log, so everything here is in the stepper, See the work and the
 * Log too (TR-01). Triage, the Verified PR and merge belong to the system and get no desk; the roles retired in PRD 1.06
 * have none either. The 3D office reads the same model.
 */
export type DeskRole = "Owner" | "Planner" | "Architect" | "Designer" | "Builder" | "CI" | "Security" | "QA" | "Approver";
export type DeskKind = "person" | "agent" | "gate";
export type DeskState = "done" | "working" | "waiting" | "todo" | "skipped" | "stopped" | "unassigned";
export interface DeskCount { kind: "ci" | "rework" | "replan"; used: number; max: number }
export interface Desk {
  id: string; role: DeskRole; kind: DeskKind; state: DeskState; count?: DeskCount;
  /** A waiting person's desk: whether the viewer is the one who may decide ("your turn"), never assumed. */
  mine?: boolean;
  /** The task at work, from the latest task list ("task 3 of 4"). */
  task?: number; of?: number;
  /** A check that sent the work back to the Software Engineer now fixing it, with its round: it has run, never "not started". */
  sentBack?: { used: number; max: number };
}
export interface Network { columns: Desk[][] }
export type EdgeState = "done" | "active" | "todo";
export interface Edge {
  from: string; to: string; state: EdgeState;
  /** The work came back on this line: it turns amber and its dot runs towards `from`. Never a line of its own (decision 22). */
  back?: true;
}
export const edgeId = (e: Pick<Edge, "from" | "to">) => `${e.from}>${e.to}`;
/** The checks that may send work back to the Software Engineer. */
export type Check = "ci" | "security" | "qa";

type Limits = { ci: Limit; rework: Limit; replan: Limit };
/** `keys`: the step a core desk follows without a role rail; a conditional agent has none (not assigned without the list). */
const DESKS: readonly { id: string; role: DeskRole; kind: DeskKind; keys: readonly StepKey[]; column: number }[] = [
  { id: "owner", role: "Owner", kind: "person", keys: ["request", "g1"], column: 0 },
  { id: "planner", role: "Planner", kind: "agent", keys: ["planning"], column: 1 },
  { id: "architect", role: "Architect", kind: "agent", keys: [], column: 1 },
  { id: "designer", role: "Designer", kind: "agent", keys: [], column: 2 },
  { id: "builder", role: "Builder", kind: "agent", keys: ["building"], column: 3 },
  { id: "ci", role: "CI", kind: "gate", keys: ["ci"], column: 4 },
  { id: "security", role: "Security", kind: "agent", keys: [], column: 5 },
  { id: "qa", role: "QA", kind: "agent", keys: ["qa"], column: 5 },
  { id: "approver", role: "Approver", kind: "person", keys: ["g2"], column: 6 },
];
const ROLE_OF = Object.fromEntries(DESKS.map((d) => [d.id, d.role])) as Record<string, DeskRole>;
const RAIL: Record<RailState, DeskState> = { done: "done", now: "working", stopped: "stopped", next: "todo", later: "todo", skipped: "unassigned" };
const NOW: readonly DeskState[] = ["working", "waiting", "stopped"];
/** Where work is moving now; a stopped (parked) desk is reached, but nothing moves into it. */
const MOVING: readonly DeskState[] = ["working", "waiting"];

/** A step's state as a desk's: a person at the current step is waited on, anyone else there is working. */
function deskState(s: StepState, kind: DeskKind): DeskState {
  if (s === "current") return kind === "person" ? "waiting" : "working";
  return s;
}

/** The Owner's desk carries the request and G1: G1's state, or the request's when G1 is skipped (the light path). */
function ownerStep(byKey: ReadonlyMap<StepKey, Step>): StepState {
  const request = byKey.get("request")?.state ?? "todo", g1 = byKey.get("g1")?.state ?? "todo";
  if (request === "current" || request === "stopped") return request;
  return g1 === "skipped" ? request : g1;
}

export interface NetworkOptions {
  /**
   * The person a parked run waits on (the park's `by`, PRD §12.10.2 "Penanda giliran"): their desk is waited on while the
   * run stands still. Omit it for a run that is not parked; at G1 and G2 the step already says whose turn it is.
   */
  decides?: "Owner" | "Approver";
  /** The viewer may take the decision a person's desk waits on (the gate's block is null for them). */
  mine?: boolean;
  /** The run's role rail (`roleRail`); each agent's desk is then its rail state, a role off the run not assigned. */
  rail?: readonly RailRole[];
  /** The check that sent the work back last (`sentBackBy`, from the log); omitted (no log at hand), the counters say. */
  sentBackBy?: Check | null;
}
export function networkOf(steps: readonly Step[], limits: Limits, o: NetworkOptions = {}): Network {
  const byKey = new Map(steps.map((s) => [s.key, s]));
  const light = byKey.get("planning")?.state === "skipped";
  const columns: Desk[][] = [[], [], [], [], [], [], []];
  for (const d of DESKS) {
    const onRail = d.kind === "agent" ? o.rail?.find((x) => x.agent === d.role) : undefined;
    const count: DeskCount | undefined = d.id === "ci" ? { kind: "ci", ...limits.ci } : d.id === "builder" ? { kind: "rework", ...limits.rework }
      : d.id === "planner" && !light ? { kind: "replan", ...limits.replan } : undefined;
    let state: DeskState;
    if (o.decides === d.role) state = "waiting";
    else if (d.id === "planner" && light) state = "skipped";
    else if (onRail) state = RAIL[onRail.state];
    else if (!d.keys.length) state = "unassigned";
    else state = deskState(d.id === "owner" ? ownerStep(byKey) : byKey.get(d.keys[0]!)?.state ?? "todo", d.kind);
    const task = onRail?.state === "now" && onRail.task != null ? { task: onRail.task, of: onRail.of! } : {};
    columns[d.column]!.push({ id: d.id, role: d.role, kind: d.kind, state, ...(count ? { count } : {}), ...task, ...(state === "waiting" ? { mine: o.mine === true } : {}) });
  }
  // Sent back: while the Software Engineer fixes, the check that sent the work back, with its rounds (Security's and QA's
  // both count as rework).
  const all = columns.flat(), at = (id: string) => all.find((d) => d.id === id)!;
  if (at("builder").state === "working") {
    const by: Check | null = o.sentBackBy !== undefined ? o.sentBackBy : limits.rework.used > 0 ? "qa" : limits.ci.used > 0 ? "ci" : null;
    const round = by === "ci" ? limits.ci : limits.rework;
    if (by && at(by).state !== "unassigned") at(by).sentBack = { used: round.used, max: round.max };
  }
  return { columns };
}

/**
 * Lines: every assigned desk to every assigned desk in the next column. An unassigned desk has no line, and a column
 * whose every desk is off the run is passed over. The handoff into the desk at work (or waited on) is active; a desk the
 * work is beyond is done (a skipped one once anything after it started), and so is the one into a stopped desk: nothing
 * moves while a run is parked; anything else is not yet. Sent back, the line between the Software Engineer and the gate,
 * and the one from the gate to the check that sent it back, run back instead, and nothing else moves.
 */
export function edgesOf(n: Network): Edge[] {
  const assigned = n.columns.map((c) => c.filter((d) => d.state !== "unassigned")).filter((c) => c.length > 0);
  const order = assigned.flat();
  const started = (d: Desk) => d.state === "done" || NOW.includes(d.state);
  const passed = (d: Desk): boolean => d.state === "done" || (d.state === "skipped" && order.slice(order.indexOf(d) + 1).some(started));
  const parked = order.some((d) => d.state === "stopped"), by = order.find((d) => d.sentBack);
  const still = parked || !!by;
  const edge = (a: Desk, b: Desk): Edge => {
    const e = { from: a.id, to: b.id };
    if (by && ((a.id === "builder" && b.id === "ci") || (a.id === "ci" && b === by))) return { ...e, state: "active", back: true };
    // A parked run's person waits on the run, not on a handoff: the line into them is not yet.
    if (parked && b.state === "waiting") return { ...e, state: "todo" };
    return { ...e, state: MOVING.includes(b.state) && passed(a) && !still ? "active" : passed(b) || (NOW.includes(b.state) && passed(a)) ? "done" : "todo" };
  };
  return assigned.slice(0, -1).flatMap((col, i) => col.flatMap((a) => assigned[i + 1]!.map((b) => edge(a, b))));
}

/**
 * The check that sent the work back last, read back from the end of the log; null once something else led to the work at
 * hand: a passing verdict (a person then asked for the fix), a green CI, or a new plan.
 */
export function sentBackBy(log: readonly RunEvent[]): Check | null {
  for (const e of [...log].sort((a, b) => b.seq - a.seq)) {
    if (e.actor === "CI" && e.title.startsWith("CI failed")) return "ci";
    if (e.security) { if (e.security.returned) return "security"; continue; }
    if (e.actor === "QA" && e.title.startsWith("QA verdict")) return e.title === "QA verdict: FAIL" ? "qa" : null;
    if (e.actor === "Planner" || (e.actor === "CI" && e.title === "CI green")) return null;
  }
  return null;
}

/** What a line carried (PRD §12.10.2 "Klik garis"): the artifacts, their versions (sha256) and when, as the log has them. */
export interface Handed {
  what: "files" | "request" | "code" | "checks" | "evidence";
  at: number; from?: Agent; to?: Agent; files: { path: string; version: string }[];
}
/**
 * The latest thing handed over on a line, from the run's log only; null when the log records none. Between agents it is
 * the engine's handoff event (PRD §4.5.3 point 3), named by who it really went from and to: the System Analyst's handoff
 * to the Solution Architect, in the same column, shows on the line out of the System Analyst. The request, the pushed
 * change, the failed checks and the evidence bundle have no handoff event: their own event says when.
 */
export function handedOn(e: Edge, log: readonly RunEvent[]): Handed | null {
  const last = (is: (x: RunEvent) => boolean) => log.reduce<RunEvent | null>((a, x) => (is(x) && (!a || x.seq > a.seq) ? x : a), null);
  const files = (is: (h: NonNullable<RunEvent["handoff"]>) => boolean): Handed | null => {
    const x = last((y) => !!y.handoff && is(y.handoff));
    return x ? { what: "files", at: x.at, from: x.handoff!.from, to: x.handoff!.to, files: x.handoff!.artifacts } : null;
  };
  const plain = (what: Handed["what"], x: RunEvent | null, from?: Agent): Handed | null => (x ? { what, at: x.at, ...(from ? { from } : {}), files: [] } : null);
  const role = (id: string) => ROLE_OF[id] as Agent;
  if (e.back) {
    const by = sentBackBy(log);
    if (by === "ci") return plain("checks", last((x) => x.actor === "CI" && x.title.startsWith("CI failed")));
    return by ? files((h) => h.from === role(by) && h.to === "Builder") : null;
  }
  if (e.from === "owner") return plain("request", last((x) => x.actor === "Owner" && x.title === "Request sent"));
  if (e.from === "builder") {
    const push = last((x) => x.actor === "Builder" && /^(Fix|Code and self-tests) pushed/.test(x.title));
    const h = last((x) => x.handoff?.from === "Builder");
    const code = plain("code", push, "Builder");
    // The handoff follows its push; one from before it belongs to an older round.
    return code && { ...code, files: h && h.seq > push!.seq ? h.handoff!.artifacts : [] };
  }
  if (e.from === "ci") return files((h) => h.to === role(e.to));
  if (e.from === "qa") return plain("evidence", last((x) => x.title === "Verified PR: waiting for G2"), "QA");
  return files((h) => h.from === role(e.from));
}

/** A desk's job name in the viewer's language (decision 19): the shared actor names; the gate says what it is. */
export function deskRole(t: T, d: Pick<Desk, "role">): string {
  return d.role === "CI" ? t("net.role.CI") : t.actor(d.role);
}
/** The desk's state in words. */
export const deskStateText = (t: T, d: Pick<Desk, "state" | "role" | "mine" | "sentBack">) =>
  d.sentBack ? t("net.state.sentBack") : d.state === "waiting" && !d.mine ? t("net.state.waitingOn", { who: deskRole(t, d) }) : t(`net.state.${d.state}`);
/** The loop counter in words ("CI round 1 of 2"), only where it means something: on the desk at work, or once a round was used. */
export const deskCountText = (t: T, d: Desk) =>
  d.count && (NOW.includes(d.state) || (d.count.used > 0 && d.state !== "skipped" && d.state !== "unassigned"))
    ? t(`net.count.${d.count.kind}`, { used: d.count.used, max: d.count.max }) : null;
/** Each desk's latest events ("Recent activity"): newest first, three at most, by the actor who wrote them. */
const DESK_OF: Partial<Record<Actor, string>> = Object.fromEntries(DESKS.map((d) => [d.role, d.id]));
export function recentByDesk(log: readonly RunEvent[], words: (e: RunEvent) => string): Record<string, { text: string; at: number }[]> {
  const out: Record<string, { text: string; at: number }[]> = {};
  for (const e of [...log].sort((a, b) => b.seq - a.seq)) {
    const id = DESK_OF[e.actor];
    if (!id || (out[id]?.length ?? 0) >= 3) continue;
    (out[id] ??= []).push({ text: words(e), at: e.at });
  }
  return out;
}
/** The short status line: the state, then the task at work, the counter, or what the role made ("Working · task 3 of 4"). */
export function deskStatus(t: T, d: Desk): string {
  if (d.state === "unassigned") return t("net.legend.unassigned");
  if (d.sentBack) return t("net.back", d.sentBack);
  const made = d.state === "done" && (d.role === "Planner" || d.role === "Designer") ? t(`net.made.${d.role}`) : null;
  const more = NOW.includes(d.state) && d.task != null ? t("net.task", { n: d.task, of: d.of ?? d.task }) : d.count?.used ? deskCountText(t, d) : made;
  return [upper(deskStateText(t, d)), more].filter(Boolean).join(" · ");
}
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** The accessible name: who (a person's own name first), the state and the counter, in words ("Software Engineer, working, CI 1 of 2"). */
export function deskName(t: T, d: Desk, person?: string | null): string {
  return [person, deskRole(t, d), deskStateText(t, d), deskCountText(t, d)].filter(Boolean).join(", ");
}
/** A line's two ends ("System Analyst to UI/UX Designer"). */
export const lineTitle = (t: T, e: Pick<Edge, "from" | "to">) =>
  t("net.line.title", { from: deskRole(t, { role: ROLE_OF[e.from]! }), to: deskRole(t, { role: ROLE_OF[e.to]! }) });
export const lineStateText = (t: T, e: Edge) => t(e.back ? "net.line.back" : `net.line.${e.state}`);
/** A line's accessible name: from whom, to whom, and its state in words. */
export const lineName = (t: T, e: Edge) => `${lineTitle(t, e)}, ${lineStateText(t, e)}`;
