import { describe, expect, it } from "vitest";
import { buildReady, intakeDone, newRun, triaged, type RunState } from "./run";
import { capsOf, DEFAULT_CAPS, jakartaDayStart, spentSince } from "./caps";

/** The old DEC-066 cap values Insights / Spending still reads, and the day in Asia/Jakarta. */
const DAY = 24 * 3_600_000;
// 2026-12-17 00:00 in Jakarta (UTC+7) is 2026-12-16 17:00 UTC.
const MIDNIGHT = Date.UTC(2026, 11, 16, 17, 0, 0);
const spent = (id: number, entries: { at: number; cost: number }[]): RunState => {
  const r = buildReady(triaged(intakeDone(newRun({ id, title: "Fix typo in a label", text: "Recieve.", requester: "Rina", at: MIDNIGHT - DAY }), MIDNIGHT - DAY), MIDNIGHT - DAY), MIDNIGHT - DAY, { cost: 0, ms: 1 });
  return { ...r, log: [...r.log, ...entries.map((e) => ({ at: e.at, actor: "Builder" as const, title: "Built", text: "", cost: e.cost }))] };
};

describe("spend caps", () => {
  it("the defaults are $1 a run and $10 a day (Alvien's ruling, 2026-12-17); a project's own cap replaces either", () => {
    expect(DEFAULT_CAPS).toEqual({ runUsd: 1, dayUsd: 10 });
    expect(capsOf({ runCapCents: null, dayCapCents: null })).toEqual({ runUsd: 1, dayUsd: 10 });
    expect(capsOf({ runCapCents: 150, dayCapCents: null })).toEqual({ runUsd: 1.5, dayUsd: 10 });
    expect(capsOf({ runCapCents: 150, dayCapCents: 800 })).toEqual({ runUsd: 1.5, dayUsd: 8 });
  });

  it("the day starts at midnight in Jakarta", () => {
    expect(jakartaDayStart(MIDNIGHT)).toBe(MIDNIGHT);
    expect(jakartaDayStart(MIDNIGHT + DAY - 1)).toBe(MIDNIGHT);
    expect(jakartaDayStart(MIDNIGHT - 1)).toBe(MIDNIGHT - DAY);
  });

  it("today's spend counts only entries at or after the day's start: $0.40 yesterday and $0.10 today in one run is $0.10", () => {
    const run = spent(1, [{ at: MIDNIGHT - 60_000, cost: 0.4 }, { at: MIDNIGHT + 60_000, cost: 0.1 }]);
    expect(spentSince([run], jakartaDayStart(MIDNIGHT + 120_000))).toBeCloseTo(0.1, 10);
    // An entry exactly at midnight belongs to the new day.
    expect(spentSince([spent(2, [{ at: MIDNIGHT, cost: 1 }])], MIDNIGHT)).toBe(1);
  });
});
