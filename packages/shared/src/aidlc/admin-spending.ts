import { cents, jakartaDayStart } from "./caps";
import { requestStatus } from "./lists";
import type { RunState } from "./run";
import type { Stage } from "./stages";

/**
 * Insights / Spending (Q10, PRD "Area admin"): what runs cost and when, from each run's log (the costs `spentSince` and
 * Home's budget read), zod-free so the web reads the same words. Live and practice runs are never mixed in one number.
 */

/** What happened to a request, in the plain words of the "Cost per request" table. */
export const SPEND_OUTCOMES = ["added", "running", "waiting", "paused", "rejected", "stopped"] as const;
export type SpendOutcome = (typeof SPEND_OUTCOMES)[number];
/**
 * The stages a run rests at once its change was merged: `merged` (a project without deploy settings), `live`, and
 * `rolledBack` (the release was taken out of production, the merge stands). Results counts all three as merged.
 */
export const ADDED_STAGES: readonly Stage[] = ["merged", "live", "rolledBack"];
/** Outcomes whose money went on work that didn't make it (the card "Spent on work that didn't make it"). */
export const WASTED_OUTCOMES: readonly SpendOutcome[] = ["rejected", "stopped"];

/**
 * A request's outcome from its stage and source. A recorded run (an imported log, read-only) is finished whatever its log
 * shows: added when it rests past the merge, otherwise stopped.
 */
export function spendOutcome(stage: string, source: string): SpendOutcome {
  if ((ADDED_STAGES as readonly string[]).includes(stage)) return "added";
  if (stage === "rejected") return "rejected";
  if (source === "recorded" || stage === "killed") return "stopped";
  const s = requestStatus(stage, source);
  return s === "parked" ? "paused" : s === "done" ? "stopped" : s;
}

/** How many times the change was built: the first try, then each rework and each replan, across every resume (TR-06). */
export const triesOf = (r: Pick<RunState, "totals">): number => 1 + r.totals.reworks + r.totals.replans;

const DAY = 86_400_000;

/** A run's cost between two moments, from its log entries' costs (`from` included, `to` excluded). */
export const costBetween = (r: Pick<RunState, "log">, from: number, to: number): number =>
  r.log.reduce((n, e) => n + (e.at >= from && e.at < to ? e.cost ?? 0 : 0), 0);

/**
 * Whether a step's cost was lost between two moments: the engine logs "Step interrupted, cost unknown" when it was
 * (`run.ts`, the title `metrics.ts` reads), so a sum over that time is a lower bound. The entry's time is when the engine
 * found the step lost (its next load), not when the step began: a step lost just before midnight may mark the next day.
 * The title is written out, not read from `event-titles.ts`, so the contract never pulls in the event words.
 */
export const lostBetween = (r: Pick<RunState, "log">, from: number, to: number): boolean =>
  r.log.some((e) => e.title === "Step interrupted, cost unknown" && e.at >= from && e.at < to);

/**
 * Spend per Asia/Jakarta day, from the day that holds `from` to the day that holds `now`, oldest first. `day` is the day's
 * start (epoch ms); a day past `limitUsd` is `over` (at the limit is not over, as `dayStatus`).
 */
export function spendPerDay(runs: readonly Pick<RunState, "log">[], from: number, now: number, limitUsd: number) {
  const first = jakartaDayStart(from), last = jakartaDayStart(now);
  const days: { day: number; usd: number; over: boolean }[] = [];
  for (let d = first; d <= last; d += DAY) {
    const usd = cents(runs.reduce((n, r) => n + costBetween(r, d, d + DAY), 0));
    days.push({ day: d, usd, over: usd > limitUsd });
  }
  return days;
}
