import { runCost, type RunState } from "./run";

/**
 * Spend caps (DEC-066, design ruling on WB 5): per run and per day per project, checked before every agent call. A project
 * without its own cap uses the default.
 *
 * [TBD] These defaults are placeholders, not business numbers: Alvien must confirm them before live runs are turned on.
 */
export const DEFAULT_CAPS_TBD = { runUsd: 2, dayUsd: 10 } as const;
/** What a project Admin may set, in cents (the database checks the same ranges). */
export const CAP_RANGE_CENTS = { run: { min: 10, max: 5_000 }, day: { min: 10, max: 50_000 } } as const;
export const UNCONFIRMED_CAP = "Default cap, not yet confirmed.";

export interface Caps { runUsd: number; dayUsd: number; unconfirmed: boolean }
export const capsOf = (p: { runCapCents: number | null; dayCapCents: number | null }): Caps => ({
  runUsd: p.runCapCents == null ? DEFAULT_CAPS_TBD.runUsd : p.runCapCents / 100,
  dayUsd: p.dayCapCents == null ? DEFAULT_CAPS_TBD.dayUsd : p.dayCapCents / 100,
  unconfirmed: p.runCapCents == null || p.dayCapCents == null,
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
  return { usd: Math.min(runLeft, dayLeft), stop: `${why} No agent call was made.${i.caps.unconfirmed ? " This is the default cap, not yet confirmed." : ""}` };
}
