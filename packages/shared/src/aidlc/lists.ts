import { dueTime } from "./due";
import { decider, GATE, poolOf, type HomeProject, type HomeRun } from "./home";
import { workLog } from "./human-review";
import { waitingOn, type Decision, type RunState, type Stage } from "./run";

/**
 * The Decisions and Requests pages (PRD 12.4, decision 0.31): what one row of each says, read from the run the same way Home
 * and the run page read it. Pure: the API loads the rows of the viewer's spaces and the names.
 */
export const REQUEST_STATUSES = ["running", "waiting", "parked", "done"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];
/** The stages of each status but done, which is every other stage (merged, rejected, killed, a recorded run's own). */
export const STATUS_STAGES: Record<Exclude<RequestStatus, "done">, readonly Stage[]> = {
  running: ["intake", "triage", "planning", "building", "ci", "qa", "staging", "releasing"],
  waiting: ["g1", "needsInput", "verified", "g3"],
  parked: ["parked"],
};
/** A request's status on the Requests page; a recorded run (an imported log, read-only) is done whatever its log shows. */
export function requestStatus(stage: string, source: string): RequestStatus {
  if (source === "recorded") return "done";
  for (const s of ["running", "waiting", "parked"] as const) if ((STATUS_STAGES[s] as readonly string[]).includes(stage)) return s;
  return "done";
}

/**
 * A run as a list row carries it: the last event of its own work (when it last moved) and the last failure card (what a parked run's
 * sentence names) instead of the whole log, so a page of rows stays small.
 */
export function listRun(r: RunState): RunState {
  const last = workLog(r.log).at(-1), card = [...r.log].reverse().find((e) => e.card);
  // Of a product's plan a row says only what it starts from and what is being made: never the plan itself.
  const plan = r.product && { product: { from: r.product.from, answers: [], ...(r.product.doing ? { doing: r.product.doing } : {}) } };
  return { ...r, ...plan, log: [...(card && card !== last ? [card] : []), ...(last ? [last] : [])] };
}

export const DECISION_TABS = ["waitingForMe", "decidedByMe", "waitingForOthers"] as const;
export type DecisionTab = (typeof DECISION_TABS)[number];
/** The decisions a run waits on. A rollback is not one: it is taken on a live run, never waited for. */
export const DECISION_KINDS: readonly Decision[] = ["g1", "g2", "g3", "answer", "parked"];

/** A project as the Decisions page reads it: Home's, with the hours a decision may wait (the project's SLA). */
export type ListProject = HomeProject & { slaHours: number };
export interface DecisionWait {
  runId: string; projectId: string; projectName: string; spaceId: string; number: number; title: string;
  /** The decision; `role` is the viewer's for their own, else the role the run waits on. */
  kind: Decision; role: string; blocker: boolean;
  /** Who else may take it now (Waiting for me) or who may (Waiting for others), by name. */
  pool: string[];
  waitingMs: number; dueAt: number; run: RunState;
}

/** Blocker first (a parked run or an open question stops work), then the nearest deadline, the longest wait, the number. */
const order = (a: DecisionWait, b: DecisionWait) => Number(b.blocker) - Number(a.blocker) || a.dueAt - b.dueAt || b.waitingMs - a.waitingMs || a.number - b.number;

/**
 * The decisions waiting on someone: the viewer's own (the same rule as Home's "Needs your decision" and the bell) and the
 * ones the viewer can see but may not take now. Recorded runs are never decisions.
 */
export function decisionWaits(i: { viewer: string; projects: readonly ListProject[]; runs: readonly HomeRun[]; names: ReadonlyMap<string, string>; now: number }): { mine: DecisionWait[]; others: DecisionWait[] } {
  const byId = new Map(i.projects.map((p) => [p.id, p]));
  const mine: DecisionWait[] = [], others: DecisionWait[] = [];
  for (const x of i.runs) {
    const p = byId.get(x.projectId), gate = GATE[x.run.stage];
    if (!p || !gate || x.source === "recorded") continue;
    const on = waitingOn(x.run);
    if (gate === "parked" && !on) continue;
    const v = decider(p.project, i.viewer, x.run, gate, i.now);
    const pool = poolOf(p.project, i.viewer, x.run, gate, i.now, i.names);
    const w: DecisionWait = {
      runId: x.id, projectId: p.id, projectName: p.name, spaceId: p.spaceId, number: x.run.id, title: x.run.title, kind: gate,
      role: v ? v.role : (on ?? ""), blocker: gate === "parked" || gate === "answer", pool,
      waitingMs: Math.max(0, i.now - x.run.at), dueAt: dueTime(x.run, p.slaHours), run: listRun(x.run),
    };
    (v ? mine : others).push(w);
  }
  return { mine: mine.sort(order), others: others.sort(order) };
}
