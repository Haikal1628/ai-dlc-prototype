import { describe, expect, it } from "vitest";
import type { AdminSpendingDto } from "@starterkit/shared/contracts/aidlc-admin";
import { getT } from "../i18n";
import { overLine, spendCards } from "./spending-model";

const t = getT("en");
const base: AdminSpendingDto = {
  range: "30d", from: "2026-11-22T00:00:00.000Z", kind: "practice", kinds: { live: 0, practice: 4 }, capped: false, cap: 2000, projects: [],
  limitUsd: 20, todayUsd: 3.4, periodUsd: 62.8, previousUsd: 66.9, cvd: 0.61, cvdLowerBound: false, todayLowerBound: false, wastedLowerBound: false, wastedUsd: 9.3, costLowerBound: false, days: [],
};

describe("Insights / Spending cards (Q10)", () => {
  it("today against the added-up limit, the range against the one before, cost per change and the share that didn't make it", () => {
    const cards = spendCards(t, base, false);
    expect(cards.map((c) => [c.label, c.value, c.unit])).toEqual([
      ["Spent today", "$3.40", "of $20.00"], ["Spent in the last 30 days", "$62.80", undefined],
      ["Cost of each finished change", "$0.61", undefined], ["Spent on work that didn't make it", "$9.30", undefined],
    ]);
    expect(cards[0]?.caption).toBe("The daily limits of all projects added up. $16.60 left");
    expect(cards[0]?.progress).toBeCloseTo(0.17);
    expect(cards[1]?.delta).toEqual({ text: "-$4.10 on the 30 days before", direction: "down", good: "down" });
    expect(cards[2]).toMatchObject({ caption: "Counts failed tries too", code: expect.stringContaining("CVD") });
    expect(cards[3]?.caption).toBe("15% of the total: rejected or stopped requests");
  });
  it("one project reads its own limit; past it nothing is left, the bar full; a lost step's cost makes the sums lower bounds", () => {
    const cards = spendCards(t, { ...base, limitUsd: 10, todayUsd: 12, costLowerBound: true, cvdLowerBound: true, todayLowerBound: true, wastedLowerBound: true }, true);
    expect(cards[0]).toMatchObject({ value: "at least $12.00", caption: "This project's daily limit. $0.00 left", progress: 1 });
    expect(cards[2]?.caption).toBe("At least this: a step's cost was lost");
    // The cost per change reads its own runs: a lost cost elsewhere in the range leaves it exact.
    expect(spendCards(t, { ...base, costLowerBound: true }, false)[2]?.caption).toBe("Counts failed tries too");
  });
  it("each sum reads at least only for a step lost in its own time", () => {
    const cards = spendCards(t, { ...base, costLowerBound: true }, false);
    expect(cards.map((c) => c.value)).toEqual(["$3.40", "at least $62.80", "$0.61", "$9.30"]);
  });
  it("nothing to measure says so in words", () => {
    const cards = spendCards(t, { ...base, cvd: null, periodUsd: 0, previousUsd: 0, wastedUsd: 0 }, false);
    expect(cards[1]?.delta?.direction).toBe("flat");
    expect([cards[2]?.value, cards[2]?.caption]).toEqual(["None yet", "No change was added to the app in this range"]);
    expect(cards[3]?.caption).toBe("Nothing was spent in this range");
  });
});

describe("the line under Spending per day", () => {
  const day = (d: string) => d.slice(5);
  const days = (over: boolean[]) => over.map((o, i) => ({ day: `2026-12-0${i + 1}`, usd: o ? 12 : 1, over: o }));
  it("names the day past the limit, or the count and the latest, and never says the AI paused", () => {
    expect(overLine(t, { limitUsd: 10, days: days([false, false]) }, day)).toBe("No day passed the $10.00 daily limit.");
    expect(overLine(t, { limitUsd: 10, days: days([false, true]) }, day)).toBe("On 12-02 spending passed the $10.00 daily limit.");
    const many = overLine(t, { limitUsd: 10, days: days([true, false, true]) }, day);
    expect(many).toBe("On 2 days spending passed the $10.00 daily limit, the latest on 12-03.");
    expect(many).not.toMatch(/paus|wait/i);
  });
});
