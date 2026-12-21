/**
 * Insights / Results (Q9, PRD "Area admin"): "Where requests wait longest". A run's recorded time is split by the step it
 * was in between two events: each gap belongs to the step the earlier event put the run in. Only time between recorded
 * events counts (an open run's wait since its last event is not guessed), and a review labelled after the fact is left
 * out. Pure.
 */
import type { RunEvent } from "./events";
import { parseTitle, type EventTitleKey } from "./event-titles";

export const WAIT_STEPS = ["request", "plan", "question", "planApproval", "build", "fixTests", "fixReview", "checks", "finalApproval", "paused", "adding"] as const;
export type WaitStep = (typeof WAIT_STEPS)[number];

/** The step a title puts the run in; "end" stops the count; "back" returns to the step before a question or a pause. */
const STEP_OF: Partial<Record<EventTitleKey, WaitStep | "end" | "back">> = {
  requestSent: "request", requestSnapshot: "request", rosterSet: "request",
  triage: "plan", requirementsReady: "plan", reviewReady: "plan", rerouted: "plan", movedToFull: "plan", g1Change: "plan", replan: "plan", manualReplan: "plan",
  blockingQuestion: "question", questionAnswered: "back",
  waitingG1: "planApproval",
  g1Approved: "build", designReady: "build",
  ciFailed: "fixTests", retryHigh: "fixTests", fixPushed: "fixTests",
  rework: "fixReview", securityBack: "fixReview", g2Rework: "fixReview", g2ReworkN: "fixReview",
  codePushed: "checks", ciGreen: "checks", autoTestsReady: "checks", securityClear: "checks", qaVerdict: "checks",
  waitingG2: "finalApproval",
  runParked: "paused", budgetReached: "paused", killSwitchOn: "paused", runResumed: "back",
  g2Approved: "adding",
  merged: "end", g1Rejected: "end", g2Rejected: "end", parkedClosed: "end", killed: "end",
};

/** "{gate} escalated" keeps the run waiting on the same gate, so it changes nothing; every other title not listed neither. */
export function stepTimes(events: readonly RunEvent[]): Partial<Record<WaitStep, number>> {
  const out: Partial<Record<WaitStep, number>> = {};
  const evs = events.filter((e) => !e.review).sort((a, b) => a.seq - b.seq);
  let step: WaitStep | null = null;
  let before: WaitStep | null = null;
  for (let i = 0; i < evs.length; i++) {
    const key = parseTitle(evs[i]!.title)?.key;
    const to = key ? STEP_OF[key] : undefined;
    if (to === "end") break;
    if (to === "back") { step = before ?? step; before = null; }
    else if (to === "question" || to === "paused") { if (step !== "question" && step !== "paused") before = step; step = to; }
    else if (to) step = to;
    const next = evs[i + 1];
    if (step && next && next.at > evs[i]!.at) out[step] = (out[step] ?? 0) + (next.at - evs[i]!.at);
  }
  return out;
}

/** The step with the most time over these runs, and its share of all their recorded time; null with no time at all. */
export function longestWait(runs: readonly (readonly RunEvent[])[]): { step: WaitStep; share: number } | null {
  const sum = new Map<WaitStep, number>();
  for (const evs of runs) for (const [k, ms] of Object.entries(stepTimes(evs)) as [WaitStep, number][]) sum.set(k, (sum.get(k) ?? 0) + ms);
  const total = [...sum.values()].reduce((a, b) => a + b, 0);
  if (total <= 0) return null;
  // Ties go to the earlier step in WAIT_STEPS, so the answer never depends on the order runs arrive in.
  const step = WAIT_STEPS.reduce<WaitStep | null>((best, k) => ((sum.get(k) ?? 0) > (best ? sum.get(best) ?? 0 : 0) ? k : best), null)!;
  return { step, share: sum.get(step)! / total };
}
