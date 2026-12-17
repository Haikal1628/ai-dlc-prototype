import { runCost, type RunState } from "./run";

/**
 * Spend caps (DEC-066, design ruling on WB 5): per run and per day per project, checked before every agent call. A project
 * without its own cap uses the default.
 *
 * Defaults set by Alvien's ruling of 2026-12-17 ("the reasonable ones"), from the real runs of E3 and E5.6 (Sonnet, the
 * --max-budget-usd estimate): $0.06 to $0.30 a run, about $0.17 on average; a run that uses every limit (2 CI rounds, 2
 * reworks, 1 replan) is estimated at about $0.60. $1 a run stops a runaway run with room above that; $10 a day is about
 * 50 average runs. A stop parks the run for a person; the project Admin may set other caps within CAP_RANGE_CENTS.
 */
export const DEFAULT_CAPS = { runUsd: 1, dayUsd: 10 } as const;
/** What a project Admin may set, in cents (the database checks the same ranges). */
export const CAP_RANGE_CENTS = { run: { min: 10, max: 5_000 }, day: { min: 10, max: 50_000 } } as const;

export interface Caps { runUsd: number; dayUsd: number }
export const capsOf = (p: { runCapCents: number | null; dayCapCents: number | null }): Caps => ({
  runUsd: p.runCapCents == null ? DEFAULT_CAPS.runUsd : p.runCapCents / 100,
  dayUsd: p.dayCapCents == null ? DEFAULT_CAPS.dayUsd : p.dayCapCents / 100,
});

const DAY = 24 * 3_600_000;
/** Asia/Jakarta is UTC+7 all year (no daylight saving), the job time zone (kernel/jobs.ts JOB_TZ). */
const JAKARTA = 7 * 3_600_000;
export const jakartaDayStart = (now: number) => Math.floor((now + JAKARTA) / DAY) * DAY - JAKARTA;

/** What runs spent since a moment: their log entries' costs at or after it. */
export const spentSince = (runs: readonly RunState[], since: number) =>
  runs.reduce((n, r) => n + r.log.reduce((m, e) => m + (e.at >= since ? e.cost ?? 0 : 0), 0), 0);

const usd = (n: number) => `$${n.toFixed(2)}`;

/** What is left before the tighter cap, and the stop that names it, for `capped` in the engine. */
export function remaining(i: { caps: Caps; run: RunState; projectRuns: readonly RunState[]; now: number }): { usd: number; stop: string } {
  const runSpent = runCost(i.run);
  const daySpent = spentSince(i.projectRuns, jakartaDayStart(i.now));
  const runLeft = i.caps.runUsd - runSpent, dayLeft = i.caps.dayUsd - daySpent;
  const why = runLeft <= dayLeft
    ? `Run cap reached: ${usd(runSpent)} of ${usd(i.caps.runUsd)} spent on this run.`
    : `Daily cap reached: ${usd(daySpent)} of ${usd(i.caps.dayUsd)} spent in this project today.`;
  return { usd: Math.min(runLeft, dayLeft), stop: `${why} No agent call was made.` };
}
