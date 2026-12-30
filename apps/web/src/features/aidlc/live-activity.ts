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

export interface TermBlock { seq: number; head: string; lines: string[]; /** When it was reported. */ at?: number }
/** The watched agent's blocks as Terminal rows: the first line says what happens, the lines under it show it. */
export function termBlocks(blocks: readonly AidlcActivityDto[], actor: string): TermBlock[] {
  return blocks.filter((b) => b.actor === actor).map((b) => {
    const [head = "", ...lines] = b.block.split("\n");
    return { seq: b.seq, head, lines, at: Date.parse(b.at) };
  });
}

/** One page the Terminal asks for: past `after` in seq order, or the newest first (`newest`, a first read). */
export interface ActivityAsk { after?: number; page: number; newest: boolean }
type ActivityPage = { items: readonly AidlcActivityDto[]; total: number; pageSize: number };

async function newestBlocks(get: (ask: ActivityAsk) => Promise<ActivityPage>): Promise<AidlcActivityDto[]> {
  let out: AidlcActivityDto[] = [];
  for (let page = 1; page <= LIVE_PAGES_PER_READ; page++) {
    const got = await get({ page, newest: true });
    out = mergeBlocks(out, got.items);
    if (page * got.pageSize >= got.total) break;
  }
  return out;
}

/**
 * One read of the watched agent's blocks (review, 23 Dec 2026): the first is the newest LIVE_KEEP, so a long run opens on
 * what happens now; later reads ask only for what came after the last block kept; a reader more than LIVE_KEEP behind
 * (a tab that slept) jumps to the newest again.
 */
export async function readActivity(kept: readonly AidlcActivityDto[], get: (ask: ActivityAsk) => Promise<ActivityPage>): Promise<AidlcActivityDto[]> {
  if (!kept.length) return newestBlocks(get);
  const after = lastSeqOf(kept);
  const first = await get({ after, page: 1, newest: false });
  if (first.total > LIVE_KEEP) return newestBlocks(get);
  let out = mergeBlocks(kept, first.items);
  for (let page = 2; (page - 1) * first.pageSize < first.total && page <= LIVE_PAGES_PER_READ; page++) {
    out = mergeBlocks(out, (await get({ after, page, newest: false })).items);
  }
  return out;
}

/**
 * A read that a frame overtook reads again (at most three times), since a read under way is never cancelled: a frame that
 * arrived meanwhile would otherwise be lost until the next one, which never comes after the agent's last block.
 */
export async function readUntilQuiet<T>(read: () => Promise<T>, tick: () => number): Promise<T> {
  let out!: T;
  for (let round = 0; round < 3; round++) {
    const before = tick();
    out = await read();
    if (tick() === before) break;
  }
  return out;
}
