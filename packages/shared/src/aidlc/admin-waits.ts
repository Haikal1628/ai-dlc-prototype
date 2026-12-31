/**
 * Insights / Results (Q9, PRD "Area admin"): "Where requests wait longest". A run's recorded time is split by the step it
 * was in between two events: each gap belongs to the step the earlier event put the run in. Only time between recorded
 * events counts (an open run's wait since its last event is not guessed), and a review labelled after the fact is left
 * out. Pure. Merging ends the run's own work; a run that deploys then waits for the release decision (G3, kontrak G3)
 * from "Waiting for G3" until it is released or cancelled: a hold keeps it waiting (design, 22 Dec 2026).
 */
import type { RunEvent } from "./events";
import { WAIT_STEPS, type WaitStep } from "./admin-results";
import { EVENT_TITLES, parseTitle, type EventTitleKey } from "./event-titles";

/**
 * The step a title puts the run in; "end" stops the count; "none" counts nothing until a later step (the test server
 * starting, production after a release); "back" returns to the step before a question or a pause.
 */
const STEP_OF: Partial<Record<EventTitleKey, WaitStep | "end" | "none" | "back" | "again">> = {
  requestSent: "request", requestSnapshot: "request", rosterSet: "request",
  triage: "plan", requirementsReady: "plan", reviewReady: "plan", rerouted: "plan", movedToFull: "plan", g1Change: "plan", replan: "plan", manualReplan: "plan",
  blockingQuestion: "question", questionAnswered: "back",
  waitingG1: "planApproval",
  g1Approved: "build", designReady: "build",
  ciFailed: "fixTests", retryHigh: "fixTests", retryAgain: "fixTests", fixPushed: "fixTests", fixPushedAt: "fixTests",
  rework: "fixReview", securityBack: "fixReview", g2Rework: "fixReview", g2ReworkN: "fixReview",
  codePushed: "checks", codePushedAt: "checks", ciGreen: "checks", ciUntried: "checks", stillUntried: "checks", checkedAgain: "checks", autoTestsReady: "checks", securityClear: "checks", qaVerdict: "checks",
  waitingG2: "finalApproval",
  runParked: "paused", budgetReached: "paused", killSwitchOn: "paused", runResumed: "back",
  g2Approved: "adding",
  merged: "none", waitingG3: "releaseApproval", g3Released: "none", g3Held: "releaseApproval", g3Cancelled: "none", releaseNotStarted: "none", releaseAsked: "none",
  g1Rejected: "end", g2Rejected: "end", parkedClosed: "end", requestReopened: "again", killed: "end",
};

/** "{gate} escalated" keeps the run waiting on the same gate, so it changes nothing; every other title not listed neither. */
export function stepTimes(events: readonly RunEvent[]): Partial<Record<WaitStep, number>> {
  const out: Partial<Record<WaitStep, number>> = {};
  const evs = events.filter((e) => !e.review).sort((a, b) => a.seq - b.seq);
  let step: WaitStep | null = null;
  // A question or a pause interrupts a step, and its answer or resume returns to what it interrupted; they nest (a run
  // parked while a question is open resumes to the question). Each entry is [the interruption, the step before it]; a
  // second pause while paused is the same interruption.
  const open: [WaitStep, WaitStep | null][] = [];
  // After the merge only the release decision counts: a park between steps there (deploy not ready, a rollback that
  // failed after Live) is not the request waiting to be delivered.
  let merged = false;
  for (let i = 0; i < evs.length; i++) {
    const key = parseTitle(evs[i]!.title)?.key;
    const to = key ? STEP_OF[key] : undefined;
    // A closed request counts for no step while it is closed; reopened (PRD 1.38), it is in the pause it was closed in.
    if (to === "end") { if (!evs.slice(i).some((e) => e.title === EVENT_TITLES.requestReopened || e.title === EVENT_TITLES.releaseAsked)) break; step = null; continue; }
    if (key === "merged") merged = true;
    if (to === "back") {
      // A resume ends the pause, an answer the question, wherever it sits; the run goes back to the newest one still open.
      const ends = key === "runResumed" ? "paused" : "question";
      const at = open.findLastIndex(([kind]) => kind === ends);
      if (at < 0) step = open.length ? open.at(-1)![0] : null;
      else { const [, prior] = open.splice(at, 1)[0]!; step = at === open.length ? prior : open.at(-1)![0]; if (at < open.length) open[at]![1] = prior; }
    } else if (to === "again") step = open.at(-1)?.[0] ?? "paused";
    else if (to === "question" || to === "paused") { if (step !== to) open.push([to, step]); step = merged && step === null ? null : to; }
    // A version released again (PRD 19.6) leaves whatever stopped it before behind.
    else if (to === "none") { step = null; if (key === "releaseAsked") open.length = 0; }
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
