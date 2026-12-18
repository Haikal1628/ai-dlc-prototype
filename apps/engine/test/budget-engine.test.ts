import { describe, expect, setDefaultTimeout, test } from "bun:test";
import type { Viewer } from "@starterkit/shared/aidlc/run";
import type { AgentInput } from "../src/agents";
import { Engine } from "../src/engine";
import { stubAgents } from "../src/stub";
import { freshProject } from "./helpers";

/** PRD 0.64 (decision 20 revised): the per-run cost cap warns and never stops a run; no call carries a dollar limit. */
setDefaultTimeout(90_000);
const RINA: Viewer = { person: "Rina", role: "Owner" };

describe("engine: the run cost cap is a warning", () => {
  test("a run past its cap is not parked: it reaches the next gate, and 'Over the cost cap' is logged once", async () => {
    const dir = await freshProject("cap-warn");
    const seen: (number | undefined)[] = [];
    const inner = stubAgents({ cost: 0.4 });
    const spy = <K extends "planner" | "builder" | "qa">(k: K) => async (i: AgentInput) => { seen.push((i as { maxUsd?: number }).maxUsd); return inner[k](i); };
    const agents = { ...inner, planner: spy("planner"), builder: spy("builder"), qa: spy("qa") } as typeof inner;
    const engine = new Engine({ dir, home: `${dir}-home`, agents, runCapUsd: async () => 0.5 });
    const id = (await engine.submit(RINA, "Fix typo in the greeting label", "The greeting label has a typo.")).id;
    const r = await engine.advance(id);
    // Light path: Builder $0.40, then QA $0.40; $0.80 is past the $0.50 cap, and the run still reaches G2.
    expect(r.stage).toBe("verified");
    expect(r.parkCause ?? null).toBeNull();
    expect(seen).toEqual([undefined, undefined]);
    const warned = r.log.filter((e) => e.title === "Over the cost cap");
    expect(warned).toHaveLength(1);
    expect(warned[0]!.text).toBe("This run cost $0.80, over its $0.50 cap. It goes on; the cap only warns.");
    expect(r.log.some((e) => e.title === "Budget limit reached")).toBe(false);
  });

  test("under the cap: no warning", async () => {
    const dir = await freshProject("cap-under");
    const engine = new Engine({ dir, home: `${dir}-home`, agents: stubAgents({ cost: 0.1 }), runCapUsd: async () => 1 });
    const r = await engine.advance((await engine.submit(RINA, "Fix typo in the greeting label", "The greeting label has a typo.")).id);
    expect(r.log.some((e) => e.title === "Over the cost cap")).toBe(false);
  });
});
