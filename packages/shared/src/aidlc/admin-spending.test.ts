import { describe, expect, it } from "vitest";
import { ADDED_STAGES, costBetween, costByActor, lostBetween, mostSpentOn, spendOutcome, spendPerDay, triesOf } from "./admin-spending";
import { jakartaDayStart } from "./caps";

const DAY = 86_400_000;
const run = (log: { at: number; cost?: number }[]) => ({ log: log.map((e) => ({ actor: "Builder" as const, title: "x", text: "", ...e })) });

describe("cost per agent (design, 23 Dec 2026: each log entry names its actor and its cost)", () => {
  const at = 1_000;
  const a = { log: [
    { actor: "Planner" as const, title: "x", text: "", at, cost: 0.2 },
    { actor: "Builder" as const, title: "x", text: "", at: at + 1, cost: 0.3 },
    { actor: "QA" as const, title: "x", text: "", at: at + 2, cost: 0.1 },
    { actor: "Builder" as const, title: "x", text: "", at: at + 50, cost: 1 },
    { actor: "Orchestrator" as const, title: "x", text: "", at: at + 3 },
  ] };
  const b = { log: [{ actor: "QA" as const, title: "x", text: "", at: at + 4, cost: 0.15 }] };
  it("sums each actor between two moments, most first; an actor with no cost is left out", () => {
    expect(costByActor([a, b], at, at + 10)).toEqual([{ actor: "Builder", usd: 0.3 }, { actor: "QA", usd: 0.25 }, { actor: "Planner", usd: 0.2 }]);
    expect(costByActor([a], at + 10, at + 20)).toEqual([]);
  });
  it("the parts add up to the total in cents (0.035 + 0.028 is 0.06, never 0.04 + 0.03 = 0.07)", () => {
    const r = { log: [
      { actor: "QA" as const, title: "x", text: "", at, cost: 0.035 },
      { actor: "Builder" as const, title: "x", text: "", at: at + 1, cost: 0.028 },
    ] };
    const parts = costByActor([r], at, at + 10);
    expect(parts.reduce((n, x) => n + x.usd, 0)).toBeCloseTo(0.06, 10);
    // QA spent more (0.035), so it leads even though both read 0.03.
    expect(parts).toEqual([{ actor: "QA", usd: 0.03 }, { actor: "Builder", usd: 0.03 }]);
    // Whole cents stay whole: 0.29 is 29 cents, not 28 plus a cent handed elsewhere.
    expect(costByActor([{ log: [{ actor: "QA" as const, title: "x", text: "", at, cost: 0.29 }, { actor: "Builder" as const, title: "x", text: "", at, cost: 0.57 }] }], at, at + 10))
      .toEqual([{ actor: "Builder", usd: 0.57 }, { actor: "QA", usd: 0.29 }]);
    // Most spent on reads the unrounded sums: QA spent 0.035, more than Builder's 0.028.
    expect(mostSpentOn(r)).toBe("QA");
  });
  it("names the actor a whole run spent most on; null when nothing was spent", () => {
    expect(mostSpentOn(a)).toBe("Builder");
    expect(mostSpentOn(b)).toBe("QA");
    expect(mostSpentOn({ log: [] })).toBeNull();
  });
});

describe("spendOutcome", () => {
  it("names each stage in the table's words", () => {
    expect(spendOutcome("merged", "simulation")).toBe("added");
    expect(spendOutcome("rejected", "live")).toBe("rejected");
    expect(spendOutcome("killed", "live")).toBe("stopped");
    expect(spendOutcome("building", "live")).toBe("running");
    expect(spendOutcome("g1", "live")).toBe("waiting");
    expect(spendOutcome("parked", "live")).toBe("paused");
  });
  it("a recorded run is finished: added once merged, stopped otherwise", () => {
    expect(spendOutcome("merged", "recorded")).toBe("added");
    expect(spendOutcome("building", "recorded")).toBe("stopped");
  });
  it("a request past the merge was added: live, and rolled back after it (Results counts both as merged)", () => {
    for (const s of ["live", "rolledBack"]) expect(spendOutcome(s, "live")).toBe("added");
    expect(spendOutcome("staging", "live")).toBe("running");
    expect(spendOutcome("g3", "live")).toBe("waiting");
    expect(spendOutcome("releasing", "live")).toBe("running");
  });
  it("a run closed at a deploy step was added: its change stays in main (Results counts it as merged)", () => {
    for (const from of ["staging", "g3", "releasing", "live"]) expect(spendOutcome("rejected", "live", from)).toBe("added");
    expect(spendOutcome("rejected", "live", "building")).toBe("rejected");
    expect(spendOutcome("rejected", "live", null)).toBe("rejected");
  });
});

describe("ADDED_STAGES", () => {
  it("are the stages a run rests at after its merge", () => expect([...ADDED_STAGES]).toEqual(["merged", "live", "rolledBack"]));
});

describe("triesOf", () => {
  it("counts the first try, every rework and every replan", () => {
    expect(triesOf({ totals: { ci: 4, reworks: 0, replans: 0 } })).toBe(1);
    expect(triesOf({ totals: { ci: 0, reworks: 2, replans: 1 } })).toBe(4);
  });
});

describe("costs by time", () => {
  const today = jakartaDayStart(Date.UTC(2026, 11, 21, 5));
  it("costBetween takes the start and leaves the end out", () => {
    const r = run([{ at: today - 1, cost: 1 }, { at: today, cost: 0.5 }, { at: today + DAY, cost: 2 }, { at: today + 5 }]);
    expect(costBetween(r, today, today + DAY)).toBe(0.5);
  });
  it("lostBetween finds a lost step's entry from the start, never at the end, and no other title", () => {
    const lost = (at: number) => ({ log: [{ actor: "Orchestrator" as const, title: "Step interrupted, cost unknown", text: "", at }] });
    expect(lostBetween(lost(today), today, today + DAY)).toBe(true);
    expect(lostBetween(lost(today + DAY), today, today + DAY)).toBe(false);
    expect(lostBetween(run([{ at: today + 1 }]), today, today + DAY)).toBe(false);
  });
  it("spendPerDay has one entry per Jakarta day, oldest first, with no limit to mark (PRD 1.27)", () => {
    const r = run([{ at: today - DAY + 10, cost: 3 }, { at: today + 10, cost: 7 }, { at: today + 20, cost: 4 }]);
    const days = spendPerDay([r, run([{ at: today - 2 * DAY + 1, cost: 10 }])], today - 2 * DAY + 5, today + 30);
    expect(days).toEqual([{ day: today - 2 * DAY, usd: 10 }, { day: today - DAY, usd: 3 }, { day: today, usd: 11 }]);
  });
});
