import { describe, expect, setDefaultTimeout, test } from "bun:test";
import path from "node:path";
import { requestRecord } from "@starterkit/shared/aidlc/store";
import { Engine } from "../src/engine";
import { FileRunStore, type EngineRecord } from "../src/store";
import { stubAgents, type StubScript } from "../src/stub";
import { freshProject } from "./helpers";

/**
 * The plan in short form (PRD 12.13 item 1, pesanan C1): the System Analyst's plan-summary.json, read when the plan
 * reaches its approval and bound to the same plan version; one that fails its schema is none, and the run goes on.
 */
setDefaultTimeout(120_000);
const FULL = { title: "Add a farewell message", text: "Users get a farewell message with their name when they leave." };

async function atG1(name: string, script: StubScript = {}) {
  const dir = await freshProject(name), home = `${dir}-home`, store = new FileRunStore(path.join(home, "runs"));
  const out = requestRecord({ id: 1, ...FULL, requester: "Rina", at: Date.now() });
  await store.create(out.record as EngineRecord, out.events);
  return new Engine({ dir, home, agents: stubAgents(script), store }).advance(1);
}

describe("the plan in short form at the plan approval", () => {
  test("read and bound to the plan version the approval is asked on", async () => {
    const r = await atG1("ps-ok");
    expect(r.stage).toBe("g1");
    expect(r.baselineVersion).toMatch(/^[0-9a-f]{64}$/);
    expect(r.planSummary).toEqual({ build: "A farewell for Add a farewell message.", criteria: ["AC-1 farewell names the person."], notIncluded: ["Other languages."], fields: ["backend"], version: r.baselineVersion! });
  });
  test("not JSON, or not the schema: no short form, and the run still waits at the plan approval", async () => {
    for (const [n, bad] of [["ps-text", "{ not json"], ["ps-schema", { build: "x", criteria: [], notIncluded: [], fields: [] }]] as const) {
      const r = await atG1(n, { planSummary: bad });
      expect([r.stage, r.planSummary ?? null]).toEqual(["g1", null]);
    }
  });
});
