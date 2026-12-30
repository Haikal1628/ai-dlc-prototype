import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { RunState, Viewer } from "@starterkit/shared/aidlc/run";
import type { AgentInput } from "../src/agents";
import { Engine, type EngineOptions } from "../src/engine";
import { git } from "../src/git";
import { stubAgents } from "../src/stub";
import { freshProject } from "./helpers";

/**
 * A person stops the work while a step is under way (the engine's `signal`; the API worker gives it, and aborts it on Stop
 * AI): the agent or the checks at work end at once, nothing of the step is kept, and the step runs again once the run
 * goes on. The "agents" are stubs; the checks are real.
 */
setDefaultTimeout(120_000);
const RINA: Viewer = { person: "Rina", role: "Owner" };
const LIGHT = ["Fix typo in the greeting label", "The greeting label has a typo that users notice."] as const;
const FULL = ["Add a farewell message", "Users get a farewell message with their name when they leave."] as const;
const CUT = "Step interrupted, cost unknown";
const titles = (r: RunState) => r.log.map((e) => e.title);
const clean = async (dir: string) => expect((await git(dir, "status", "--porcelain")).out.trim()).toBe("");

/** An agent that has written half a file and works until somebody cuts it off; `atWork` is called once it is that far. */
const untilCut = (atWork: () => void) => (i: AgentInput) => new Promise<never>((_, no) => {
  writeFileSync(path.join(i.dir, "src/half.ts"), "export const half = 1;\n");
  i.signal?.addEventListener("abort", () => no(new Error("the call was cut off")), { once: true });
  atWork();
});
async function project(name: string) {
  const dir = await freshProject(name), at = { dir, home: `${dir}-home` };
  return { dir, engine: (o: Partial<EngineOptions>) => new Engine({ ...at, agents: stubAgents(), ...o }) };
}

