import { describe, expect, it } from "vitest";
import { compareAgents } from "./agent-compare";
import type { LogEv, RunState } from "./run";

const OPUS = "claude-opus-5-5 via Claude Code 2.1.358, Read", SONNET = "claude-sonnet-5-6 via Claude Code 2.1.358, Read";
const step = (actor: LogEv["actor"], model: string | undefined, cost?: number): LogEv => ({ actor, title: "x", text: "x", at: 0, ...(model ? { model } : {}), ...(cost === undefined ? {} : { cost }) });
const run = (log: LogEv[], more: Partial<RunState> = {}) => ({ log, stage: "merged", applying: null, ...more }) as RunState;

describe("cost and retries per agent and model (PRD 19.7, M-5)", () => {
  it("counts a request's cost and its extra calls per model it really ran on, in the team's order, the most used model first", () => {
    const rows = compareAgents([
      run([step("Builder", OPUS, 1), step("Builder", OPUS, 0.5), step("Planner", OPUS, 2)]),
      run([step("Builder", OPUS, 0.5)]),
      run([step("Builder", SONNET, 0.4)]),
    ]);
    expect(rows).toEqual([
      { agent: "Planner", model: "claude-opus-5-5", requests: 1, usd: 2, retries: 0 },
      { agent: "Builder", model: "claude-opus-5-5", requests: 2, usd: 1, retries: 0.5 },
      { agent: "Builder", model: "claude-sonnet-5-6", requests: 1, usd: 0.4, retries: 0 },
    ]);
  });
  it("leaves out a request under way, a product's plan, a step without its cost or model, and who is no agent", () => {
    expect(compareAgents([
      run([step("Builder", OPUS, 1)], { stage: "building" }),
      run([step("Planner", OPUS, 1)], { product: {} as RunState["product"] }),
      run([step("Builder", OPUS), step("Builder", undefined, 1), step("Orchestrator", OPUS, 1)]),
    ])).toEqual([]);
  });
});
