import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import type { AgentSettings } from "@starterkit/shared/aidlc/model";
import type { Viewer } from "@starterkit/shared/aidlc/run";
import type { AgentInput } from "../src/agents";
import { ModelRefused, modelRefused } from "../src/agents";
import { claudeAgents, type Runner } from "../src/claude";
import { Engine } from "../src/engine";
import { changedScreens } from "../src/figma-screens";
import { stubAgents } from "../src/stub";
import { freshProject, stopServers } from "./helpers";

/** Model and effort per agent (PRD 19.7): the engine's side. */
setDefaultTimeout(300_000);
afterAll(stopServers);
const RINA: Viewer = { person: "Rina", role: "Owner" };
const opt = (args: readonly string[], name: string) => args[args.indexOf(name) + 1];
const CHOSEN: AgentSettings = { Builder: { model: "claude-sonnet-5-6", effort: "high" }, QA: { model: "claude-opus-5-5", effort: "max" }, Planner: { model: "claude-opus-5-6", effort: "medium" } };
const says = (answer: object) => {
  const seen: { model?: string; effort?: string }[] = [];
  const runner: Runner = async (args) => { seen.push({ model: opt(args, "--model"), effort: opt(args, "--effort") }); const out = JSON.stringify({ duration_ms: 5, total_cost_usd: 0.1, ...answer }); return { exit: "is_error" in answer ? 1 : 0, out, stdout: out, ms: 5 } as Awaited<ReturnType<Runner>>; };
  return { seen, runner };
};
const DONE = { result: "", structured_output: { summary: "done" } };
const input = (agentSettings: AgentSettings | undefined, more: Partial<AgentInput> = {}) =>
  ({ run: { id: 1, title: "x", text: "x", planSummary: null, baselineVersion: null, log: [], ...(agentSettings ? { agentSettings } : {}) }, dir: import.meta.dir, runDir: ".aidlc/runs/1/", attempt: 1, findings: [], ci: null, ...more }) as unknown as AgentInput;

describe("what an agent is called with", () => {
  test("its own model and effort, a step higher on a retry; the others as always", async () => {
    const { seen, runner } = says(DONE), a = claudeAgents({ runner, model: "claude-opus-5-5", version: "2.1.358" });
    for (const [i, n] of [[input(CHOSEN), "builder"], [input(CHOSEN, { attempt: 2 }), "builder"], [input(CHOSEN), "planner"], [input(CHOSEN, { attempt: 2 }), "planner"], [input(CHOSEN), "architect"], [input(undefined), "builder"]] as const) await a[n]!(i);
    expect(seen).toEqual([
      { model: "claude-sonnet-5-6", effort: "high" }, { model: "claude-sonnet-5-6", effort: "xhigh" }, { model: "claude-opus-5-6", effort: "medium" },
      { model: "claude-opus-5-6", effort: "high" }, { model: "claude-opus-5-5", effort: "medium" }, { model: "claude-opus-5-5", effort: "medium" },
    ]);
  });
  test("the run's own settings win over the ones the agents were made with, also in the names it records", async () => {
    const { seen, runner } = says(DONE), a = claudeAgents({ runner, model: "claude-opus-5-5", version: "2.1.358", settings: { Builder: { model: "claude-haiku-5-5", effort: "medium" } } });
    await a.builder(input(undefined)); await a.builder(input(CHOSEN));
    expect(seen.map((x) => x.model)).toEqual(["claude-haiku-5-5", "claude-sonnet-5-6"]);
    expect([a.models.Builder, a.modelsFor!(input(CHOSEN).run).Builder, a.modelsFor!(input(CHOSEN).run).QA].map((m) => m!.split(" ")[0])).toEqual(["claude-haiku-5-5", "claude-sonnet-5-6", "claude-opus-5-5"]);
  });
  test("reading which screens changed follows the model only: it stays at low", async () => {
    const { seen, runner } = says({});
    await changedScreens({ runner, setting: { model: "claude-sonnet-5-6", effort: "max" }, dir: ".", files: ["a"], brief: "x", known: [] });
    expect(seen).toEqual([{ model: "claude-sonnet-5-6", effort: "low" }]);
  });
});

