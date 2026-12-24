import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { newRun, type Viewer } from "@starterkit/shared/aidlc/run";
import { StepCostLimit, type AgentInput } from "../src/agents";
import { claudeAgents, LIMITS, type Runner } from "../src/claude";
import { Engine } from "../src/engine";
import { git } from "../src/git";
import { stubAgents } from "../src/stub";
import { freshProject } from "./helpers";

/** PRD 0.64 (decision 20 revised): the per-run cost cap warns and never stops a run. The per-step limit is below (A4). */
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

/** PRD 0.98 section 7 (pesanan A4): each agent call has its own dollar limit; reaching it parks the run, cost recorded. */
describe("engine: a step that reaches its cost limit parks the run", () => {
  test("the run parks with stepCostLimit, the step's cost is in its event, and nothing of the step stays in git", async () => {
    const dir = await freshProject("step-cost");
    const inner = stubAgents();
    const agents = {
      ...inner,
      builder: async (i: AgentInput) => { await inner.builder(i); throw new StepCostLimit({ cost: 3.02, ms: 1200 }, 3); },
    } as typeof inner;
    const engine = new Engine({ dir, home: `${dir}-home`, agents });
    const id = (await engine.submit(RINA, "Fix typo in the greeting label", "The greeting label has a typo.")).id;
    const r = await engine.advance(id);
    expect([r.stage, r.parkCause]).toEqual(["parked", "stepCostLimit"]);
    const e = (await engine.since(id, {})).events.find((x) => x.title === "Step stopped at its cost limit")!;
    expect(e).toMatchObject({ actor: "Builder", cost: 3.02, text: "This step reached its cost limit of $3.00. It cost $3.02." });
    // what the stopped step wrote is undone: the branch holds no farewell.ts
    expect((await git(dir, "status", "--porcelain")).out.trim()).toBe("");
    expect((await git(dir, "ls-files", "src/farewell.ts")).out.trim()).toBe("");
    // a person lets it try again, and with a step under its limit the run goes on
    const again = await engine.decideParked(id, { person: "Dimas", role: "Approver" }, "resume", "Try once more");
    expect(again.stage).toBe("building");
  });
});

describe("claude adapter: the per-step dollar limit", () => {
  const run = newRun({ id: 7, title: "Add a farewell message", text: "Users get a farewell with their name.", requester: "Rina", at: 0 });
  const input: AgentInput = { run, dir: "/tmp/sample", runDir: ".aidlc/runs/7/", attempt: 1, findings: [], ci: null };
  const usdOf = (a: string[]) => a[a.indexOf("--max-budget-usd") + 1];
  test("$3 for the Software Engineer, $1 for the System Analyst and the QA Engineer, $0.50 for the others", async () => {
    expect(Object.fromEntries(Object.entries(LIMITS).map(([k, v]) => [k, v.usd]))).toEqual({ planner: 1, builder: 3, qa: 1, architect: 0.5, designer: 0.5, security: 0.5, planCheck: 0.5 });
    const seen: string[] = [];
    const runner: Runner = async (args) => { seen.push(usdOf(args)!); return { exit: 0, out: JSON.stringify({ total_cost_usd: 0.1, duration_ms: 1, structured_output: { summary: "", verdict: "PASS", findings: [{ criterion: "AC-1", met: true, evidence: "x" }] } }), ms: 1 }; };
    const a = claudeAgents({ runner, model: "m", version: "x" });
    await a.builder(input); await a.planner(input); await a.qa(input); await a.architect!(input);
    expect(seen).toEqual(["3", "1", "1", "0.5"]);
  });
  test("a call the CLI ended at its budget throws StepCostLimit with what it cost, for every role, QA included", async () => {
    const runner: Runner = async () => ({ exit: 1, out: JSON.stringify({ is_error: true, subtype: "error_max_budget_usd", total_cost_usd: 1.04, duration_ms: 5000 }), ms: 5000 });
    const a = claudeAgents({ runner, model: "m", version: "x" });
    for (const call of [() => a.qa(input), () => a.planner(input)]) {
      const e = await call().catch((x: unknown) => x);
      expect(e).toBeInstanceOf(StepCostLimit);
      expect(e).toMatchObject({ meter: { cost: 1.04, ms: 5000 }, limitUsd: 1 });
    }
  });
  test("with no limits asked for, no dollar limit is sent either", async () => {
    let args: string[] = [];
    const runner: Runner = async (x) => { args = x; return { exit: 0, out: JSON.stringify({ total_cost_usd: 0, duration_ms: 1, structured_output: { summary: "" } }), ms: 1 }; };
    await claudeAgents({ runner, model: "m", version: "x", noLimits: true }).builder(input);
    expect(args).not.toContain("--max-budget-usd");
  });
});
