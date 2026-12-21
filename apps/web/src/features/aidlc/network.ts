import type { Actor, Limit, Step, StepKey, StepState } from "@starterkit/shared/aidlc/run";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import type { T } from "./i18n";
import type { RailRole, RailState } from "./role-rail";

/**
 * The network view's model (PRD §12.10, v2 of 17 Dec 2026): desks in five columns that widen left to right, edges between
 * columns. Product Owner; Business Analyst, System Analyst, Solution Architect; UI/UX Designer, QA Automation Engineer;
 * Software Engineer; then the checks top to bottom: CI, Security Engineer, QA Engineer, Verified PR, Tech Lead. Pure: the
 * desks come from the stepper's steps and the run's role rail (`roleRail`), so everything here is in the stepper, See the
 * work and the Log too (TR-01). Triage and merge belong to the system and get no desk; there is no Orchestrator desk.
 */
export type DeskRole = "Owner" | "BusinessAnalyst" | "Planner" | "Architect" | "Designer" | "TestAutomation" | "Builder" | "CI" | "Security" | "QA"
  | "Verified" | "Approver" | "Frontend" | "Backend" | "Database" | "DevOps";
export type DeskKind = "person" | "agent" | "system" | "result";
export type DeskState = "done" | "working" | "waiting" | "todo" | "skipped" | "stopped" | "unassigned";
export interface DeskCount { kind: "ci" | "rework" | "replan"; used: number; max: number }
export interface Desk {
  id: string; role: DeskRole; kind: DeskKind; state: DeskState; count?: DeskCount;
  /** The one desk whose handoff into this one is in progress, when its column holds several. */
  from?: string;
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
  from: string; to: string; state: EdgeState; vertical: boolean;
  /** The arc back from the check that failed to the Software Engineer fixing it, with that check's round. */
  back?: true; round?: { used: number; max: number };
}

type Limits = { ci: Limit; rework: Limit; replan: Limit };
/** `keys`: the step a core desk follows without a role rail; a conditional agent has none (not assigned without the list). */
const DESKS: readonly { id: string; role: DeskRole; kind: DeskKind; keys: readonly StepKey[]; column: number }[] = [
  { id: "owner", role: "Owner", kind: "person", keys: ["request", "g1"], column: 0 },
  { id: "ba", role: "BusinessAnalyst", kind: "agent", keys: [], column: 1 },
  { id: "planner", role: "Planner", kind: "agent", keys: ["planning"], column: 1 },
  { id: "architect", role: "Architect", kind: "agent", keys: [], column: 1 },
  { id: "designer", role: "Designer", kind: "agent", keys: [], column: 2 },
  { id: "testauto", role: "TestAutomation", kind: "agent", keys: [], column: 2 },
  { id: "builder", role: "Builder", kind: "agent", keys: ["building"], column: 3 },
  { id: "ci", role: "CI", kind: "system", keys: ["ci"], column: 4 },
  { id: "security", role: "Security", kind: "agent", keys: [], column: 4 },
  { id: "qa", role: "QA", kind: "agent", keys: ["qa"], column: 4 },
  { id: "verified", role: "Verified", kind: "result", keys: ["verified"], column: 4 },
  { id: "approver", role: "Approver", kind: "person", keys: ["g2"], column: 4 },
];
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

/**
 * `decides`: the person a parked run waits on (the park's `by`, PRD §12.10.2 "Penanda giliran"): their desk is waited on
 * while the run stands still. Omit it for a run that is not parked; at G1 and G2 the step already says whose turn it is.
 */
/** `mine`: the viewer may take the decision a person's desk waits on (the gate's block is null for them). */
/** `rail`: the run's role rail (`roleRail`); each agent's desk is then its rail state, a role off the run not assigned. */
export function networkOf(steps: readonly Step[], limits: Limits, o: { decides?: "Owner" | "Approver"; mine?: boolean; rail?: readonly RailRole[] } = {}): Network {
  const byKey = new Map(steps.map((s) => [s.key, s]));
  const light = byKey.get("planning")?.state === "skipped";
  const columns: Desk[][] = [[], [], [], [], []];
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
  // Sent back (v2): while the Software Engineer fixes, the check that failed: QA once it sent work back (its rounds count on
  // the Software Engineer's desk as rework), else CI.
  const all = columns.flat(), at = (id: string) => all.find((d) => d.id === id)!;
  const builder = at("builder");
  if (builder.state === "working") {
    const by = limits.rework.used > 0 && at("qa").state !== "unassigned" ? { desk: at("qa"), round: limits.rework } : limits.ci.used > 0 ? { desk: at("ci"), round: limits.ci } : null;
    if (by) by.desk.sentBack = { used: by.round.used, max: by.round.max };
  }
  return { columns };
}

/**
 * Edges: every assigned desk to every assigned desk in the next column, except into the verification column (the last),
 * which is entered at its first desk and then runs top to bottom. An unassigned desk has no line; nothing skips a column.
 * The handoff into the desk at work (or waited on) is active, from its `from` when it names one; a desk the
 * work is beyond is done (a skipped one once anything after it started), and so is the one into a stopped desk: nothing
 * moves while a run is parked; anything else is not yet.
 */
