import { describe, expect, it } from "vitest";
import type { AdminSpendingDto } from "@starterkit/shared/contracts/aidlc-admin";
import { getT } from "../i18n";
import { agentParts, spendCards } from "./spending-model";

const t = getT("en");
const base: AdminSpendingDto = {
  range: "30d", from: "2026-11-22T00:00:00.000Z", capped: false, cap: 2000, projects: [],
  todayUsd: 3.4, periodUsd: 62.8, previousUsd: 66.9, cvd: 0.61, cvdLowerBound: false, todayLowerBound: false, wastedLowerBound: false, wastedUsd: 9.3, costLowerBound: false, days: [], byAgent: [],
};

describe("Where the money goes (design, 23 Dec 2026)", () => {
  it("one part per agent, named as the app names it, most first; an actor the app doesn't know as recorded", () => {
    expect(agentParts(t, { ...base, byAgent: [{ actor: "Builder", usd: 0.53 }, { actor: "QA", usd: 0.14 }, { actor: "Mystery", usd: 0.01 }] }))
      .toEqual([{ id: "Builder", label: "Software Engineer", value: 0.53 }, { id: "QA", label: "QA Engineer", value: 0.14 }, { id: "Mystery", label: "Mystery", value: 0.01 }]);
    expect(agentParts(t, base)).toEqual([]);
  });
});

describe("Insights / Spending cards (Q10)", () => {
  it("today with no limit (PRD 1.27), the range against the one before, cost per change and the share that didn't make it", () => {
    const cards = spendCards(t, base);
    expect(cards.map((c) => [c.label, c.value, c.caption])).toEqual([
      ["Spent today", "$3.40", undefined], ["Spent in the last 30 days", "$62.80", undefined],
      ["Cost of each finished change", "$0.61", "Counts failed tries too"], ["Spent on work that didn't make it", "$9.30", "15% of the total: rejected or stopped requests"],
    ]);
    expect(cards[1]?.delta).toEqual({ text: "-$4.10 on the 30 days before", direction: "down", good: "down" });
    expect(cards[2]).toMatchObject({ code: expect.stringContaining("CVD") });
  });
  it("a lost step's cost makes the sums lower bounds; the cost per change reads its own runs", () => {
    const cards = spendCards(t, { ...base, todayUsd: 12, costLowerBound: true, cvdLowerBound: true, todayLowerBound: true, wastedLowerBound: true });
    expect(cards[0]?.value).toBe("at least $12.00");
    expect(cards[2]?.caption).toBe("At least this: a step's cost was lost");
    expect(spendCards(t, { ...base, costLowerBound: true })[2]?.caption).toBe("Counts failed tries too");
  });
  it("once designs were drawn in Figma, the cost per change says they are not in it", () => {
    const drawn = { ...base, byAgent: [{ actor: "Figma", usd: 1.14 }] };
    expect(spendCards(t, drawn)[2]?.caption).toBe("Counts failed tries too. Designs in Figma are not in it");
    expect(spendCards(getT("id"), drawn)[2]?.caption).toBe("Termasuk percobaan yang gagal. Desain di Figma tidak termasuk");
    expect(spendCards(t, { ...drawn, cvd: null })[2]?.caption).toBe("No change was added to the app in this range");
    expect(agentParts(t, drawn)[0]?.label).toBe("Figma");
  });
  it("each sum reads at least only for a step lost in its own time", () => {
    const cards = spendCards(t, { ...base, costLowerBound: true });
    expect(cards.map((c) => c.value)).toEqual(["$3.40", "at least $62.80", "$0.61", "$9.30"]);
  });
  it("nothing to measure says so in words", () => {
    const cards = spendCards(t, { ...base, cvd: null, periodUsd: 0, previousUsd: 0, wastedUsd: 0 });
    expect(cards[1]?.delta?.direction).toBe("flat");
    expect([cards[2]?.value, cards[2]?.caption]).toEqual(["None yet", "No change was added to the app in this range"]);
    expect(cards[3]?.caption).toBe("Nothing was spent in this range");
  });
});
