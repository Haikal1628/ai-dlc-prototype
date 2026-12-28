import { ENDED_STAGES, waitingOn, type ReviewLabel, type RunState } from "./run";

/**
 * A person's check of QA's result (PRD §11.1, `humanReview` in run.ts), as the web asks for it: when it may be given and
 * what the caller gave last. The review changes nothing in the run, so it is taken only while the run stands still: it
 * waits for a person or has ended, with no step of the worker pending. While an agent works, the worker's next save
 * would find the record moved on and do the step again.
 */
export const REVIEW_NOTE_MAX = 2000;

/** The review is taken now: no effect pending, and the run waits for a person or has ended. */
export const reviewOpen = (r: RunState): boolean => !r.applying && (ENDED_STAGES.includes(r.stage) || waitingOn(r) !== null);

/**
 * Whether Results' "Did the AI reviewer miss a problem?" can count a check, by the rule of `computeMetrics`: made before
 * QA's result was read, on work QA passed, and about QA itself (a gap in the plan is not QA's miss).
 */
export const reviewCounts = (label: ReviewLabel, blind: boolean, pass: boolean): boolean => blind && pass && (label === "confirmed" || label === "qaMissed");

/**
 * The run's own work: its log without the checks people gave of QA's result. A check may come days after the run ended, so
 * it counts in none of the run's times (how long it took, when it was added to the app, how long a decision waited).
 */
export const workLog = <E extends { review?: unknown }>(log: readonly E[]): E[] => log.filter((e) => !e.review);

/** What the API answers when the run is not standing still. */
export const REVIEW_WORKING = "The AI is working on this request now. Check the QA result once it waits for a person or has ended.";
/** What the API answers when the verdict named is not QA's latest. */
export const REVIEW_STALE = "QA judged this request again since you opened it. Reload the request and check the latest result.";

/** The caller's latest review of this verdict (the one the metrics count), or null when they gave none. */
export function reviewedAs(r: RunState, person: string, verdictSeq: number): ReviewLabel | null {
  return r.log.findLast((e) => e.review && e.person === person && e.review.verdictSeq === verdictSeq)?.review?.label ?? null;
}
