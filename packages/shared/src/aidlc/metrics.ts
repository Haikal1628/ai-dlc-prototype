/**
 * The five decision metrics of PRD §11.1, computed from event logs only (no run state), per project and in total. Until
 * real pilot runs exist these are exploration numbers from stub and recorded runs, and say so (METRICS_LABEL). Pure.
 */
import type { RunEvent } from "./events";

/** How "human minutes" is named wherever it is shown: waiting time, never effort (design ruling on E5.4). */
export const HUMAN_WAIT_LABEL = "Waiting on people per delivery (proxy; active effort not measured)";
export const METRICS_LABEL = "Exploration numbers from stub and recorded runs, not a measurement of the pilot.";

/** One run's log, the project it belongs to and the task it attempts (runs of one task are compared by pass^3). */
export interface RunLog { project: string; run: number; task: string; events: RunEvent[] }

export interface Metrics {
  label: string;
  runs: number;
  /** Runs that ended (merged, rejected, closed, killed) or rest parked; open runs are left out of the rates. */
  settled: number;
  open: number;
  delivered: number;
  /** VDR: delivered / settled, null with nothing settled. */
  vdr: number | null;
  /** Delivered runs by how often a person sent the checked work back first: never, and once at most (the goals of PRD §11.1). */
  approved: { asIs: number; oneRound: number };
  /** Every run's cost, failed attempts included (USD). */
  cost: number;
  /** A step was interrupted with its cost unknown: cost and CVD are lower bounds. */
  costLowerBound: boolean;
  /** CVD: cost / delivered, null with no delivery. */
  cvd: number | null;
  /**
   * Blind reviews only, each against the verdict it judged: "QA missed" is a defect, "confirmed" is clean, an AC gap is
   * left out (the criteria's miss, not QA's). Rate null ("not measured") with no PASS labelled.
   */
  qa: { passDefect: number; passClean: number; notPassDefect: number; notPassClean: number; labelled: number; falsePassRate: number | null };
  /** Reviews (blind or not) that found a defect the acceptance criteria did not cover. */
  acGap: { reviews: number; gaps: number; rate: number | null };
  /** Person decisions on delivered runs, from the request to the merge. */
  humanDecisions: number;
  /** How long delivered runs waited on people (each decision's time since the event before it), per delivery. A proxy. */
  humanWaitMinutesPerDelivery: number | null;
  /** Tasks with at least three runs; passed when the first three all reached a verified pull request. `triesPassed`: of those 3 x tasks runs. */
  pass3: { tasks: number; passed: number; triesPassed: number; rate: number | null };
}

type Status = "merged" | "rejected" | "killed" | "parked" | "open";
function status(evs: RunEvent[]): Status {
  if (evs.some((e) => e.title === "Merged")) return "merged";
  // A closed run that was reopened (PRD 1.38) is what it became since.
  const last = (re: RegExp) => evs.findLastIndex((e) => re.test(e.title));
  if (evs.some((e) => /^(G1 rejected|G2 rejected)$/.test(e.title)) || last(/^Parked run closed$/) > last(/^Request reopened$/)) return "rejected";
  if (evs.some((e) => e.title === "Kill switch")) return "killed";
  const park = evs.findLastIndex((e) => e.title === "Run parked");
  const back = evs.findLastIndex((e) => /^(Run resumed|Manual replan)$/.test(e.title));
  return park > back ? "parked" : "open";
}
const reachedVerified = (evs: RunEvent[]) => evs.some((e) => e.title === "QA verdict: PASS");
/**
 * How often a person sent work back that QA had passed: changes asked for at the final approval, a new plan, or the full
 * path. What was asked before QA's first pass (a plan's changes, an answer) is no revision of the result.
 */
function sentBack(evs: RunEvent[]): number {
  const checked = evs.findIndex((e) => e.title === "QA verdict: PASS");
  return checked < 0 ? 0 : evs.slice(checked).filter((e) => e.person && /^(G2: rework requested.*|Manual replan|Moved to the full path)$/.test(e.title)).length;
}
const ratio = (a: number, b: number) => (b > 0 ? a / b : null);

