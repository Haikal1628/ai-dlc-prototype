import { describe, expect, it } from "vitest";
import type { AdminSpendRequestDto } from "@starterkit/shared/contracts/aidlc-admin";
import { getT } from "../i18n";
import { html } from "../components/render.test-util";
import { spendColumns } from "./spending-screen";

const t = getT("en");
const row: AdminSpendRequestDto = {
  id: "r1", number: 6, title: "Fix the sort order", projectId: "p1", projectName: "Tasks app", outcome: "paused",
  costUsd: 0.96, costLowerBound: false, capUsd: 1, tries: 1, updatedAt: "2026-12-21T03:00:00.000Z",
};
const cell = (key: string, r: AdminSpendRequestDto = row) => html(spendColumns(t).find((c) => c.key === key)!.cell(r));

describe("Cost per request columns (Q10)", () => {
  it("says what happened in words, in the outcome's ink", () => {
    expect(cell("outcome")).toContain("Paused, waiting for a person");
    expect(cell("outcome", { ...row, outcome: "rejected" })).toContain("Rejected by a person");
  });
  it("the bar turns to the warning colour only past the request's limit; a lost step's cost reads at least", () => {
    expect(cell("cost")).not.toContain("bg-degraded-mark");
    expect(cell("cost", { ...row, costUsd: 1.2 })).toContain("bg-degraded-mark");
    expect(cell("cost", { ...row, costLowerBound: true })).toContain("at least $0.96");
    expect(cell("cost")).toContain("of its $1.00 limit");
  });
  it("counts tries in words; most spent on waits for the engine", () => {
    expect(cell("tries")).toContain("1 try");
    expect(cell("tries", { ...row, tries: 3 })).toContain("3 tries");
    expect(cell("most")).toContain("None yet");
  });
});
