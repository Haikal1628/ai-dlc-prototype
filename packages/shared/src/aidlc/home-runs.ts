import { jakartaDayStart } from "./caps";
import { workLog } from "./human-review";
import { ENDED_STAGES, limits, type RunState } from "./run";

/**
 * Home v4 (PRD 0.83): the Runs card, the per-project hourly bars and the typical decision wait, from the logged events
 * only (no new column). A run starts at `created`; it made it into the app at its "Merged" event; a run waiting on a
 * person is still running (design ruling, 18 Dec 2026: the legend has five states); a run whose last event is "Queued"
 * (the engine's run-slot limit) is queued.
 */
export const HOME_RANGES = ["today", "7d", "30d"] as const;
export type HomeRange = (typeof HOME_RANGES)[number];
export type DotState = "merged" | "running" | "paused" | "rejected" | "queued";
export const DOTS_MAX = 200;
export interface RunDot { runId: string; spaceId: string; number: number; projectId: string; at: number; state: DotState }
export interface Attention { runId: string; spaceId: string; number: number; kind: "qaLastTry" | "ciLastTry"; left: number }
export interface RunsBlock {
  range: HomeRange; from: number; started: number; previous: number; ended: number; merged: number; typicalMs: number | null;
  spentUsd: number | null; queued: number; dots: RunDot[]; attention: Attention | null;
}
export type Hourly = Record<DotState, number>;

/** What the block reads of a run row (the Home's `HomeRun` plus its project's space). */
export interface RunRow { id: string; projectId: string; spaceId: string; updatedAt: number; run: RunState }

const H = 3_600_000, D = 24 * H;
/** Its change is in the app: merged (no release step), or released. A rolled back one is not, so it is not counted here. */
export const inApp = (r: RunState): boolean => r.stage === "merged" || r.stage === "live";

export function dotState(r: RunState): DotState {
  // A step still to be done keeps it running: a merged run whose release starts, a live one being rolled back.
  if (inApp(r) && !r.applying) return "merged";
  if (!inApp(r) && ENDED_STAGES.includes(r.stage)) return "rejected";
  if (r.stage === "parked") return "paused";
  return r.log.at(-1)?.title === "Queued" ? "queued" : "running";
}

export function median(xs: readonly number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** The window and the one it is compared with: today against the same hours a week before; 7 and 30 days against the window before. */
export function windowOf(range: HomeRange, now: number) {
  if (range === "today") { const from = jakartaDayStart(now); return { from, prevFrom: from - 7 * D, prevTo: now - 7 * D }; }
  const len = (range === "7d" ? 7 : 30) * D;
  return { from: now - len, prevFrom: now - 2 * len, prevTo: now - len };
}

const mergedAt = (r: RunState) => inApp(r) ? (r.log.findLast((e) => e.title === "Merged")?.at ?? r.at) : null;

export function runsBlock(i: { rows: readonly RunRow[]; range: HomeRange; now: number; spentToday: number | null }): RunsBlock {
  const { from, prevFrom, prevTo } = windowOf(i.range, i.now);
  const inWin = i.rows.filter((x) => x.run.created >= from && x.run.created <= i.now).sort((a, b) => a.run.created - b.run.created || a.run.id - b.run.id);
  const previous = i.rows.filter((x) => x.run.created >= prevFrom && x.run.created < prevTo).length;
  const took = i.rows.map((x) => ({ at: mergedAt(x.run), start: x.run.created })).filter((m): m is { at: number; start: number } => m.at !== null && i.now - m.at <= 30 * D);
  const dots = inWin.map((x) => ({ runId: x.id, spaceId: x.spaceId, number: x.run.id, projectId: x.projectId, at: x.run.created, state: dotState(x.run) }));
  const attention = i.rows.filter((x) => !ENDED_STAGES.includes(x.run.stage) && x.run.stage !== "parked").map((x) => {
    const l = limits(x.run);
    const kind = l.rework.used > 0 && l.rework.max - l.rework.used === 1 ? "qaLastTry" as const : l.ci.used > 0 && l.ci.max - l.ci.used === 1 ? "ciLastTry" as const : null;
    return kind && { x, kind, left: 1 };
  }).filter((a) => !!a).sort((a, b) => b.x.run.at - a.x.run.at)[0];
  return {
    range: i.range, from, started: inWin.length, previous,
    ended: inWin.filter((x) => ENDED_STAGES.includes(x.run.stage)).length, merged: inWin.filter((x) => inApp(x.run)).length,
    typicalMs: median(took.map((m) => m.at - m.start)),
    spentUsd: i.spentToday,
    queued: i.rows.filter((x) => dotState(x.run) === "queued").length,
    dots: dots.slice(-DOTS_MAX),
    attention: attention ? { runId: attention.x.id, spaceId: attention.x.spaceId, number: attention.x.run.id, kind: attention.kind, left: attention.left } : null,
  };
}

/** 24 buckets for the last 24 hours by start hour; the last bucket is the current hour. */
export function hourly(runs: readonly RunState[], now: number): Hourly[] {
  const first = Math.floor(now / H) * H - 23 * H;
  const out: Hourly[] = Array.from({ length: 24 }, () => ({ merged: 0, running: 0, paused: 0, rejected: 0, queued: 0 }));
  for (const r of runs) {
    const k = Math.floor((r.created - first) / H);
    if (k >= 0 && k < 24 && r.created <= now) out[k]![dotState(r)]++;
  }
  return out;
}

/** The median wait of the G1 and G2 decisions taken in the last 30 days: from the event before the decision to the decision. */
export function typicalWait(runs: readonly RunState[], now: number): number | null {
  const waits: number[] = [];
  for (const r of runs) workLog(r.log).forEach((e, k, log) => {
    if (k && e.person && /^G[12]( |:)/.test(e.title) && now - e.at <= 30 * D) waits.push(e.at - log[k - 1]!.at);
  });
  return median(waits);
}
