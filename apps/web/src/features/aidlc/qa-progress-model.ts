import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { qaTicks } from "@starterkit/shared/aidlc/qa-progress";

/**
 * QA's progress goal by goal while it works (pesanan C4c, PRD 12.11 and 12.12): the approved plan's goals ticked from QA's
 * own progress lines (the engine's "QA progress" blocks, `@starterkit/shared/aidlc/qa-progress`). Progress only: the verdict
 * alone decides, and once it is in its findings replace the ticks.
 */

/** The engine's own line when a step begins (engine.ts agentStep): "QA, attempt 2." */
const QA_STARTED = /^QA, attempt ([1-9]\d*)\.$/;
const isVerdict = (e: RunEvent) => e.actor === "QA" && e.title.startsWith("QA verdict: ");

/**
 * QA's latest attempt: the number its last "Step started" gives, and whether its verdict came after it. The engine numbers
 * every start anew, a try that died included (it is logged interrupted and the next gets the next number), so the ticks of
 * one attempt are never another's.
 */
export function qaRound(events: readonly RunEvent[]): { attempt: number; judged: boolean } | null {
  let round: { attempt: number; judged: boolean } | null = null;
  for (const e of events) {
    const m = e.title === "Step started" ? QA_STARTED.exec(e.text) : null;
    if (m) round = { attempt: Number(m[1]), judged: false };
    else if (round && isVerdict(e)) round = { attempt: round.attempt, judged: true };
  }
  return round;
}

export interface QaProgress {
  attempt: number;
  /** How many goals QA has told so far. */
  told: number;
  /** Each plan goal with QA's latest word on it in this attempt; null: not told yet (never "not met"). */
  goals: { criterion: string; tick: boolean | null }[];
}

/**
 * While QA works on a plan (`live`: it is QA's turn now): its goals ticked so far. Null without a plan's goals, before QA
 * starts, once its verdict is in, and when QA's turn ended without one (a failed or stopped step): nothing stands as progress.
 */
export function qaProgress(events: readonly RunEvent[], blocks: readonly string[], plan: readonly string[] | null, live: boolean): QaProgress | null {
  const round = qaRound(events);
  if (!live || !plan?.length || !round || round.judged) return null;
  const ticks = qaTicks(blocks, round.attempt, plan.length);
  return { attempt: round.attempt, told: ticks.size, goals: plan.map((criterion, i) => ({ criterion, tick: ticks.get(i + 1) ?? null })) };
}

/**
 * The verdict's goals (indexes into `criteria`) that QA's progress in the same attempt called met and its final finding
 * calls not met: the finding wins, and the view says so. A finding is matched to a plan goal by its exact words.
 */
export function qaTurned(events: readonly RunEvent[], blocks: readonly string[], plan: readonly string[] | null, criteria: readonly { criterion: string; met: boolean }[]): Set<number> {
  const out = new Set<number>();
  const round = qaRound(events);
  if (!plan?.length || !round?.judged) return out;
  const ticks = qaTicks(blocks, round.attempt, plan.length);
  // Two goals with the same words pair with their findings in order.
  const used = new Set<number>();
  criteria.forEach((c, i) => {
    const j = plan.findIndex((p, k) => !used.has(k) && p === c.criterion.trim());
    if (j < 0) return;
    used.add(j);
    if (ticks.get(j + 1) === true && !c.met) out.add(i);
  });
  return out;
}