describe("engine: a person stops the work while a step is under way", () => {
  test("the agent at work: cut off, never taken for a failed one; its step runs again, and the run's cost is a lower bound", async () => {
    const { dir, engine } = await project("cut-build"), stop = new AbortController();
    const first = engine({ signal: stop.signal, agents: { ...stubAgents(), builder: untilCut(() => stop.abort()) } });
    const id = (await first.submit(RINA, ...LIGHT)).id;
    const cut = await first.advance(id);
    expect([cut.stage, cut.parkCause ?? null, cut.costLowerBound]).toEqual(["building", null, true]);
    expect(cut.log.at(-1)).toMatchObject({ actor: "Orchestrator", title: CUT });
    expect(cut.log.at(-1)!.text).toMatch(/^Software Engineer, attempt 1, was cut off because a person stopped the work\. Nothing of it was kept\. /);
    await clean(dir);
    expect(existsSync(path.join(dir, "src/half.ts"))).toBe(false);
    // Whoever runs it next (the stop is lifted) starts the step over, and says nothing twice.
    const tries: unknown[] = [];
    const on = await engine({ agents: { ...stubAgents(), builder: (i) => { tries.push([i.attempt, i.tries]); return stubAgents().builder(i); } } }).advance(id);
    expect(on.stage).toBe("verified");
    // The second call, and still the first try: nothing came of the one that was cut off.
    expect(tries).toEqual([[2, 1]]);
    expect(titles(on).filter((t) => t === CUT)).toHaveLength(1);
    expect((await engine({}).since(id, {})).events.filter((e) => e.title === "Step started" && e.text.startsWith("Builder")).map((e) => e.text)).toEqual(["Builder, attempt 1.", "Builder, attempt 2."]);
  });

  test("stopped before the step began: nothing is started and nothing is logged; `more` says there is still work", async () => {
    const { engine } = await project("cut-before"), stop = new AbortController();
    let calls = 0;
    const e = engine({ signal: stop.signal, agents: { ...stubAgents(), builder: async (i) => { calls++; return stubAgents().builder(i); } } });
    const id = (await e.submit(RINA, ...LIGHT)).id;
    while ((await e.load(id)).stage !== "building") await e.step(id);
    const before = await e.load(id);
    stop.abort();
    const out = await e.step(id);
    expect(out).toEqual({ run: before, more: true });
    expect(calls).toBe(0);
  });

  test("an agent that was done all the same: its work is kept", async () => {
    const { engine } = await project("cut-late"), stop = new AbortController();
    const e = engine({ signal: stop.signal, agents: { ...stubAgents(), builder: async (i) => { const out = await stubAgents().builder(i); stop.abort(); return out; } } });
    const id = (await e.submit(RINA, ...LIGHT)).id;
    const r = await e.advance(id);
    expect([r.stage, r.costLowerBound]).toEqual(["ci", false]);
  });

  test("what a refused change left for the next try is there again after that try was cut off", async () => {
    const { dir, engine } = await project("cut-kept"), stop = new AbortController(), f = path.join(dir, ".aidlc/project.json"), restored: (boolean | undefined)[] = [];
    writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, "utf8")), builderPaths: ["src/", "lib/", "test/"], areas: [{ id: "core", name: "Greetings", paths: ["src/", "test/"] }] }, null, 2));
    await git(dir, "add", "-A");
    await git(dir, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "areas");
    const sees = (then: (i: AgentInput) => Promise<never>) => async (i: AgentInput) => { restored.push(i.restored && existsSync(path.join(i.dir, "src/page.ts"))); return then(i); };
    // The first change also writes outside the request's area: refused, the rest kept for the next try, which a person stops.
    const again = sees(untilCut(() => stop.abort()));
    let calls = 0;
    const first = engine({ signal: stop.signal, agents: { ...stubAgents(), builder: async (i) => {
      if (calls++) return again(i);
      writeFileSync(path.join(i.dir, "src/page.ts"), "export const page = 1;\n");
      mkdirSync(path.join(i.dir, "lib"), { recursive: true });
      writeFileSync(path.join(i.dir, "lib/x.ts"), "export const x = 1;\n");
      return { meter: { cost: 0, ms: 1 } };
    } } });
    const id = (await first.submit(RINA, ...LIGHT, { area: "core" })).id;
    await first.advance(id);
    await engine({ agents: { ...stubAgents(), builder: sees(async () => { throw new Error("seen"); }) } }).advance(id);
    expect(restored).toEqual([true, true]);
  });

  test("the plan check: not a check that gave nothing, but one still to do", async () => {
    const { engine } = await project("cut-check"), stop = new AbortController();
    const first = engine({ signal: stop.signal, agents: { ...stubAgents(), planCheck: untilCut(() => stop.abort()) } });
    const id = (await first.submit(RINA, ...FULL)).id;
    const cut = await first.advance(id);
    expect([cut.stage, cut.costLowerBound, titles(cut).some((t) => t.startsWith("Plan check"))]).toEqual(["g1", true, false]);
    expect(cut.log.at(-1)).toMatchObject({ title: CUT });
    expect(cut.log.at(-1)!.text).toMatch(/^The plan check was cut off because a person stopped the work\./);
    const on = await engine({ agents: stubAgents({ planCheck: { recommend: "approve", reasons: ["One.", "Two."], check: [] } }) }).advance(id);
    expect(titles(on).filter((t) => t.startsWith("Plan check"))).toHaveLength(1);
  });

  test("the project's checks: ended at once, never a red round; what they left behind is gone and they run again", async () => {
    const { dir, engine } = await project("cut-ci"), stop = new AbortController(), wait = `${dir}-home/wait`.replaceAll("\\", "/");
    // A test that lasts for as long as the file is there, and leaves one of its own in the project.
    const slow = `import { existsSync, writeFileSync } from "node:fs";\nimport { test } from "bun:test";\n\ntest("slow", async () => {\n  writeFileSync("left.txt", "x");\n  while (existsSync(${JSON.stringify(wait)})) await Bun.sleep(50);\n}, 60_000);\n`;
    const agents = stubAgents({ builds: [{ "test/slow.test.ts": slow }] });
    // Once the slow test is at work, a person stops it.
    const first = engine({ signal: stop.signal, agents, ciSlot: async (f) => {
      writeFileSync(wait, "");
      const run = f();
      for (let i = 0; i < 400 && !existsSync(path.join(dir, "left.txt")); i++) await Bun.sleep(50);
      stop.abort();
      return run;
    } });
    const id = (await first.submit(RINA, ...LIGHT)).id;
    const t0 = Date.now(), cut = await first.advance(id);
    expect(Date.now() - t0).toBeLessThan(45_000);
    expect([cut.stage, cut.ci, cut.totals.ci, cut.parkCause ?? null, cut.costLowerBound]).toEqual(["ci", 0, 0, null, false]);
    expect(titles(cut).some((t) => t.startsWith("CI "))).toBe(false);
    await clean(dir);
    rmSync(wait);
    const on = await engine({ agents }).advance(id);
    expect(on.stage).toBe("verified");
    expect(titles(on).filter((t) => t === "CI green")).toHaveLength(1);
  });

  test("the browser check gets the signal too, and one that was cut off never parks the run", async () => {
    const { engine } = await project("cut-browser"), stop = new AbortController();
    let given: AbortSignal | undefined;
    const e = engine({ signal: stop.signal, agents: stubAgents({ builds: [{ "src/index.html": "<!doctype html><title>Page</title><p>Hello</p>\n" }] }),
      browserCheck: async (_dir, _entry, _out, _more, signal) => { given = signal; stop.abort(); return { command: { command: "browser check", exit: 3, ms: 1, tail: "" }, pass: false, shots: [], broken: "it was stopped" }; } });
    const id = (await e.submit(RINA, ...LIGHT)).id;
    const r = await e.advance(id);
    expect(given).toBe(stop.signal);
    expect([r.stage, r.parkCause ?? null]).toEqual(["ci", null]);
  });
});
