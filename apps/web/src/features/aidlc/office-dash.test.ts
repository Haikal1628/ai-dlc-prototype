import { describe, expect, it } from "vitest";
import type { HomeSummary } from "@starterkit/shared/aidlc/home";
import { getT } from "./i18n";
import { dashOf } from "./office-dash";

const home = {
  tiles: { runningByStage: { building: 2, planning: 1 }, waitingOnPeople: 1 },
  runs: { ended: 4, spentUsd: 3.4 },
} as unknown as HomeSummary;
const run = { title: "Export invoices to CSV", project: "Billing portal", cost: { spentUsd: 0.42 } };

describe("the 3D office's wall dashboard (PRD 12.12.7a)", () => {
  const t = getT("en");
  it("shows Home's numbers for today: working now, waiting for a person, finished today, spent (no daily cap, PRD 1.27)", () => {
    const d = dashOf(t, home, { ...run, stage: "build" });
    expect(d.tiles).toEqual([
      { label: "Working now", value: "3" },
      { label: "Waiting for a person", value: "1" },
      { label: "Finished today", value: "4" },
      { label: "Spent today", value: "$3.40" },
    ]);
  });
  it("the focused request's stage on the request page's six steps, in its words", () => {
    const at = (stage: Parameters<typeof dashOf>[2]["stage"]) => dashOf(t, home, { ...run, stage }).step;
    expect([at("arrival"), at("planning"), at("g1"), at("build"), at("ci"), at("qa"), at("g2"), at("merge")]).toEqual([0, 1, 2, 3, 3, 3, 4, 5]);
    expect(at("done")).toBe(6); // every step done, the last included
    expect(dashOf(t, home, { ...run, stage: "build" }).steps).toEqual(["Request", "Plan", "Plan approval", "Build and check", "Final approval", "Added to the app"]);
    expect(dashOf(getT("id"), home, { ...run, stage: "build" }).steps[3]).toBe("Buat dan periksa");
  });
  it("nobody works on it: the line says it is queued or waits, never that the AI works; the step stays", () => {
    const d = (held: "queued" | "workerOff") => dashOf(t, home, { ...run, stage: "build", held });
    expect([d("queued").line, d("workerOff").line, d("queued").step]).toEqual(["Queued", "Waiting", 3]);
  });
  it("while a person is asked something, the line says who it waits for; once in the app's code every step is done", () => {
    const d = (x: Partial<Parameters<typeof dashOf>[2]>) => { const { line, step } = dashOf(t, home, { ...run, stage: "build", turn: "owner", ...x }); return [line, step]; };
    expect(d({ asks: "question" })).toEqual([expect.stringMatching(/^Waiting for an answer from the /), 3]);
    expect(d({ stage: "merge", added: true, asks: "release" })).toEqual([expect.stringMatching(/^Waiting for the release approval from the /), 6]);
    expect(d({ stage: "merge", added: true, turn: null })).toEqual(["Approved, going out to the app", 6]);
  });
  it("the run's cost, with no cap and no warning however high (PRD 1.27)", () => {
    expect(dashOf(t, home, { ...run, stage: "build" }).cost).toBe("Cost $0.42");
    expect(dashOf(t, home, { ...run, stage: "build", cost: { spentUsd: 12.5 } }).cost).toBe("Cost $12.50");
  });
  it("without Home's numbers (not loaded or refused), the tiles say so instead of showing zeros", () => {
    const d = dashOf(t, null, { ...run, stage: "build" });
    expect(d.tiles).toEqual([]);
    expect(d.note).toBe("Today's numbers aren't loaded.");
  });
  it("a parked run marks no step and says it waits for a person", () => {
    const d = dashOf(t, home, { ...run, stage: "parked" });
    expect(d.step).toBeNull();
    expect(d.line).toBe("Paused: waiting for a person");
  });
});
