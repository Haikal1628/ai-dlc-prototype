import { describe, expect, it } from "vitest";
import { POLICY, buildReady, intakeDone, newRun, runCost, runCostText, stepInterrupted, triaged } from "./run";
import { toEvents } from "./events";
import { MemoryRunStore } from "./store";
import { RUN_STORE_CONTRACT } from "./store-contract";

const T = 1_800_000_000_000;

describe("RunStore contract on the in-memory store (the same cases every store runs)", () => {
  for (const [name, check] of Object.entries(RUN_STORE_CONTRACT)) it(name, () => check(async () => new MemoryRunStore()));
  it("a contract case throws when a store breaks the rule (the cases are not vacuous)", async () => {
    class NoStaleCheck extends MemoryRunStore {
      override async save(...a: Parameters<MemoryRunStore["save"]>) { const rec = await this.load(a[0].run.id); return super.save(a[0], a[1], rec!.seq); }
    }
    await expect(RUN_STORE_CONTRACT["a save from a stale read is refused and changes nothing (first writer wins)"]!(async () => new NoStaleCheck())).rejects.toThrow();
  });
});

describe("an interrupted step: cost unknown, never shown as exact", () => {
  it("logs the interruption as system evidence and marks the run's cost as a lower bound", () => {
    const r0 = buildReady(triaged(intakeDone(newRun({ id: 1, title: "Fix typo in a label", text: "The label says Recieve.", requester: "Rina", at: T, policy: POLICY }), T), T), T, { cost: 0.4, ms: 5 });
    expect(r0.costLowerBound).toBe(false);
    expect(runCostText(r0)).toBe("$0.40");
    const r = stepInterrupted(r0, T, "Builder", 2);
    expect(r.log.at(-1)).toMatchObject({ actor: "Orchestrator", title: "Step interrupted, cost unknown" });
    expect(r.log.at(-1)?.text).toMatch(/Builder, attempt 2/);
    expect(r.costLowerBound).toBe(true);
    expect(runCost(r)).toBeCloseTo(0.4);
    expect(runCostText(r)).toBe("at least $0.40");
    expect(toEvents(r).at(-1)).toMatchObject({ source: "system", basis: "evidence" });
  });
});
