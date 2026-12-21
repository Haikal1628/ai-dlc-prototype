import { describe, expect, it } from "vitest";
import type { HomeSummary } from "@starterkit/shared/aidlc/home";
import { getT } from "./i18n";
import { dashOf } from "./office-dash";

const home = {
  tiles: { runningByStage: { building: 2, planning: 1 }, waitingOnPeople: 1 },
  runs: { ended: 4, spentUsd: 3.4, capUsd: 10 },
} as unknown as HomeSummary;
const run = { title: "Export invoices to CSV", project: "Billing portal", cost: { spentUsd: 0.42, capUsd: 1 } };

describe("the 3D office's wall dashboard (PRD 12.12.7a)", () => {
  const t = getT("en");
  it("shows Home's numbers for today: working now, waiting for a person, finished today, spent of the cap", () => {
    const d = dashOf(t, home, { ...run, stage: "build" });
    expect(d.tiles).toEqual([
      { label: "Working now", value: "3" },
      { label: "Waiting for a person", value: "1" },
      { label: "Finished today", value: "4" },
      { label: "Spent today", value: "$3.40", of: "of $10.00", part: 0.34 },
    ]);
  });
  it("the focused request's stage on the six steps, ending at Live", () => {
    const at = (stage: Parameters<typeof dashOf>[2]["stage"]) => dashOf(t, home, { ...run, stage }).step;
    expect([at("arrival"), at("planning"), at("g1"), at("build"), at("ci"), at("qa"), at("g2"), at("merge")]).toEqual([0, 1, 2, 3, 3, 3, 4, 5]);
    expect(at("done")).toBe(6); // every step done, Live included
    expect(dashOf(t, home, { ...run, stage: "build" }).steps.at(-1)).toBe("Live");
  });
  it("the run's cost against its cap, and a warning once over it", () => {
    expect(dashOf(t, home, { ...run, stage: "build" }).cost).toEqual({ text: "Cost $0.42 of the $1.00 cap", over: false });
    expect(dashOf(t, home, { ...run, stage: "build", cost: { spentUsd: 1.12, capUsd: 1 } }).cost).toEqual({ text: "Cost $1.12, over the $1.00 cap", over: true });
  });
  it("without Home's numbers (not loaded or refused), the tiles say so instead of showing zeros", () => {
    const d = dashOf(t, null, { ...run, stage: "build" });
    expect(d.tiles).toEqual([]);
    expect(d.note).toBe("Today's numbers aren't loaded.");
  });
  it("a parked run marks no step and says it waits for a person", () => {
    const d = dashOf(t, home, { ...run, stage: "parked" });
    expect(d.step).toBeNull();
    expect(d.line).toBe("Parked: waiting for a person");
  });
});
