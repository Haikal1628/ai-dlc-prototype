import { describe, expect, setDefaultTimeout, test } from "bun:test";
import type { Viewer } from "@starterkit/shared/aidlc/run";
import { BudgetStop } from "../src/agents";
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
});
