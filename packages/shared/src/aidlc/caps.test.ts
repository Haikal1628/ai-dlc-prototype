import { describe, expect, it } from "vitest";
import { buildReady, intakeDone, newRun, triaged, type RunState } from "./run";
import { capsOf, dayStatus, DEFAULT_CAPS, jakartaDayStart, remaining } from "./caps";

/** DEC-066 caps (design ruling on WB 5): per run and per day per project, the day in Asia/Jakarta. */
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

  it("only the run's cap stops a call: what is left is the run's, and the stop names it", () => {
    const caps = capsOf({ runCapCents: 200, dayCapCents: 1000 });
    const run = spent(1, [{ at: MIDNIGHT - 10, cost: 1.5 }, { at: MIDNIGHT + 10, cost: 0.3 }]);
    const a = remaining({ caps, run });
    expect(a.usd).toBeCloseTo(0.2, 6);
    expect(a.stop).toBe("Run cap reached: $1.80 of $2.00 spent on this run. No agent call was made.");
  });

  it("the day's cap is a status, never a stop (Alvien's ruling, 2026-12-17): a fresh run keeps its whole run cap past it", () => {
    const caps = capsOf({ runCapCents: 100, dayCapCents: 1000 });
    const other = spent(2, [{ at: MIDNIGHT + 20, cost: 12 }]);
    expect(dayStatus(caps, [other], MIDNIGHT + 100)).toEqual({ spentUsd: 12, capUsd: 10, over: true });
    expect(remaining({ caps, run: spent(3, []) }).usd).toBeCloseTo(1, 6);
  });

  it("today's spend counts only today's entries: $0.40 yesterday and $0.10 today counts $0.10 toward the day", () => {
    const caps = capsOf({ runCapCents: 5000, dayCapCents: 100 });
    const run = spent(1, [{ at: MIDNIGHT - 60_000, cost: 0.4 }, { at: MIDNIGHT + 60_000, cost: 0.1 }]);
    expect(dayStatus(caps, [run], MIDNIGHT + 120_000)).toEqual({ spentUsd: 0.1, capUsd: 1, over: false });
    // At the cap is not over it.
    expect(dayStatus(caps, [spent(2, [{ at: MIDNIGHT + 1, cost: 1 }])], MIDNIGHT + 2).over).toBe(false);
  });

  it("the default cap stops like any other, with no note that it is a default", () => {
    const r = remaining({ caps: capsOf({ runCapCents: null, dayCapCents: null }), run: spent(1, [{ at: MIDNIGHT, cost: 0.95 }]) });
    expect(r.stop).toBe("Run cap reached: $0.95 of $1.00 spent on this run. No agent call was made.");
  });
});
