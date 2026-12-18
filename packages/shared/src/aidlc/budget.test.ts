import { describe, expect, it } from "vitest";
import { parseTitle } from "./event-titles";
import { buildReady, costOverCap, intakeDone, newRun, runCost, triaged } from "./run";

/** PRD 0.64 (decision 20 revised): the per-run cost cap warns and never stops a run. */
const T = 1_800_000_000_000;
const building = (cost: number) => ({ ...buildReady(triaged(intakeDone(newRun({ id: 1, title: "Fix typo in a label", text: "Recieve.", requester: "Rina", at: T }), T), T), T, { cost, ms: 1 }), stage: "building" as const });

describe("costOverCap: a warning, never a stop", () => {
  it("under or at the cap: nothing", () => {
    expect(costOverCap(building(0.5), 1, T).log).toHaveLength(building(0.5).log.length);
    expect(costOverCap(building(1), 1, T).log).toHaveLength(building(1).log.length);
  });
  it("past the cap: one Orchestrator line with the cost and the cap; the stage and the turn stay", () => {
    const r = building(1.23);
    const w = costOverCap(r, 1, T);
    expect([w.stage, w.turn]).toEqual([r.stage, r.turn]);
    expect(w.parkCause ?? null).toBeNull();
    expect(w.log.at(-1)).toMatchObject({ actor: "Orchestrator", title: "Over the cost cap" });
    expect(w.log.at(-1)?.text).toBe("This run cost $1.23, over its $1.00 cap. It goes on; the cap only warns.");
    expect(w.log.at(-1)?.cost).toBeUndefined();
    expect(runCost(w)).toBe(runCost(r));
    expect(parseTitle("Over the cost cap")).not.toBeNull();
  });
  it("once per run", () => {
    const w = costOverCap(costOverCap(building(1.5), 1, T), 1, T);
    expect(w.log.filter((e) => e.title === "Over the cost cap")).toHaveLength(1);
  });
});
