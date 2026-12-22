/**
 * Insights / Results (Q9, PRD "Area admin"), zod-free values the web needs too (AGENTS.md §9). Live and practice runs are
 * never mixed in one number (design's ruling, 21 Dec 2026): "practice" is simulated and recorded runs together.
 */
export const RESULTS_RANGES = ["7d", "30d", "90d"] as const;
export type ResultsRange = (typeof RESULTS_RANGES)[number];
export const RESULTS_RANGE_DAYS: Record<ResultsRange, number> = { "7d": 7, "30d": 30, "90d": 90 };
export const RESULTS_KINDS = ["live", "practice"] as const;
export type ResultsKind = (typeof RESULTS_KINDS)[number];
/** The run sources each kind counts (aidlc_runs.source). */
export const KIND_SOURCES: Record<ResultsKind, readonly string[]> = { live: ["live"], practice: ["simulation", "recorded"] };
/** At most this many runs, the latest first, are read for one answer; past it the answer says it is capped. */
export const RESULTS_RUN_CAP = 2000;
/**
 * The steps "Where requests wait longest" names (`admin-waits.ts` splits a run's time by them). Here, beside the other
 * values, so the contract reads them without the event words (the signed-in layout never loads those).
 */
export const WAIT_STEPS = ["request", "plan", "question", "planApproval", "build", "fixTests", "fixReview", "checks", "finalApproval", "paused", "adding", "releaseApproval"] as const;
export type WaitStep = (typeof WAIT_STEPS)[number];
