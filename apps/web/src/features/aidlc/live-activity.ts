import type { AidlcActivityDto } from "@starterkit/shared/contracts/aidlc";

/**
 * Live activity in the Terminal (PRD 12.11, design ruling 23 Dec 2026): the blocks an agent reported while its step ran,
 * censored and cut by the API. The browser keeps the latest LIVE_KEEP of a run; what came before stays in the API.
 */
export const LIVE_KEEP = 500;
/** One read asks for at most this many pages of 100 blocks; the next frame reads the rest. */
export const LIVE_PAGES_PER_READ = 5;

/** The blocks kept after a read: in seq order, each once, the latest `keep`. */
export function mergeBlocks(kept: readonly AidlcActivityDto[], read: readonly AidlcActivityDto[], keep = LIVE_KEEP): AidlcActivityDto[] {
  const bySeq = new Map<number, AidlcActivityDto>();
  for (const b of [...kept, ...read]) bySeq.set(b.seq, b);
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq).slice(-keep);
}

/** The seq the next read starts after: the last block kept, else 0. */
export const lastSeqOf = (kept: readonly AidlcActivityDto[]) => kept.at(-1)?.seq ?? 0;

export interface TermBlock { seq: number; head: string; lines: string[] }
/** The watched agent's blocks as Terminal rows: the first line says what happens, the lines under it show it. */
export function termBlocks(blocks: readonly AidlcActivityDto[], actor: string): TermBlock[] {
  return blocks.filter((b) => b.actor === actor).map((b) => {
    const [head = "", ...lines] = b.block.split("\n");
    return { seq: b.seq, head, lines };
  });
}