export function edgesOf(n: Network): Edge[] {
  // A column whose every desk is off the run is passed over: the line goes on to the next column with someone in it.
  const assigned = n.columns.map((c) => c.filter((d) => d.state !== "unassigned")).filter((c) => c.length > 0);
  const order = assigned.flat();
  const started = (d: Desk) => d.state === "done" || NOW.includes(d.state);
  const passed = (d: Desk): boolean => d.state === "done" || (d.state === "skipped" && order.slice(order.indexOf(d) + 1).some(started));
  const state = (a: Desk, b: Desk): EdgeState =>
    MOVING.includes(b.state) && passed(a) && (b.from == null || b.from === a.id) ? "active" : passed(b) || (NOW.includes(b.state) && passed(a)) ? "done" : "todo";
  const edges: Edge[] = [];
  const last = assigned.length - 1;
  assigned.forEach((col, i) => {
    if (i === last) {
      col.slice(1).forEach((b, j) => edges.push({ from: col[j]!.id, to: b.id, state: state(col[j]!, b), vertical: true }));
      return;
    }
    const next = i + 1 === last ? assigned[last]!.slice(0, 1) : assigned[i + 1]!;
    for (const a of col) for (const b of next) edges.push({ from: a.id, to: b.id, state: state(a, b), vertical: false });
  });
  // Sent back (v2): one arc from the check that sent the work back to the Software Engineer fixing it (`networkOf` marks it).
  const all = n.columns.flat();
  const builder = all.find((d) => d.role === "Builder" && d.state === "working");
  const back: Edge[] = builder ? all.filter((d) => d.sentBack).map((d) => ({ from: d.id, to: builder.id, state: "active" as const, vertical: false, back: true as const, round: d.sentBack! })) : [];
  // The verification column's links follow its entry, so they come last.
  return [...edges.filter((e) => !e.vertical), ...edges.filter((e) => e.vertical), ...back];
}

const AGENTS = new Set<DeskRole>(["Owner", "BusinessAnalyst", "Planner", "Architect", "Designer", "TestAutomation", "Builder", "CI", "Security", "QA", "Approver"]);
/** A desk's job name in the viewer's language (decision 19): the shared actor names, then the network's own. */
export function deskRole(t: T, d: Pick<Desk, "role">): string {
  return AGENTS.has(d.role) ? t.actor(d.role as "Owner") : t(`net.role.${d.role as "Verified"}`);
}
/** The desk's state in words. */
export const deskStateText = (t: T, d: Pick<Desk, "state" | "role" | "mine" | "sentBack">) =>
  d.sentBack ? t("net.state.sentBack") : d.state === "waiting" && !d.mine ? t("net.state.waitingOn", { who: deskRole(t, d) }) : t(`net.state.${d.state}`);
/** The loop counter in words ("CI round 1 of 2"), only where it means something: on the desk at work, or once a round was used. */
export const deskCountText = (t: T, d: Desk) =>
  d.count && (NOW.includes(d.state) || (d.count.used > 0 && d.state !== "skipped" && d.state !== "unassigned"))
    ? t(`net.count.${d.count.kind}`, { used: d.count.used, max: d.count.max }) : null;
/** Each desk's latest events (v2 panel, "Recent activity"): newest first, three at most, by the actor who wrote them. */
const DESK_OF: Partial<Record<Actor, string>> = Object.fromEntries(DESKS.filter((d) => d.role !== "Verified").map((d) => [d.role, d.id]));
export function recentByDesk(log: readonly RunEvent[], words: (e: RunEvent) => string): Record<string, { text: string; at: number }[]> {
  const out: Record<string, { text: string; at: number }[]> = {};
  for (const e of [...log].sort((a, b) => b.seq - a.seq)) {
    const id = DESK_OF[e.actor];
    if (!id || (out[id]?.length ?? 0) >= 3) continue;
    (out[id] ??= []).push({ text: words(e), at: e.at });
  }
  return out;
}
/** The card's short status line (v2): the state, then the task at work or the counter ("Working · task 3 of 4"). */
export function deskStatus(t: T, d: Desk): string {
  if (d.state === "unassigned") return t("net.legend.unassigned");
  if (d.sentBack) return t("net.back", d.sentBack);
  const more = NOW.includes(d.state) && d.task != null ? t("net.task", { n: d.task, of: d.of ?? d.task }) : d.count?.used ? deskCountText(t, d) : null;
  return [upper(deskStateText(t, d)), more].filter(Boolean).join(" · ");
}
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** The accessible name: who, the state and the counter, in words ("Software Engineer, working, CI 1 of 2"). */
export function deskName(t: T, d: Desk): string {
  return [deskRole(t, d), deskStateText(t, d), deskCountText(t, d)].filter(Boolean).join(", ");
}
