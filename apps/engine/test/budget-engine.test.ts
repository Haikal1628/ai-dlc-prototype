import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { newRun, runCost, type Viewer } from "@starterkit/shared/aidlc/run";
import { StaleWrite } from "@starterkit/shared/aidlc/store";
import { CallFailed, StepCostLimit, type AgentInput } from "../src/agents";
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

/** A call that gave no answer was paid for all the same (E7): the run's cost holds it, or says it is a lower bound. */
describe("engine: a call that ended without an answer", () => {
  const LOST = "Step interrupted, cost unknown", PAID = "Step ended without an answer";
  const light = ["Fix typo in the greeting label", "The greeting label has a typo."] as const, full = ["Add a farewell message", "Users get a farewell message with their name when they leave."] as const;
  const at = async (name: string, over: object, words: readonly [string, string] = light) => {
    const dir = await freshProject(name), engine = new Engine({ dir, home: `${dir}-home`, agents: { ...stubAgents({ cost: 0.1 }), ...over } });
    return { engine, id: (await engine.submit(RINA, ...words)).id };
  };

  test("the Software Engineer's call failed after $1.37: parked as a failed step, and the $1.37 counts", async () => {
    const { engine, id } = await at("paid-failed", { builder: async () => { throw new CallFailed("Builder run ended without an answer: overloaded", { cost: 1.37, ms: 900 }); } });
    const r = await engine.advance(id);
    expect([r.stage, r.parkCause, runCost(r), r.costLowerBound]).toEqual(["parked", "gate", 1.37, false]);
    expect(r.log.filter((e) => e.title === PAID)).toMatchObject([{ actor: "Builder", cost: 1.37 }]);
    expect(r.log.find((e) => e.title === "Gate failed")!.text).toMatch(/^The Software Engineer failed to run: .*overloaded/);
  });

  test("it never said what it cost: the run's cost is a lower bound; one that failed before any call costs nothing", async () => {
    const lost = await at("lost-failed", { builder: async () => { throw new CallFailed("Builder run ended without an answer: it was still running after 20 minutes", { cost: 0, ms: 900, lost: true }); } });
    const r = await lost.engine.advance(lost.id);
    expect([r.parkCause, r.costLowerBound]).toEqual(["gate", true]);
    expect(r.log.filter((e) => e.title === LOST).map((e) => e.text)).toEqual(["Software Engineer, attempt 1, ended without saying what it cost. Its cost is unknown, so the run's cost is shown as a lower bound."]);
    const none = await at("none-failed", { builder: async () => { throw new Error("claude was not found"); } });
    const n = await none.engine.advance(none.id);
    expect([n.parkCause, n.costLowerBound, n.log.some((e) => e.title === LOST || e.title === PAID)]).toEqual(["gate", false, false]);
  });

  test("QA's call broke off: INCONCLUSIVE as before, and never shown as free", async () => {
    const { engine, id } = await at("lost-qa", { qa: async () => ({ meter: { cost: 0, ms: 5, lost: true }, verdict: "INCONCLUSIVE", findings: [], note: "QA's run ended without an answer." }) });
    const r = await engine.advance(id);
    expect([r.parkCause, r.costLowerBound]).toEqual(["inconclusive", true]);
    expect(r.log.slice(-3).map((e) => e.title).slice(0, 2)).toEqual([LOST, "QA verdict: INCONCLUSIVE"]);
    expect(r.log.find((e) => e.title === "QA verdict: INCONCLUSIVE")!.text).toBe("QA's run ended without an answer.");
  });

  test("the plan check's call: what a failed one cost counts, and one that never said makes a lower bound", async () => {
    const paid = await at("paid-check", { planCheck: async () => { throw new StepCostLimit({ cost: 0.52, ms: 5 }, 0.5); } }, full);
    const r = await paid.engine.advance(paid.id);
    expect([r.stage, r.log.at(-1)!.title, r.log.at(-1)!.cost, r.costLowerBound]).toEqual(["g1", "Plan check gave no suggestion", 0.52, false]);
    const lost = await at("lost-check", { planCheck: async () => ({ meter: { cost: 0, ms: 5, lost: true }, check: null }) }, full);
    const l = await lost.engine.advance(lost.id);
    expect([l.stage, l.log.at(-1)!.title, l.costLowerBound]).toEqual(["g1", "Plan check gave no suggestion", true]);
    expect(l.log.at(-1)!.text).not.toMatch(/Cost/);
    expect(l.log.at(-2)).toMatchObject({ title: LOST });
  });

  test("a person decides G1 while the plan check is at work: the decision stands and the check's cost is kept", async () => {
    for (const [name, end, title, bound] of [
      ["check-late", async () => ({ meter: { cost: 0.12, ms: 5 }, check: null }), "Plan check gave no suggestion", false],
      ["check-lost", async () => { throw new Error("cut off"); }, "Plan check gave no suggestion", false],
      ["check-unsaid", async () => ({ meter: { cost: 0, ms: 5, lost: true as const }, check: null }), LOST, true],
    ] as const) {
      const dir = await freshProject(name), o = { dir, home: `${dir}-home`, worktrees: `${dir}-work` };
      const other = new Engine({ ...o, agents: stubAgents({ cost: 0.1 }) });
      let id = 0, before = 0;
      const planCheck = async () => { before = runCost(await other.decideG1(id, RINA, "approve", "")); return end(); };
      const engine = new Engine({ ...o, agents: { ...stubAgents({ cost: 0.1 }), planCheck } });
      id = (await engine.submit(RINA, ...full)).id;
      const thrown = await engine.advance(id).catch((e: unknown) => e);
      expect(thrown).toBeInstanceOf(StaleWrite);
      const r = await engine.peek(id);
      expect([name, r.stage, r.costLowerBound, r.planCheck ?? null]).toEqual([name, "building", bound, null]);
      expect(runCost(r) - before).toBeCloseTo(name === "check-late" ? 0.12 : 0);
      expect(r.log.some((e) => e.title === title)).toBe(name !== "check-lost");
    }
  });
});

describe("claude adapter: the per-step dollar limit", () => {
  const failing = (json: object | null) => claudeAgents({ runner: async () => ({ exit: 1, out: json ? JSON.stringify(json) : "", ms: 40 }), model: "m", version: "x" });
  test("a call that failed carries what it cost to the engine; without the CLI's last line that is unknown, not $0", async () => {
    for (const role of ["builder", "planner"] as const) {
      const paid = await failing({ is_error: true, result: "overloaded", total_cost_usd: 1.37, duration_ms: 5000 })[role](input).catch((x: unknown) => x);
      expect(paid).toBeInstanceOf(CallFailed);
      expect(paid).toMatchObject({ meter: { cost: 1.37, ms: 5000 } });
      expect(await failing(null)[role](input).catch((x: unknown) => x)).toMatchObject({ name: "CallFailed", meter: { cost: 0, ms: 40, lost: true } });
    }
    expect(await failing(null).security!(input).catch((x: unknown) => x)).toMatchObject({ name: "CallFailed", meter: { lost: true } });
    expect((await failing(null).qa(input)).meter).toEqual({ cost: 0, ms: 40, lost: true });
    expect((await failing(null).planCheck!(input)).meter).toEqual({ cost: 0, ms: 40, lost: true });
  });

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
