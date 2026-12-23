import { describe, expect, it } from "vitest";
import type { AidlcActivityDto } from "@starterkit/shared/contracts/aidlc";
import { lastSeqOf, LIVE_KEEP, mergeBlocks, termBlocks } from "./live-activity";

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
      .toEqual([{ seq: 1, head: "Writing src/a.ts (2 lines)", lines: ["+ one", "+ two"] }]);
  });
});