function measure(logs: RunLog[]): Metrics {
  const runs = logs.map((l) => ({ ...l, events: [...l.events].sort((a, b) => a.seq - b.seq) })).map((l) => ({ ...l, status: status(l.events) }));
  const delivered = runs.filter((r) => r.status === "merged");
  const settled = runs.filter((r) => r.status !== "open").length;
  const cost = runs.reduce((n, r) => n + r.events.reduce((m, e) => m + (e.cost ?? 0), 0), 0);
  const qa = { passDefect: 0, passClean: 0, notPassDefect: 0, notPassClean: 0, labelled: 0, falsePassRate: null as number | null };
  const acGap = { reviews: 0, gaps: 0, rate: null as number | null };
  for (const r of runs) {
    // One review per (verdict, reviewer), the latest wins; every review stays in the log (design ruling on 282ced2).
    const latest = new Map<string, RunEvent>();
    for (const e of r.events) if (e.review) latest.set(`${e.review.verdictSeq}\u0000${e.person ?? ""}`, e);
    for (const e of latest.values()) {
      if (!e.review || e.review.label === "retracted") continue;
      acGap.reviews++;
      if (e.review.label === "acGap") { acGap.gaps++; continue; }
      const judged = r.events.find((x) => x.seq === e.review!.verdictSeq && x.title.startsWith("QA verdict: "));
      if (!e.review.blind || !judged) continue;
      const pass = judged.title === "QA verdict: PASS", defect = e.review.label === "qaMissed";
      qa.labelled++;
      if (pass && defect) qa.passDefect++;
      else if (pass) qa.passClean++;
      else if (defect) qa.notPassDefect++;
      else qa.notPassClean++;
    }
  }
  acGap.rate = ratio(acGap.gaps, acGap.reviews);
  qa.falsePassRate = ratio(qa.passDefect, qa.passDefect + qa.passClean);
  let decisions = 0, waitMs = 0;
  for (const r of delivered) {
    const merge = r.events.findIndex((e) => e.title === "Merged");
    r.events.slice(0, merge).forEach((e, i, all) => {
      if (e.source !== "human" || e.review) return;
      decisions++;
      // The time a request was closed (PRD 1.38) is nobody's wait.
      if (i > 0 && e.title !== "Request reopened") waitMs += e.at - all[i - 1]!.at;
    });
  }
  const tasks = new Map<string, typeof runs>();
  for (const r of runs) tasks.set(`${r.project}\u0000${r.task}`, [...(tasks.get(`${r.project}\u0000${r.task}`) ?? []), r]);
  const triples = [...tasks.values()].filter((t) => t.length >= 3).map((t) => [...t].sort((a, b) => a.run - b.run).slice(0, 3));
  const passed = triples.filter((t) => t.every((r) => reachedVerified(r.events))).length;
  const back = delivered.map((r) => sentBack(r.events));
  return {
    label: METRICS_LABEL, runs: runs.length, settled, open: runs.length - settled, delivered: delivered.length, vdr: ratio(delivered.length, settled),
    approved: { asIs: back.filter((n) => n === 0).length, oneRound: back.filter((n) => n <= 1).length },
    acGap, cost, costLowerBound: runs.some((r) => r.events.some((e) => e.title === "Step interrupted, cost unknown")), cvd: ratio(cost, delivered.length), qa,
    humanDecisions: decisions, humanWaitMinutesPerDelivery: delivered.length ? waitMs / 60_000 / delivered.length : null,
    pass3: { tasks: triples.length, passed, triesPassed: triples.flat().filter((r) => reachedVerified(r.events)).length, rate: ratio(passed, triples.length) },
  };
}

export function computeMetrics(logs: RunLog[]): { total: Metrics; byProject: Record<string, Metrics> } {
  const byProject: Record<string, Metrics> = {};
  for (const p of [...new Set(logs.map((l) => l.project))].sort()) byProject[p] = measure(logs.filter((l) => l.project === p));
  return { total: measure(logs), byProject };
}