describe("a model Claude Code does not take", () => {
  const no = "There's an issue with the selected model (claude-haiku-5-5). It may not exist or you may not have access to it.";
  test("stops the step in every role with the reason, QA's too; no other model is tried", async () => {
    const { seen, runner } = says({ is_error: true, result: no }), a = claudeAgents({ runner, model: "claude-opus-5-5", version: "x" }), i = input({ QA: { model: "claude-haiku-5-5", effort: "medium" }, Builder: { model: "claude-haiku-5-5", effort: "medium" } });
    for (const f of [a.qa, a.builder]) {
      const e = await f(i).catch((x: unknown) => x);
      expect(e).toBeInstanceOf(ModelRefused);
      expect((e as Error).message).toBe("Claude Code does not take the model chosen for this agent, Haiku 5.5. An Admin can choose another one in Settings, AI helpers. That counts for new requests, so this one has to be sent again.");
    }
    expect(seen.length).toBe(2);
  });
  test("a stored setting that is on no list starts nobody", async () => {
    const { seen, runner } = says(DONE), a = claudeAgents({ runner, model: "claude-opus-5-5", version: "x" });
    const run = { ...input(undefined).run, agentSettings: { Builder: { model: "opus --x" } } as never };
    expect(await a.builder({ ...input(undefined), run }).catch((e: Error) => e.message)).toBe("The model or effort chosen for the agents is not on the list, so no agent was started.");
    expect(seen).toEqual([]);
  });
  test("is told from a usage limit, a busy server and an answer about the project's own model", () => {
    for (const other of ["You've hit your usage limit.", "API Error: 529 overloaded", "The data model was not changed.", "The model file src/model.ts is fine.", "Model Stock does not exist in the database.", "The model is not available in this shop yet."]) expect(modelRefused(other)).toBe(false);
  });
});

test("a request keeps the settings it was sent with, after a restart and once an Admin chose others; its log says what each step used", async () => {
  const dir = await freshProject("setelan-agen"), used: (string | undefined)[] = [], stub = stubAgents();
  const agents = { ...stub, builder: async (i: AgentInput) => { used.push(i.run.agentSettings?.Builder?.model); return { ...(await stub.builder(i)), effort: "xhigh" }; }, modelsFor: (r: { agentSettings?: AgentSettings }) => ({ ...stub.models, Builder: `${r.agentSettings?.Builder?.model} via test` }) };
  const make = (agentSettings: AgentSettings) => new Engine({ dir, home: `${dir}-home`, worktrees: `${dir}-trees`, agents, agentSettings });
  const { id } = await make(CHOSEN).submit(RINA, "Add a farewell message", "Users get a farewell message with their name when they leave.");
  const later = make({ Builder: { model: "claude-haiku-5-5", effort: "medium" } }), g1 = await later.advance(id);
  await later.decideG1(id, RINA, "approve", "", g1.baselineVersion!);
  const r = await later.advance(id), pushed = (await later.since(id, {})).events.find((e) => e.title === "Code and self-tests pushed");
  expect([r.stage, r.agentSettings]).toEqual(["verified", CHOSEN]);
  expect(used).toEqual(["claude-sonnet-5-6"]);
  expect([pushed?.model, pushed?.effort]).toEqual(["claude-sonnet-5-6 via test", "xhigh"]);
});

test("the retry after a red CI is named by the Admin's rules for a request that keeps no settings of its own", async () => {
  const dir = await freshProject("judul-ulang"), broken = { "src/farewell.ts": "export function farewell(name: string): string {\n  return `Bye`;\n}\n" };
  const make = (agentSettings?: AgentSettings) => new Engine({ dir, home: `${dir}-home`, worktrees: `${dir}-trees`, agents: stubAgents({ builds: [broken, {}] }), ...(agentSettings ? { agentSettings } : {}) });
  const { id } = await make().submit(RINA, "Add a farewell message", "Users get a farewell message with their name when they leave.");
  const admin = make({ Builder: { model: "claude-sonnet-5-6", effort: "high" } }), g1 = await admin.advance(id);
  await admin.decideG1(id, RINA, "approve", "", g1.baselineVersion!);
  const r = await admin.advance(id), titles = (await admin.since(id, {})).events.map((e) => e.title);
  expect([r.stage, r.agentSettings]).toEqual(["verified", undefined]);
  expect(titles).toContain("The Software Engineer tries again");
  expect(titles).not.toContain("Retry at high effort");
  expect(() => new Engine({ dir, home: `${dir}-home`, worktrees: `${dir}-trees`, agents: stubAgents(), agentSettings: { Builder: { model: "opus --x" } } as never }).submit(RINA, "x", "A change.")).toThrow("not on the list");
});
