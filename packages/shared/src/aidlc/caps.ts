import type { RunState } from "./run";

/**
 * Spend caps (DEC-066, design ruling on WB 5): per run and per day per project. A project without its own cap uses the
 * default. Neither stops a run: past the run's cap the engine logs "Over the cost cap" once and the Owner and Admin are told
 * (PRD 0.64, decision 20 revised); the day's cap is a status on Home for the project's Owner and Admin (Alvien's ruling of
 * 2026-12-17: "jangan berhenti otomatis biar jadi status aja").
 *
 * Defaults set by Alvien's ruling of 2026-12-17 ("the reasonable ones"), from the real runs of E3 and E5.6 (Sonnet, the
 * --max-budget-usd estimate): $0.06 to $0.30 a run, about $0.17 on average; a run that uses every limit (2 CI rounds, 2
 * reworks, 1 replan) is estimated at about $0.60. $1 a run warns of a runaway run with room above that; $10 a day is about
 * 50 average runs. The project Admin may set other caps within CAP_RANGE_CENTS.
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


/** Dollars rounded to the cent. */
export const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * The day limit over several projects: the sum of their day caps (Home's budget tile, Insights / Spending). One place, so
 * a single organisation-wide limit would be a change here only (PRD 971 vs 1714, open with Alvien on 21 Dec 2026).
 */
export const dayLimitUsd = (caps: readonly Caps[]): number => cents(caps.reduce((n, c) => n + c.dayUsd, 0));

/** A project's spend today (Asia/Jakarta) against its day cap: a status, never a stop. At the cap is not over it. */
export function dayStatus(caps: Caps, projectRuns: readonly RunState[], now: number): { spentUsd: number; capUsd: number; over: boolean } {
  const spent = cents(spentSince(projectRuns, jakartaDayStart(now)));
  return { spentUsd: spent, capUsd: caps.dayUsd, over: spent > caps.dayUsd };
}
