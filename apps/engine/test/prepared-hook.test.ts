// The engine's onPrepared hook (F-A7, design ruling 23 Dec 2026): it runs each time a run's own folder is made ready, a
// folder made again inside a step included, before the agent of that step reads it; a hook that throws fails the step.
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import type { AgentInput, Agents } from "../src/agents";
import { Engine } from "../src/engine";
import { stubAgents } from "../src/stub";
import { freshProject } from "./helpers";

setDefaultTimeout(120_000);
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };

describe("onPrepared", () => {
  test("runs in a folder made again inside the step, before its agent; the agent finds what it wrote", async () => {
    const dir = await freshProject("prepared-hook");
    const worktrees = `${dir}-trees`, calls: string[] = [];
    const agents = stubAgents() as unknown as Record<string, unknown>;
    for (const role of ["planner", "builder", "qa"]) {
      const real = agents[role] as (i: AgentInput) => Promise<unknown>;
      agents[role] = async (i: AgentInput) => { calls.push(`agent sees ${existsSync(path.join(i.dir, "HOOK")) ? "the hook's file" : "nothing"}`); return real(i); };
    }
    const engine = new Engine({
      dir, home: `${dir}-home`, worktrees, agents: agents as unknown as Agents,
      onPrepared: async (n, wd) => { calls.push(`hook ${n}`); await Bun.write(path.join(wd, "HOOK"), "x"); },
    });
    const { id } = await engine.submit({ person: "Rina", role: "Owner" }, LIGHT.title, LIGHT.text);
    for (let i = 0; i < 12 && !calls.some((c) => c.startsWith("agent")); i++) {
      rmSync(path.join(worktrees, `run-${id}`), { recursive: true, force: true });
      await engine.step(id);
    }
    expect(calls.find((c) => c.startsWith("agent"))).toBe("agent sees the hook's file");
    expect(calls).toContain(`hook ${id}`);
  });

  test("a hook that throws fails the step: nothing goes on quietly", async () => {
    const dir = await freshProject("prepared-hook-throws");
    let agentRan = false;
    const agents = stubAgents();
    const planner = agents.planner;
    agents.planner = async (i) => { agentRan = true; return planner(i); };
    let broken = false;
    const engine = new Engine({ dir, home: `${dir}-home`, worktrees: `${dir}-trees`, agents, onPrepared: async () => { if (broken) throw new Error("copy failed"); } });
    const { id } = await engine.submit({ person: "Rina", role: "Owner" }, LIGHT.title, LIGHT.text);
    broken = true;
    let failed: unknown = null;
    for (let i = 0; i < 4 && !failed; i++) failed = await engine.step(id).then(() => null, (e: unknown) => e);
    expect((failed as Error).message).toBe("copy failed");
    expect(agentRan).toBe(false);
  });
});
