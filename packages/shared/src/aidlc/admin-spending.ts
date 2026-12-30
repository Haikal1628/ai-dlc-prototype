import { cents, jakartaDayStart } from "./caps";
import { requestStatus } from "./lists";
import { DEPLOY_STAGES, type RunState } from "./run";
import type { Stage } from "./stages";
import type { SpendOutcome } from "./spend-outcomes";
export { SPEND_OUTCOMES, type SpendOutcome } from "./spend-outcomes";

/**
 * Insights / Spending (Q10, PRD "Area admin"): what runs cost and when, from each run's log (the costs `spentSince` and
 * Home's budget read), zod-free so the web reads the same words. Live and practice runs are never mixed in one number.
 */


/**
 * The stages a run rests at once its change was merged: `merged` (a project without deploy settings), `live`, and
 * `rolledBack` (the release was taken out of production, the merge stands). Results counts all three as merged.
 */
export const ADDED_STAGES: readonly Stage[] = ["merged", "live", "rolledBack"];
/** Outcomes whose money went on work that didn't make it (the card "Spent on work that didn't make it"). */
export const WASTED_OUTCOMES: readonly SpendOutcome[] = ["rejected", "stopped"];

/**
 * A request's outcome from its stage, its source and the stage it was parked from (`from`, the run's own). A run closed
 * at a deploy step (parked at the test server, G3, the release or once live, then closed) ends `rejected`, but its change
 * stays in main, so it was added, as Results counts it. A recorded run (an imported log, read-only) is finished whatever
 * its log shows: added when it rests past the merge, otherwise stopped.
 */
export function spendOutcome(stage: string, source: string, from?: string | null): SpendOutcome {
  if ((ADDED_STAGES as readonly string[]).includes(stage)) return "added";
  if (stage === "rejected") return from && (DEPLOY_STAGES as readonly string[]).includes(from) ? "added" : "rejected";
  if (source === "recorded" || stage === "killed") return "stopped";
  const s = requestStatus(stage, source);
  return s === "parked" ? "paused" : s === "done" ? "stopped" : s;
}

/** How many times the change was built: the first try, then each rework and each replan, across every resume (TR-06). */
export const triesOf = (r: Pick<RunState, "totals">): number => 1 + r.totals.reworks + r.totals.replans;

const DAY = 86_400_000;

/**
 * The line of Insights / Spending that work in Figma has to itself (PRD Figma section): it is paid after a run may have
 * ended, so it is no entry of a run's log and no agent's of the run. A drawing counts on the day it ended.
 */
export const FIGMA_LINE = "Figma";

/** A run's cost between two moments, from its log entries' costs (`from` included, `to` excluded). */
export const costBetween = (r: Pick<RunState, "log">, from: number, to: number): number =>
  r.log.reduce((n, e) => n + (e.at >= from && e.at < to ? e.cost ?? 0 : 0), 0);

/** Spend per actor between two moments (`from` included, `to` excluded), most first; an actor with no cost is left out. */
function rawByActor(runs: readonly Pick<RunState, "log">[], from: number, to: number): Map<string, number> {
  const by = new Map<string, number>();
  for (const r of runs) for (const e of r.log) if (e.cost && e.at >= from && e.at < to) by.set(e.actor, (by.get(e.actor) ?? 0) + e.cost);
  return by;
}

export function costByActor(runs: readonly Pick<RunState, "log">[], from: number, to: number): { actor: string; usd: number }[] {
  // 0.29 * 100 is 28.999…: whole cents carry a hair of tolerance, or a clean 29 would floor to 28.
  const whole = (c: number) => Math.floor(c + 1e-9);
  const raw = [...rawByActor(runs, from, to)].map(([actor, usd]) => ({ actor, c: usd * 100 }));
  // Largest remainder: whole cents first, the cents the total still owes go to the biggest remainders, so the parts add
  // up to the total as the cards show it (cents of the sum), never a cent more or less.
  const owed = Math.round(raw.reduce((n, x) => n + x.c, 0)) - raw.reduce((n, x) => n + whole(x.c), 0);
  const extra = new Set([...raw].sort((a, b) => (b.c - whole(b.c)) - (a.c - whole(a.c)) || a.actor.localeCompare(b.actor)).slice(0, Math.max(0, owed)).map((x) => x.actor));
  // Ranked by what was really spent, so a tie in cents still puts the bigger spender first.
  return [...raw].sort((a, b) => b.c - a.c || a.actor.localeCompare(b.actor))
    .map((x) => ({ actor: x.actor, usd: (whole(x.c) + (extra.has(x.actor) ? 1 : 0)) / 100 })).filter((x) => x.usd > 0);
}

/** The actor a whole run spent most on ("Most spent on"), by the unrounded sums; null when nothing was spent. */
export function mostSpentOn(r: Pick<RunState, "log">): string | null {
  let best: [string, number] | null = null;
  for (const [actor, usd] of rawByActor([r], -Infinity, Infinity)) if (usd > 0 && (!best || usd > best[1] || (usd === best[1] && actor < best[0]))) best = [actor, usd];
  return best?.[0] ?? null;
}

/**
 * Whether a step's cost was lost between two moments: the engine logs "Step interrupted, cost unknown" when it was
 * (`run.ts`, the title `metrics.ts` reads), so a sum over that time is a lower bound. The entry's time is when the engine
 * found the step lost (its next load), not when the step began: a step lost just before midnight may mark the next day.
 * The title is written out, not read from `event-titles.ts`, so the contract never pulls in the event words.
 */
export const COST_LOST = "Step interrupted, cost unknown";
export const lostBetween = (r: Pick<RunState, "log">, from: number, to: number): boolean =>
  r.log.some((e) => e.title === COST_LOST && e.at >= from && e.at < to);

/**
 * Spend per Asia/Jakarta day, from the day that holds `from` to the day that holds `now`, oldest first. `day` is the day's
 * start (epoch ms). No day limit (PRD 1.27): the spend alone.
 */
export function spendPerDay(runs: readonly Pick<RunState, "log">[], from: number, now: number) {
  const first = jakartaDayStart(from), last = jakartaDayStart(now);
  const days: { day: number; usd: number }[] = [];
  for (let d = first; d <= last; d += DAY) days.push({ day: d, usd: cents(runs.reduce((n, r) => n + costBetween(r, d, d + DAY), 0)) });
  return days;
}
