import { describe, expect, it } from "vitest";
import type { AidlcActivityDto } from "@starterkit/shared/contracts/aidlc";
import { lastSeqOf, LIVE_KEEP, mergeBlocks, readActivity, readUntilQuiet, type ActivityAsk, termBlocks } from "./live-activity";

const b = (seq: number, actor = "Builder", block = `Reading src/${seq}.ts`): AidlcActivityDto => ({ seq, at: "2026-12-23T00:00:00.000Z", actor, block });

describe("mergeBlocks", () => {
  it("adds what a read brought, in seq order, each block once", () => {
    expect(mergeBlocks([b(1), b(2)], [b(2), b(4), b(3)]).map((x) => x.seq)).toEqual([1, 2, 3, 4]);
  });
  it("keeps the latest LIVE_KEEP blocks", () => {
    const many = Array.from({ length: LIVE_KEEP + 20 }, (_, i) => b(i + 1));
    const kept = mergeBlocks([], many);
    expect([kept.length, kept[0]!.seq, kept.at(-1)!.seq]).toEqual([LIVE_KEEP, 21, LIVE_KEEP + 20]);
  });
  it("the next read starts after the last block kept, or from the start", () => {
    expect([lastSeqOf([]), lastSeqOf([b(1), b(7)])]).toEqual([0, 7]);
  });
});

describe("termBlocks", () => {
  it("only the watched agent's blocks; the first line is the head, the rest are its lines", () => {
    expect(termBlocks([b(1, "Builder", "Writing src/a.ts (2 lines)\n+ one\n+ two"), b(2, "QA", "Running tests")], "Builder"))
      .toMatchObject([{ seq: 1, head: "Writing src/a.ts (2 lines)", lines: ["+ one", "+ two"] }]);
  });
});

// Review, 23 Dec 2026: the first read takes the newest blocks of the watched agent, not the oldest of the run; a reader that
// fell far behind jumps to the newest again; a frame that came during a read is read too, never lost.
describe("readActivity", () => {
  const store = (n: number) => Array.from({ length: n }, (_, i) => b(i + 1));
  const server = (all: AidlcActivityDto[], asks: ActivityAsk[] = []) => async (ask: ActivityAsk) => {
    asks.push(ask);
    const rows = all.filter((x) => ask.after === undefined || x.seq > ask.after);
    const ordered = ask.newest ? [...rows].reverse() : rows;
    return { items: ordered.slice((ask.page - 1) * 100, ask.page * 100), total: rows.length, page: ask.page, pageSize: 100 };
  };
  it("the first read is the newest LIVE_KEEP, newest pages first, kept in seq order", async () => {
    const asks: ActivityAsk[] = [];
    const kept = await readActivity([], server(store(3000), asks));
    expect(kept.map((x) => x.seq)).toEqual(Array.from({ length: LIVE_KEEP }, (_, i) => 2501 + i));
    expect(asks.every((a) => a.newest && a.after === undefined)).toBe(true);
  });
  it("then reads only what came after the last block kept", async () => {
    const asks: ActivityAsk[] = [];
    const kept = await readActivity(store(10), server(store(12), asks));
    expect(kept.map((x) => x.seq).slice(-3)).toEqual([10, 11, 12]);
    expect(asks).toEqual([{ after: 10, page: 1, newest: false }]);
  });
  it("a reader more than LIVE_KEEP behind jumps to the newest", async () => {
    const kept = await readActivity(store(10), server(store(2000)));
    expect(kept.at(0)!.seq).toBe(1501);
    expect(kept.at(-1)!.seq).toBe(2000);
  });
});

describe("readUntilQuiet", () => {
  it("reads again when a frame came while it read, at most three times", async () => {
    let tick = 0, reads = 0;
    expect(await readUntilQuiet(async () => { reads++; if (reads < 2) tick++; return reads; }, () => tick)).toBe(2);
    reads = 0;
    expect(await readUntilQuiet(async () => { reads++; tick++; return reads; }, () => tick)).toBe(3);
  });
});
