import { describe, expect, it } from "vitest";
import type { AdminSpendRequestDto } from "@starterkit/shared/contracts/aidlc-admin";
import { getT } from "../i18n";
import { html } from "../components/render.test-util";
import { spendColumns } from "./spending-screen";

const t = getT("en");
const row: AdminSpendRequestDto = {
  id: "r1", number: 6, title: "Fix the sort order", projectId: "p1", projectName: "Tasks app", outcome: "paused",
  costUsd: 0.96, costLowerBound: false, tries: 1, updatedAt: "2026-12-21T03:00:00.000Z", most: "Builder",
};
const cell = (key: string, r: AdminSpendRequestDto = row) => html(spendColumns(t).find((c) => c.key === key)!.cell(r));

describe("Cost per request columns (Q10)", () => {
  it("says what happened in words, in the outcome's ink", () => {
    expect(cell("outcome")).toContain("Paused, waiting for a person");
    expect(cell("outcome", { ...row, outcome: "rejected" })).toContain("Rejected by a person");
  });
  it("the cost alone, no limit to set it against (PRD 1.27); a lost step's cost reads at least", () => {
    expect(cell("cost")).toContain("$0.96");
    expect(cell("cost", { ...row, costUsd: 1.2 })).not.toMatch(/limit|degraded/);
    expect(cell("cost", { ...row, costLowerBound: true })).toContain("at least $0.96");
  });
  it("counts tries in words; most spent on names the agent, or says nothing was spent", () => {
    expect(cell("tries")).toContain("1 try");
    expect(cell("tries", { ...row, tries: 3 })).toContain("3 tries");
    expect(cell("most")).toContain("Software Engineer");
    expect(cell("most", { ...row, most: null })).toContain("Nothing spent");
  });
});

// U5 (PRD l.759): fixed columns, numbers right-aligned.
describe("Cost per request: fixed columns (U5)", () => {
  it("every column but the request has a fixed width; the number, cost and tries are right-aligned", () => {
    const cols = spendColumns(t);
    expect(cols.filter((c) => !/(?<![\w-])w-\d+\b/.test(c.className ?? "")).map((c) => c.key)).toEqual(["request"]);
    expect(cols.filter((c) => ["number", "cost", "tries"].includes(c.key)).map((c) => c.align)).toEqual(["right", "right", "right"]);
  });
});

// Design's check at 1440: Spending per day's Chart / Table sits in the card head on the right, not under it.
describe("Spending per day (card head)", () => {
  it("the Chart / Table choice is in the card head", async () => {
    const { createElement: h } = await import("react");
    const { SpendPerDay } = await import("./spending-screen");
    const out = html(h(SpendPerDay, { categories: ["1 Dec"], series: [{ label: "Spent", values: [1] }], spent: true }));
    expect(out).toMatch(/<header[^>]*>(?:(?!<\/header>).)*role="radiogroup"/s);
    expect(out.match(/role="radiogroup"/g)).toHaveLength(1);
  });
});
