import { jakartaDayStart } from "./caps";

/**
 * Audit / Run decisions (Q11, PRD "Area admin"): every decision a person took on the AI's work, from `aidlc_decisions`.
 * Zod-free, so the web reads the same words. The gates a decision is written for today: the decision route's six and the
 * kill switch (`recordDecision`); `path` and `review` are allowed by the table but nothing writes them yet.
 */
export const AUDIT_GATES = ["g1", "g2", "g3", "rollback", "answer", "parked", "kill"] as const;
export type AuditGate = (typeof AUDIT_GATES)[number];

/** What a decision did, in the table's words; each stored choice is one of them (`OUTCOME_OF`). */
export const DECISION_OUTCOMES = ["approved", "sentBack", "rejected", "answered", "tryAgain", "newPlan", "closed", "reopened", "releaseAsked", "appChecked", "released", "held", "cancelled", "rolledBack", "stopped"] as const;
export type DecisionOutcome = (typeof DECISION_OUTCOMES)[number];
const OUTCOME_OF: Readonly<Record<string, DecisionOutcome>> = {
  approve: "approved", change: "sentBack", rework: "sentBack", reject: "rejected", answer: "answered",
  resume: "tryAgain", replan: "newPlan", close: "closed", reopen: "reopened", again: "releaseAsked", checkAgain: "appChecked", release: "released", hold: "held", cancel: "cancelled",
  rollback: "rolledBack", kill: "stopped",
};
export const decisionOutcome = (choice: string): DecisionOutcome | null => OUTCOME_OF[choice] ?? null;
/** The stored choices of one outcome, for the list's filter. */
export const choicesOf = (o: DecisionOutcome): string[] => Object.keys(OUTCOME_OF).filter((c) => OUTCOME_OF[c] === o);

/**
 * "Decisions per week": the four kinds of the PRD, Release (G3 and a rollback, kontrak G3) and a request an Admin stopped,
 * so the bars count every decision the cards count.
 */
export const DECISION_SERIES = ["planApproval", "finalApproval", "question", "paused", "release", "stopped"] as const;
export type DecisionSeries = (typeof DECISION_SERIES)[number];
const SERIES_OF: Readonly<Record<AuditGate, DecisionSeries>> = {
  g1: "planApproval", g2: "finalApproval", g3: "release", rollback: "release", answer: "question", parked: "paused", kill: "stopped",
};
export const seriesOf = (gate: AuditGate): DecisionSeries => SERIES_OF[gate];

/** The AI suggestion column, from `followed_recommendation` (PRD 12.13): null when none was shown. */
export const SUGGESTIONS = ["followed", "wentAgainst", "none"] as const;
export type Suggestion = (typeof SUGGESTIONS)[number];
export const suggestionOf = (followed: boolean | null): Suggestion => (followed === null ? "none" : followed ? "followed" : "wentAgainst");

/** The KPI cards' period, and how many weeks the chart may show. */
export const DECISION_DAYS = 30;
export const DECISION_WEEKS = ["5w", "12w"] as const;
export type DecisionWeeks = (typeof DECISION_WEEKS)[number];
export const WEEKS_OF: Readonly<Record<DecisionWeeks, number>> = { "5w": 5, "12w": 12 };

const DAY = 86_400_000, WEEK = 7 * DAY;
/** The first moment of each of the last `weeks` weeks, oldest first: seven Asia/Jakarta days each, the last ending today. */
export function weekStarts(now: number, weeks: number): number[] {
  const end = jakartaDayStart(now) + DAY;
  return Array.from({ length: weeks }, (_, i) => end - (weeks - i) * WEEK);
}
/** The week a moment falls in (0 the oldest), or null outside the last `weeks` weeks. */
export function weekIndex(at: number, now: number, weeks: number): number | null {
  const end = jakartaDayStart(now) + DAY;
  if (at >= end) return null;
  const i = weeks - 1 - Math.floor((end - 1 - at) / WEEK);
  return i >= 0 ? i : null;
}

/**
 * The option a person picked for the AI's question, read from their "Question answered" event: run.ts writes its text as
 * `"<question>" Answer: <option>.`, followed by a sentence when an Admin answered through escalation. The decision row keeps
 * no reason for an answer, and a recorded run has no question row, so the event is where it stands. Null for another text.
 */
export function answerOf(text: string): string | null {
  const m = /^"[\s\S]*" Answer: ([\s\S]*?)\.(?: Decided through escalation by the project Admin; [\s\S]*)?$/.exec(text);
  return m ? m[1]! : null;
}
