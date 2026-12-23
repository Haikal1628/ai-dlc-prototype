import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { recommend } from "@starterkit/shared/aidlc/recommend";
import { requestRecord } from "@starterkit/shared/aidlc/store";
import type { Agents } from "../src/agents";
import { Engine } from "../src/engine";
import { FileRunStore, type EngineRecord } from "../src/store";
import { stubAgents } from "../src/stub";
import { freshProject } from "./helpers";

/** The plan check at the plan approval (PRD 12.13 item 4): one read-only call that suggests and never stops a run. */
setDefaultTimeout(120_000);
const YES = { recommend: "change" as const, reasons: ["The request asks for the name.", "No criterion names it."], check: [] };
async function atG1(name: string, planCheck?: Agents["planCheck"]) {
  const dir = await freshProject(name), home = `${dir}-home`, store = new FileRunStore(path.join(home, "runs"));
  const out = requestRecord({ id: 1, title: "Add a farewell message", text: "Users get a farewell message with their name when they leave.", requester: "Rina", at: Date.now() });
  await store.create(out.record as EngineRecord, out.events);
  const engine = new Engine({ dir, home, agents: { ...stubAgents(), ...(planCheck ? { planCheck } : {}) }, store });
  return { engine, run: await engine.advance(1) };
}
const checks = (log: { title: string }[]) => log.filter((e) => e.title.startsWith("Plan check"));

describe("the plan check", () => {
  test("called once with the plan, then the approval waits with its suggestion; what it wrote is undone", async () => {
    let calls = 0, seen = "";
    const { engine, run } = await atG1("pc-ok", async (i) => {
      calls++; seen = i.run.planSummary!.build; writeFileSync(path.join(i.dir, "left.txt"), "x");
      return { meter: { cost: 0.03, ms: 5 }, check: YES };
    });
    expect(run.stage).toBe("g1");
    expect(seen).not.toBe("");
    expect(recommend({ gate: "g1", run })).toEqual({ choice: "change", because: "planChecked" });
    expect(checks(run.log)).toHaveLength(1);
    await engine.advance(1);
    expect(calls).toBe(1);
  });
  test("a check that fails is said once and the approval still waits, with no suggestion", async () => {
    const { engine, run } = await atG1("pc-fail", async () => { throw new Error("no answer"); });
    expect(run.stage).toBe("g1");
    expect(checks(run.log).map((e) => e.title)).toEqual(["Plan check gave no suggestion"]);
    expect(recommend({ gate: "g1", run })).toBeNull();
    expect(checks((await engine.advance(1)).log)).toHaveLength(1);
  });
  test("agents without a plan check change nothing", async () => {
    expect(checks((await atG1("pc-none")).run.log)).toHaveLength(0);
  });
});
