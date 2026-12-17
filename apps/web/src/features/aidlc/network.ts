import type { Limit, Step, StepKey, StepState } from "@starterkit/shared/aidlc/run";
import type { T } from "./i18n";

/**
 * The network view's model (PRD §12.10, decision 22): desks in four columns that widen left to right, edges between
 * neighbouring columns. Pure: today's desks come from the stepper's steps (`networkOf`), so everything here is in the
 * stepper and the Log too (TR-01). Triage and merge belong to the system and get no desk; there is no Orchestrator desk.
 * A column may carry several field desks (decision 13); the engine reports one Builder today, so `networkOf` draws one,
 * and a desk the engine does not report is never drawn.
 */
export type DeskRole = "Owner" | "Planner" | "Builder" | "CI" | "QA" | "Verified" | "Approver"
  | "BA" | "UIUX" | "Frontend" | "Backend" | "Database" | "DevOps";
export type DeskKind = "person" | "agent" | "system" | "result";
export type DeskState = "done" | "working" | "waiting" | "todo" | "skipped" | "stopped" | "unassigned";
export interface DeskCount { kind: "ci" | "rework" | "replan"; used: number; max: number }
export interface Desk {
  id: string; role: DeskRole; kind: DeskKind; state: DeskState; count?: DeskCount;
  /** The one desk whose handoff into this one is in progress, when its column holds several. */
  from?: string;
  /** A waiting person's desk: whether the viewer is the one who may decide ("your turn"), never assumed. */
  mine?: boolean;
}
export interface Network { columns: Desk[][] }
export type EdgeState = "done" | "active" | "todo";
export interface Edge { from: string; to: string; state: EdgeState; vertical: boolean }

type Limits = { ci: Limit; rework: Limit; replan: Limit };
const DESKS: readonly { id: string; role: DeskRole; kind: DeskKind; keys: readonly StepKey[]; column: number }[] = [
  { id: "owner", role: "Owner", kind: "person", keys: ["request", "g1"], column: 0 },
  { id: "planner", role: "Planner", kind: "agent", keys: ["planning"], column: 1 },
  { id: "builder", role: "Builder", kind: "agent", keys: ["building"], column: 2 },
  { id: "ci", role: "CI", kind: "system", keys: ["ci"], column: 3 },
  { id: "qa", role: "QA", kind: "agent", keys: ["qa"], column: 3 },
  { id: "verified", role: "Verified", kind: "result", keys: ["verified"], column: 3 },
  { id: "approver", role: "Approver", kind: "person", keys: ["g2"], column: 3 },
];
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
export function networkOf(steps: readonly Step[], limits: Limits, o: { decides?: "Owner" | "Approver"; mine?: boolean } = {}): Network {
  const byKey = new Map(steps.map((s) => [s.key, s]));
  const light = byKey.get("planning")?.state === "skipped";
  const columns: Desk[][] = [[], [], [], []];
  for (const d of DESKS) {
    const step = d.id === "owner" ? ownerStep(byKey) : byKey.get(d.keys[0]!)?.state ?? "todo";
    const count: DeskCount | undefined = d.id === "ci" ? { kind: "ci", ...limits.ci } : d.id === "builder" ? { kind: "rework", ...limits.rework }
      : d.id === "planner" && !light ? { kind: "replan", ...limits.replan } : undefined;
    const state = o.decides === d.role ? "waiting" : deskState(step, d.kind);
    columns[d.column]!.push({ id: d.id, role: d.role, kind: d.kind, state, ...(count ? { count } : {}), ...(state === "waiting" ? { mine: o.mine === true } : {}) });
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
  const assigned = n.columns.map((c) => c.filter((d) => d.state !== "unassigned"));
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
  // The verification column's links follow its entry, so they come last.
  return [...edges.filter((e) => !e.vertical), ...edges.filter((e) => e.vertical)];
}

const AGENTS = new Set<DeskRole>(["Owner", "Planner", "Builder", "CI", "QA", "Approver"]);
/** A desk's job name in the viewer's language (decision 19): the shared actor names, then the network's own. */
export function deskRole(t: T, d: Pick<Desk, "role">): string {
  return AGENTS.has(d.role) ? t.actor(d.role as "Owner") : t(`net.role.${d.role as "Verified"}`);
}
/** The desk's state in words. */
export const deskStateText = (t: T, d: Pick<Desk, "state" | "role" | "mine">) =>
  d.state === "waiting" && !d.mine ? t("net.state.waitingOn", { who: deskRole(t, d) }) : t(`net.state.${d.state}`);
/** The loop counter in words ("CI round 1 of 2"), only where it means something: on the desk at work, or once a round was used. */
export const deskCountText = (t: T, d: Desk) =>
  d.count && (NOW.includes(d.state) || (d.count.used > 0 && d.state !== "skipped" && d.state !== "unassigned"))
    ? t(`net.count.${d.count.kind}`, { used: d.count.used, max: d.count.max }) : null;
/** The accessible name: who, the state and the counter, in words ("Software Engineer, working, CI 1 of 2"). */
export function deskName(t: T, d: Desk): string {
  return [deskRole(t, d), deskStateText(t, d), deskCountText(t, d)].filter(Boolean).join(", ");
}
