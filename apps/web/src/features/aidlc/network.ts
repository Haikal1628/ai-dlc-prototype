import { limits, steps, waitingOn, type Actor, type Agent, type Limit, type Policy, type RunState, type Step, type StepKey, type StepState } from "@starterkit/shared/aidlc/run";
import { toEvents, type RunEvent } from "@starterkit/shared/aidlc/events";
import { runEnded } from "./detail-model";
import type { T } from "./i18n";
import { roleRail, type RailRole, type RailState } from "./role-rail";
import { stood, TOOK_OVER } from "./run-place";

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
/** `asking`: an agent whose question waits for a person's answer. */
export type DeskState = "done" | "working" | "asking" | "waiting" | "todo" | "skipped" | "stopped" | "unassigned";
export interface DeskCount { kind: "ci" | "rework" | "replan"; used: number; max: number }
export interface Desk {
  id: string; role: DeskRole; kind: DeskKind; state: DeskState; count?: DeskCount;
  /** A waiting person's desk: whether the viewer is the one who may decide ("your turn"), never assumed. */
  mine?: boolean;
  /** The task at work, from the latest task list ("task 3 of 4"). */
  task?: number; of?: number;
  /**
   * The work came back past this desk to the Software Engineer now fixing it, with its round (0 used: the limits were reset
   * by a person since). `by`: on the gate alone, the later check that sent it back; the gate's own checks passed then.
   */
  sentBack?: { used: number; max: number; by?: Check };
  /** Not started in this round, though the log shows it ran in an earlier one. */
  again?: true;
  /** A role retired in PRD 1.06 at work on an old run: this desk took its job over, and says who really works. */
  as?: Agent;
  /** A person a stopped run waits on before the work reached them: nothing was handed to them. */
  ahead?: true;
}
export interface Network {
  columns: Desk[][];
  /** The check whose finding is being fixed, or a person who asked for the fix at the final approval. */
  back?: Check | "person";
  /** Parked or ended: nothing moves and no one pulses. */
  still?: true;
  /** Ended: nothing more will be handed over. */
  ended?: true;
  /** The plan at work is a new one after the checks, which the System Analyst gave straight to the Software Engineer. */
  replanned?: true;
}
export type EdgeState = "done" | "active" | "todo";
export interface Edge {
  from: string; to: string; state: EdgeState;
  /** The work came back on this line: it turns amber and its dot runs towards `from`. Never a line of its own (decision 22). */
  back?: true;
  /** Not handed over in this round, though the log shows an earlier one was. */
  again?: true;
  /** Never handed over: the run ended first. */
  over?: true;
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
export const ROLE_OF = Object.fromEntries(DESKS.map((d) => [d.id, d.role])) as Record<string, DeskRole>;
const RAIL: Record<RailState, DeskState> = { done: "done", now: "working", asking: "asking", stopped: "stopped", next: "todo", later: "todo", skipped: "unassigned" };
const NOW: readonly DeskState[] = ["working", "asking", "waiting", "stopped"];
/** Where work is moving now; a stopped (parked) desk is reached, but nothing moves into it. */
const MOVING: readonly DeskState[] = ["working", "waiting"];

/** A step's state as a desk's: a person at the current step is waited on, anyone else there is working. */
function deskState(s: StepState, kind: DeskKind): DeskState {
  if (s === "current") return kind === "person" ? "waiting" : "working";
  return s;
}

/** The Owner's desk carries the request, G1 and G3: done with the request once it is sent, unless a gate waits or stopped there. */
function ownerStep(byKey: ReadonlyMap<StepKey, Step>): StepState {
  const request = byKey.get("request")?.state ?? "todo", g1 = byKey.get("g1")?.state;
  if (request !== "done") return request;
  return g1 === "current" || g1 === "stopped" ? g1 : byKey.get("g3")?.state === "current" ? "current" : "done";
}

export interface NetworkOptions {
  /**
   * The person the run waits on (`waitingOn`, PRD §12.10.2 "Penanda giliran"): their desk is waited on. Null: no one, so a
   * gate whose decision is being applied is no one's turn. Omitted: G1, G2 and G3 say it from the steps.
   */
  decides?: "Owner" | "Approver" | null;
  /** The viewer may take the decision a person's desk waits on (the gate's block is null for them). */
  mine?: boolean;
  /** The run's role rail (`roleRail`); each agent's desk is then its rail state, a role off the run not assigned. */
  rail?: readonly RailRole[];
  /** The check that sent the work back last (`sentBackBy`, from the log); omitted (no log at hand), the counters say. */
  sentBackBy?: Check | "person" | null;
  /** The desks that ran before, from the log (`ranBefore`); omitted, the counters say so for the build and its checks. */
  ran?: ReadonlySet<string>;
  ended?: boolean;
  /** The latest plan is a new one after the checks (`replanned`, from the log). */
  replanned?: boolean;
}
export function networkOf(steps: readonly Step[], limits: Limits, o: NetworkOptions = {}): Network {
  const byKey = new Map(steps.map((s) => [s.key, s]));
  const light = byKey.get("planning")?.state === "skipped";
  const columns: Desk[][] = [[], [], [], [], [], [], []];
  for (const d of DESKS) {
    const onRail = d.kind === "agent" ? o.rail?.find((x) => x.agent === d.role) : undefined;
    const count: DeskCount | undefined = d.id === "ci" ? { kind: "ci", ...limits.ci } : d.id === "builder" ? { kind: "rework", ...limits.rework }
      : d.id === "planner" && !light ? { kind: "replan", ...limits.replan } : undefined;
    // An old run's retired role at work shows on the desk that does its job today, under its own name.
    const old = o.rail?.find((x) => (TOOK_OVER as Partial<Record<Agent, Agent>>)[x.agent] === d.role && NOW.includes(RAIL[x.state]));
    let state: DeskState;
    if (old) state = RAIL[old.state];
    else if (d.id === "planner" && light) state = "skipped";
    else if (onRail) state = RAIL[onRail.state];
    else if (!d.keys.length) state = "unassigned";
    else state = deskState(d.id === "owner" ? ownerStep(byKey) : byKey.get(d.keys[0]!)?.state ?? "todo", d.kind);
    // The turn, where the caller knows it, over what the step alone says: a gate already decided is done.
    const ahead = o.decides === d.role && state === "todo";
    if (o.decides === d.role) state = "waiting";
    else if (o.decides !== undefined && state === "waiting") state = "done";
    const again = state === "todo" && (o.ran ? o.ran.has(d.id) : (d.id === "ci" || d.id === "builder") && limits.ci.used + limits.rework.used + limits.replan.used > 0);
    const task = !old && onRail?.state === "now" && onRail.task != null ? { task: onRail.task, of: onRail.of! } : {};
    columns[d.column]!.push({ id: d.id, role: d.role, kind: d.kind, state, ...(count ? { count } : {}), ...task, ...(state === "waiting" ? { mine: o.mine === true } : {}),
      ...(old ? { as: old.agent } : {}), ...(ahead ? { ahead } : {}), ...(again ? { again } : {}) });
  }
  // Sent back: while the Software Engineer fixes, the check that sent the work back, with its rounds (Security's and QA's
  // both count as rework).
  const all = columns.flat(), at = (id: string) => all.find((d) => d.id === id)!;
  let back: Network["back"];
  if (at("builder").state === "working" && !at("builder").as) {
    const by = o.sentBackBy !== undefined ? o.sentBackBy : limits.rework.used > 0 ? "qa" : limits.ci.used > 0 ? "ci" : null;
    const round = by === "ci" ? limits.ci : limits.rework;
    if (by === "person") back = by;
    else if (by && at(by).state !== "unassigned") {
      back = by;
      Object.assign(at(by), { sentBack: { used: round.used, max: round.max }, again: undefined });
      // Security and QA run only after the gate let the change through: it passed, and the work went back past it.
      if (by !== "ci") Object.assign(at("ci"), { state: "done", again: undefined, sentBack: { used: round.used, max: round.max, by } });
    }
  }
  const still = steps.some((s) => s.state === "stopped");
  return { columns, ...(back ? { back } : {}), ...(still || o.ended ? { still: true } : {}), ...(o.ended ? { ended: true } : {}), ...(o.replanned ? { replanned: true } : {}) };
}

/**
 * Lines: every assigned desk to every assigned desk in the next column. A desk not assigned or skipped gets and gives
 * nothing, so it has no line, and a column whose every desk is off the run is passed over. The handoff into the desk at work
 * (or waited on) is active; one the work is beyond is done, and so is the one into a stopped or asking desk: nothing moves
 * while a run is parked; anything else is not yet. Sent back, the line between the Software Engineer and the gate, and the
 * one from the gate to the check that sent it back, run back instead, and nothing else moves; nor does anything when a
 * person asked for the fix, which no line carries. A new plan after the checks passes the Solution Architect and the UI/UX
 * Designer by: their lines were used in an earlier round, and only one straight from the System Analyst carries it.
 */
export function edgesOf(n: Network): Edge[] {
  const assigned = n.columns.map((c) => c.filter((d) => d.state !== "unassigned" && d.state !== "skipped")).filter((c) => c.length > 0);
  // The Owner has handed the request on once it is sent, also while a later decision waits on them.
  const given = (d: Desk) => (d.id === "owner" ? d.state !== "todo" : d.state === "done");
  const edge = (a: Desk, b: Desk): Edge => {
    const e = { from: a.id, to: b.id };
    if (n.back && n.back !== "person" && ((a.id === "builder" && b.id === "ci") || (a.id === "ci" && b.id === n.back))) return { ...e, state: "active", back: true };
    if (n.replanned && b.state !== "todo" && (b.id === "designer" || (b.id === "builder" && a.id !== "planner"))) return { ...e, state: "done", again: true };
    if (MOVING.includes(b.state) && given(a) && !n.still && !n.back) return { ...e, state: "active" };
    if (b.state === "done" || (NOW.includes(b.state) && given(a) && !b.ahead)) return { ...e, state: "done" };
    return { ...e, state: "todo", ...(b.again || (b.sentBack && !b.sentBack.by) ? { again: true as const } : n.ended ? { over: true as const } : {}) };
  };
  return assigned.slice(0, -1).flatMap((col, i) => col.flatMap((a) => assigned[i + 1]!.map((b) => edge(a, b))));
}

/** What each desk leaves in the log once it has run. */
const RAN: readonly [string, (e: RunEvent) => boolean][] = [
  ["planner", (e) => e.actor === "Planner" && e.title.endsWith("ready")], ["architect", (e) => e.actor === "Architect" && e.title.endsWith("ready")],
  ["designer", (e) => e.actor === "Designer" && e.title.endsWith("ready")], ["builder", (e) => e.actor === "Builder" && /pushed|^Change set aside$/.test(e.title)],
  ["ci", (e) => e.actor === "CI" && /^CI (green|failed)/.test(e.title)], ["security", (e) => !!e.security],
  ["qa", (e) => e.actor === "QA" && e.title.startsWith("QA verdict")], ["approver", (e) => !!e.person && /^G2( |:)/.test(e.title)],
];
export const ranBefore = (log: readonly RunEvent[]): ReadonlySet<string> => new Set(RAN.filter(([, is]) => log.some(is)).map(([id]) => id));

/**
 * A run's network from the run itself: its steps, limits and role rail, the person it waits on, and what its own log says
 * came back or ran before. `recorded`: only a log to read, nothing moves on it.
 */
export function networkOfRun(run: RunState, o: { tasks?: { done: number; total: number } | null; mine?: boolean; recorded?: boolean; policy?: Policy } = {}): Network {
  const r = stood(run, o.recorded), log = toEvents(r);
  // A decision being applied is taken, unless the run parked meanwhile. The Admin's seat is the final approval's desk.
  const waits = r.applying && r.stage !== "parked" ? null : waitingOn(r);
  return networkOf(steps(r), limits(r, o.policy), {
    decides: waits === "Admin" ? "Approver" : waits, mine: o.mine, rail: roleRail(r, o.tasks ?? null), sentBackBy: sentBackBy(log), ran: ranBefore(log), ended: runEnded(r.stage), replanned: replanned(log),
  });
}

/**
 * Who sent the work back last, read back from the end of the log: a check, or a person at the final approval; null once
 * something else led to the work at hand: a green CI, a new plan, or a change the gate undid.
 */
export function sentBackBy(log: readonly RunEvent[]): Check | "person" | null {
  for (const e of [...log].sort((a, b) => b.seq - a.seq)) {
    if (e.person && e.title.startsWith("G2: rework requested")) return "person";
    if (e.title === "Change outside the area") return null;
    if (e.actor === "CI" && e.title.startsWith("CI failed")) return "ci";
    if (e.security) { if (e.security.returned) return "security"; continue; }
    if (e.actor === "QA" && e.title.startsWith("QA verdict")) return e.title === "QA verdict: FAIL" ? "qa" : null;
    if (e.actor === "Planner" || (e.actor === "CI" && e.title === "CI green")) return null;
  }
  return null;
}

/** Whether the plan at work is the System Analyst's new one after the checks (run.ts "Replan ready"), which skips a review. */
export const replanned = (log: readonly RunEvent[]): boolean =>
  log.findLast((e) => /^(Replan |Manual replan$|G1: changes requested|(Rerouted|Moved) to the full path|Goal Baseline, spec)/.test(e.title))?.title === "Replan ready";

/** What a line carried (PRD §12.10.2 "Klik garis"): the artifacts, their versions (sha256) and when, as the log has them. */
export interface Handed {
  what: "files" | "request" | "code" | "checks" | "findings" | "evidence";
  at: number; seq: number; from?: Agent; to?: Agent; files: { path: string; version: string }[];
}
/**
 * The latest thing handed over on a line, from the run's log only; null when the log records none. Between agents it is
 * the engine's handoff event (PRD §4.5.3 point 3), named by who it really went from and to: the System Analyst's handoff
 * to the Solution Architect, in the same column, shows on the line out of the System Analyst. The request, the pushed
 * change, the failed checks and the evidence bundle have no handoff event: their own event says when.
 */
export function handedOn(e: Edge, log: readonly RunEvent[]): Handed | null {
  const last = (is: (x: RunEvent) => boolean) => log.reduce<RunEvent | null>((a, x) => (is(x) && (!a || x.seq > a.seq) ? x : a), null);
  const files = (is: (h: NonNullable<RunEvent["handoff"]>, x: RunEvent) => boolean): Handed | null => {
    const x = last((y) => !!y.handoff && is(y.handoff, y));
    return x ? { what: "files", at: x.at, seq: x.seq, from: x.handoff!.from, to: x.handoff!.to, files: x.handoff!.artifacts } : null;
  };
  const plain = (what: Handed["what"], x: RunEvent | null, from?: Agent): Handed | null => (x ? { what, at: x.at, seq: x.seq, ...(from ? { from } : {}), files: [] } : null);
  const role = (id: string) => ROLE_OF[id] as Agent;
  if (e.back) {
    const by = sentBackBy(log);
    if (by === "ci") return plain("checks", last((x) => x.actor === "CI" && x.title.startsWith("CI failed")));
    if (!by || by === "person") return null;
    // The finding itself came back; its files follow when the Software Engineer starts. Older files are an older round's.
    const found = last((x) => (by === "qa" ? x.actor === "QA" && x.title.startsWith("QA verdict") : !!x.security));
    const h = files((y) => y.from === role(by) && y.to === "Builder"), seq = last((x) => x.handoff?.from === role(by) && x.handoff.to === "Builder")?.seq ?? 0;
    return h && seq > (found?.seq ?? 0) ? h : plain("findings", found, role(by));
  }
  if (e.from === "owner") {
    // What reaches the Solution Architect is the System Analyst's plan, once it is handed on; before that, the request is all.
    return (e.to === "architect" ? files((h) => h.to === "Architect") : null) ?? plain("request", last((x) => x.actor === "Owner" && x.title === "Request sent"));
  }
  if (e.from === "builder") {
    const push = last((x) => x.actor === "Builder" && /^(Fix|Code and self-tests) pushed/.test(x.title));
    const h = last((x) => x.handoff?.from === "Builder");
    const code = plain("code", push, "Builder");
    // The handoff follows its push; one from before it belongs to an older round.
    return code && { ...code, files: h && h.seq > push!.seq ? h.handoff!.artifacts : [] };
  }
  if (e.from === "ci") {
    // Behind the latest green CI is an older round's handoff: it answers only for a line this round has not reached.
    const green = e.state === "todo" ? 0 : last((x) => x.actor === "CI" && x.title === "CI green")?.seq ?? 0;
    return files((h, x) => h.to === role(e.to) && x.seq > green);
  }
  if (e.from === "qa") return plain("evidence", last((x) => x.title === "Verified PR: waiting for G2"), "QA");
  const own = last((x) => x.handoff?.from === role(e.from));
  // A new plan after the checks goes straight from the System Analyst to the Software Engineer.
  const replan = e.to === "builder" && !e.again ? last((x) => x.handoff?.from === "Planner" && x.handoff.to === "Builder") : null;
  return replan && replan.seq > (own?.seq ?? 0) ? files((h) => h.from === "Planner" && h.to === "Builder") : files((h) => h.from === role(e.from));
}
/**
 * What is true of something the log has on a line this round has not reached, or has passed by: the request went out when the run began, the
 * files went to someone else first, or, only when the log shows they were given to this very desk before, an earlier round.
 */
export function lineNote(e: Edge, h: Handed): "sent" | "elsewhere" | "earlier" | null {
  if (e.state !== "todo" && !e.again) return null;
  return h.what === "request" ? "sent" : h.to && h.to !== ROLE_OF[e.to] ? "elsewhere" : "earlier";
}

/** A desk's job name in the viewer's language (decision 19): the shared actor names; the gate says what it is. */
export function deskRole(t: T, d: Pick<Desk, "role">): string {
  return d.role === "CI" ? t("net.role.CI") : t.actor(d.role);
}
/** The desk's state in words; an old run's retired role at work is named, so the desk never claims its work. */
export function deskStateText(t: T, d: Pick<Desk, "state" | "role" | "kind" | "mine" | "sentBack" | "again" | "as">): string {
  if (d.sentBack) return d.sentBack.by ? t("net.state.passedBack", { who: t.actor(ROLE_OF[d.sentBack.by] as Agent) }) : t("net.state.sentBack");
  if (d.again) return t(d.kind === "person" ? "net.state.decidedBefore" : "net.state.ranBefore");
  const words = d.state === "waiting" && !d.mine ? t("net.state.waitingOn", { who: deskRole(t, d) }) : t(`net.state.${d.state}`);
  return d.as ? t("net.state.as", { who: t.actor(d.as), state: words }) : words;
}
/** The loop counter in words ("CI round 1 of 2"), only where it means something: on the desk at work, or once a round was used. */
export const deskCountText = (t: T, d: Desk) =>
  d.sentBack ? (d.sentBack.used > 0 ? t(d.id === "ci" && !d.sentBack.by ? "net.count.ci" : "net.count.rework", { used: d.sentBack.used, max: d.sentBack.max }) : null)
    : d.count && !d.as && (NOW.includes(d.state) || (d.count.used > 0 && d.state !== "skipped" && d.state !== "unassigned"))
    ? t(`net.count.${d.count.kind}`, { used: d.count.used, max: d.count.max }) : null;
/** Each desk's latest events ("Recent activity"): newest first, three at most, by the actor who wrote them; a retired role under its own id. */
const DESK_OF: Partial<Record<Actor, string>> = { ...Object.fromEntries(DESKS.map((d) => [d.role, d.id])), BusinessAnalyst: "BusinessAnalyst", TestAutomation: "TestAutomation" };
export function recentByDesk(log: readonly RunEvent[], words: (e: RunEvent) => string): Record<string, { text: string; at: number; seq: number }[]> {
  const out: Record<string, { text: string; at: number; seq: number }[]> = {};
  for (const e of [...log].sort((a, b) => b.seq - a.seq)) {
    const id = DESK_OF[e.actor];
    if (!id || (out[id]?.length ?? 0) >= 3) continue;
    (out[id] ??= []).push({ text: words(e), at: e.at, seq: e.seq });
  }
  return out;
}
/** The short status line: the state, then the task at work, the counter, or what the role made ("Working · task 3 of 4"). */
export function deskStatus(t: T, d: Desk): string {
  if (d.state === "unassigned") return t("net.legend.unassigned");
  if (d.sentBack) return d.sentBack.used > 0 ? t("net.back", { used: d.sentBack.used, max: d.sentBack.max }) : upper(t("net.state.sentBack"));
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
export const lineStateText = (t: T, e: Edge) => t(e.back ? "net.line.back" : e.again ? "net.line.again" : e.over ? "net.line.over" : `net.line.${e.state}`);
/** A line's accessible name: from whom, to whom, and its state in words. */
export const lineName = (t: T, e: Edge) => `${lineTitle(t, e)}, ${lineStateText(t, e)}`;
