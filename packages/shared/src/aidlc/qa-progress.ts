/**
 * QA's progress goal by goal while it works (pesanan C4c, PRD 12.11 and 12.12: the criteria ticked one by one). QA writes
 * one line in its own message after judging each criterion of the approved plan; the engine reads those lines from QA's
 * own text only (claude.ts `agentWatcher`, never a tool's answer, a file or the diff) and passes each as one block of its
 * own. The web ticks the goals from those blocks. Progress only: no event, gate or decision reads it; QA's final answer
 * alone decides, and its findings replace the ticks.
 */

/** The line QA writes, on its own line: `QA-CHECK 2: met` or `QA-CHECK 2: not met`; the number is the plan criterion's. */
const CHECK = /^QA-CHECK ([1-9]\d?): (met|not met)$/;
/** The engine's block for one such line: its whole text, nothing before or after it. */
const BLOCK = /^QA progress: attempt ([1-9]\d{0,5}), criterion ([1-9]\d?) (met|not met)$/;

export interface QaCheck { n: number; met: boolean }

/** A code fence's line (``` or ~~~): what stands between two is quoted, not said. */
const FENCE = /^\s*(```|~~~)/;
/**
 * The progress lines in a text QA wrote itself, in order: each exactly the line from its first character (an indented line
 * is quoted or code), with a number from 1 to `count`; trailing spaces aside. Nothing inside a code fence counts.
 */
export function qaChecksIn(text: string, count: number): QaCheck[] {
  const out: QaCheck[] = [];
  let fenced = false;
  for (const l of text.split("\n")) {
    if (FENCE.test(l)) { fenced = !fenced; continue; }
    const m = fenced ? null : CHECK.exec(l.trimEnd());
    if (m && Number(m[1]) <= count) out.push({ n: Number(m[1]), met: m[2] === "met" });
  }
  return out;
}

/** The block the engine passes on for one progress line of QA's `attempt`. */
export const progressBlock = (attempt: number, n: number, met: boolean) => `QA progress: attempt ${attempt}, criterion ${n} ${met ? "met" : "not met"}`;

/** A progress block, read whole: null for any other block, also one that holds the line among others. */
export function progressOf(block: string): { attempt: number; n: number; met: boolean } | null {
  const m = BLOCK.exec(block);
  return m ? { attempt: Number(m[1]), n: Number(m[2]), met: m[3] === "met" } : null;
}

/** Each criterion's latest word in `attempt` (QA may correct itself), numbers 1 to `count` only. */
export function qaTicks(blocks: readonly string[], attempt: number, count: number): Map<number, boolean> {
  const out = new Map<number, boolean>();
  for (const b of blocks) {
    const p = progressOf(b);
    if (p && p.attempt === attempt && p.n <= count) out.set(p.n, p.met);
  }
  return out;
}
