import { describe, expect, it } from "vitest";
import { buildReady, intakeDone, newRun, triaged, type RunState } from "./run";
import { capsOf, DEFAULT_CAPS_TBD, jakartaDayStart, remaining } from "./caps";

/** DEC-066 caps (design ruling on WB 5): per run and per day per project, the day in Asia/Jakarta. */
const DAY = 24 * 3_600_000;
// 2026-12-17 00:00 in Jakarta (UTC+7) is 2026-12-16 17:00 UTC.
const MIDNIGHT = Date.UTC(2026, 11, 16, 17, 0, 0);
const spent = (id: number, entries: { at: number; cost: number }[]): RunState => {
  const r = buildReady(triaged(intakeDone(newRun({ id, title: "Fix typo in a label", text: "Recieve.", requester: "Rina", at: MIDNIGHT - DAY }), MIDNIGHT - DAY), MIDNIGHT - DAY), MIDNIGHT - DAY, { cost: 0, ms: 1 });
  return { ...r, log: [...r.log, ...entries.map((e) => ({ at: e.at, actor: "Builder" as const, title: "Built", text: "", cost: e.cost }))] };
};

describe("spend caps", () => {
  it("the defaults are placeholders: $2 a run, $10 a day, until Alvien confirms them", () => {
    expect(DEFAULT_CAPS_TBD).toEqual({ runUsd: 2, dayUsd: 10 });
    expect(capsOf({ runCapCents: null, dayCapCents: null })).toEqual({ runUsd: 2, dayUsd: 10, unconfirmed: true });
    expect(capsOf({ runCapCents: 150, dayCapCents: null })).toEqual({ runUsd: 1.5, dayUsd: 10, unconfirmed: true });
    expect(capsOf({ runCapCents: 150, dayCapCents: 800 })).toEqual({ runUsd: 1.5, dayUsd: 8, unconfirmed: false });
  });

  it("the day starts at midnight in Jakarta", () => {
    expect(jakartaDayStart(MIDNIGHT)).toBe(MIDNIGHT);
    expect(jakartaDayStart(MIDNIGHT + DAY - 1)).toBe(MIDNIGHT);
    expect(jakartaDayStart(MIDNIGHT - 1)).toBe(MIDNIGHT - DAY);
  });

  it("what is left is the tighter of the run's cap and the project's day, and the stop names that one", () => {
    const caps = capsOf({ runCapCents: 200, dayCapCents: 1000 });
    const run = spent(1, [{ at: MIDNIGHT - 10, cost: 1.5 }, { at: MIDNIGHT + 10, cost: 0.3 }]);
    const other = spent(2, [{ at: MIDNIGHT - 10, cost: 5 }, { at: MIDNIGHT + 20, cost: 9 }]);
    // Run: $2 - $1.80 = $0.20. Day: $10 - ($0.30 + $9) = $0.70. The run's cap is tighter.
    const a = remaining({ caps, run, projectRuns: [run, other], now: MIDNIGHT + 100 });
    expect(a.usd).toBeCloseTo(0.2, 6);
    expect(a.stop).toBe("Run cap reached: $1.80 of $2.00 spent on this run. No agent call was made.");
    const fresh = spent(3, []);
    const b = remaining({ caps, run: fresh, projectRuns: [run, other, fresh], now: MIDNIGHT + 100 });
    expect(b.usd).toBeCloseTo(0.7, 6);
    expect(b.stop).toBe("Daily cap reached: $9.30 of $10.00 spent in this project today. No agent call was made.");
  });

  it("today's spend counts only today's entries: $0.40 yesterday and $0.10 today counts $0.10 toward the day", () => {
    const caps = capsOf({ runCapCents: 5000, dayCapCents: 100 });
    const run = spent(1, [{ at: MIDNIGHT - 60_000, cost: 0.4 }, { at: MIDNIGHT + 60_000, cost: 0.1 }]);
    const r = remaining({ caps, run: spent(2, []), projectRuns: [run], now: MIDNIGHT + 120_000 });
    expect(r.usd).toBeCloseTo(0.9, 6);
    expect(r.stop).toContain("$0.10 of $1.00 spent in this project today");
  });

  it("an unconfirmed default says so in the stop", () => {
    const r = remaining({ caps: capsOf({ runCapCents: null, dayCapCents: null }), run: spent(1, [{ at: MIDNIGHT, cost: 1.9 }]), projectRuns: [], now: MIDNIGHT + 1 });
    expect(r.stop).toBe("Run cap reached: $1.90 of $2.00 spent on this run. No agent call was made. This is the default cap, not yet confirmed.");
  });
});
