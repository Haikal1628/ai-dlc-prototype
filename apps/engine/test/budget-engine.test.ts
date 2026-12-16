import { describe, expect, setDefaultTimeout, test } from "bun:test";
import type { Viewer } from "@starterkit/shared/aidlc/run";
import { BudgetStop, BUDGET_MARGIN_USD, BUDGET_MIN_USD, capped, type AgentInput } from "../src/agents";
import { Engine } from "../src/engine";
import { stubAgents } from "../src/stub";
import { freshProject } from "./helpers";

/** Design ruling on E5.6 F2: a spend cap that refuses an agent call parks the run as the system's budget stop. */
setDefaultTimeout(90_000);
const RINA: Viewer = { person: "Rina", role: "Owner" };

describe("engine: budget stop", () => {
  test("a BudgetStop from the agent runner parks the run as 'Budget limit reached', for the Admin, not as a gate refusal", async () => {
    const dir = await freshProject("budget");
    const agents = { ...stubAgents(), builder: async () => { throw new BudgetStop("Batch cap reached: $2.950 of $3 spent."); } };
    const engine = new Engine({ dir, home: `${dir}-home`, agents });
    const id = (await engine.submit(RINA, "Fix typo in the greeting label", "The greeting label has a typo.")).id;
    const r = await engine.advance(id);
    expect(r).toMatchObject({ stage: "parked", parkCause: "budget" });
    expect(r.log.some((e) => e.title === "Gate failed")).toBe(false);
    expect(r.log.at(-1)?.card).toMatchObject({ what: "Budget limit reached.", causedBy: "system" });
    await expect(engine.decideParked(id, { person: "Dimas", role: "Approver" }, "resume", "")).rejects.toThrow(/Admin/);
  });

  test("capped: every call sees what is left minus the margin as its max spend; under the minimum the call is refused and the run parks", async () => {
    const dir = await freshProject("capped");
    const seen: number[] = [];
    let spent = 0;
    const inner = stubAgents({ cost: 0.2 });
    const spy = <K extends "planner" | "builder" | "qa">(k: K) => async (i: AgentInput) => {
      seen.push(i.maxUsd!);
      const out = await inner[k](i);
      spent += out.meter.cost;
      return out;
    };
    const agents = capped({ ...inner, planner: spy("planner"), builder: spy("builder"), qa: spy("qa") } as typeof inner,
      async () => ({ usd: 0.6 - spent, stop: `Run cap reached: $${spent.toFixed(2)} of $0.60 spent. No agent call was made.` }));
    expect(BUDGET_MARGIN_USD).toBe(0.15);
    expect(BUDGET_MIN_USD).toBe(0.1);
    const engine = new Engine({ dir, home: `${dir}-home`, agents });
    const id = (await engine.submit(RINA, "Fix typo in the greeting label", "The greeting label has a typo.")).id;
    const r = await engine.advance(id);
    // Light path: Builder ($0.45 left), then QA ($0.25 left).
    expect(seen.map((n) => n.toFixed(2))).toEqual(["0.45", "0.25"]);
    expect(r.stage).toBe("verified");
    const dir2 = await freshProject("capped-stop");
    spent = 0.4;
    seen.length = 0;
    const engine2 = new Engine({ dir: dir2, home: `${dir2}-home`, agents });
    const id2 = (await engine2.submit(RINA, "Fix typo in the greeting label", "The greeting label has a typo.")).id;
    const r2 = await engine2.advance(id2);
    expect(seen).toEqual([]); // $0.20 left minus the margin is under the minimum: no call at all
    expect(r2).toMatchObject({ stage: "parked", parkCause: "budget" });
    expect(JSON.stringify(r2.log.at(-1))).toContain("Run cap reached: $0.40 of $0.60 spent.");
  });
});
