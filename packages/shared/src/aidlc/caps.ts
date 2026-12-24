import type { RunState } from "./run";

/**
 * Spend, and the old spend caps (DEC-066). PRD 1.27 (Alvien, 22 Dec 2026): there is no cost cap any more, per run or per
 * day; what runs spend stays recorded and shown. The project settings no longer carry a cap and Home shows none.
 *
 * What is left of the caps is read only by Insights / Spending (`admin-spending.ts`, its "limit" line) and the engine's
 * terminal mode (`apps/engine/src/cli.ts`); both are owned elsewhere, so their values stay here until those change:
 * $1 a run and $10 a day by default (Alvien's ruling of 2026-12-17), or a project's own value set before PRD 1.27.
 */
export const DEFAULT_CAPS = { runUsd: 1, dayUsd: 10 } as const;
/** The old per-project range, in cents: the database still checks it on the kept columns. */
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

/** The day limit over several projects, the sum of their day caps (Insights / Spending). */
export const dayLimitUsd = (caps: readonly Caps[]): number => cents(caps.reduce((n, c) => n + c.dayUsd, 0));
