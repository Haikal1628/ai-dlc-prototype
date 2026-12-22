import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { rmSync } from "node:fs";
import path from "node:path";
import { runCli } from "../src/cli";
import { claudeAgents, LIMITS, raisedLimits, type Runner } from "../src/claude";
import { Engine } from "../src/engine";
import { stubAgents } from "../src/stub";
import { newRun } from "@starterkit/shared/aidlc/run";
import { SCRATCH, track } from "./helpers";

/**
 * PRD 0.49 (decision 20 row, Alvien 17 Dec 2026): a terminal run has the same $1 run cap as the web worker. Only an explicit
 * option raises it (`--max-run-usd`), never to unlimited, and the cap a run started with is in its log (the policy
 * version every line carries). Turn and time limits keep the worker's defaults; `--max-turns` / `--max-minutes` only raise.
 */
setDefaultTimeout(120_000);

const quiet = async <T>(f: () => Promise<T>) => {
  const log = console.log;
  console.log = () => {};
  try { return await f(); } finally { console.log = log; }
};
async function lightRun(name: string, extra: string[], cost: number) {
  const project = track(path.join(SCRATCH, `${name}-${process.pid}`));
  rmSync(project, { recursive: true, force: true });
  rmSync(`${project}.aidlc-home`, { recursive: true, force: true });
  const agents = async () => stubAgents({ cost });
  const cli = (...a: string[]) => quiet(() => runCli([...a, "--project", project, ...extra], agents));
  expect(await cli("sample")).toBe(0);
  expect(await cli("submit", "--as", "Rina:Owner", "--title", "Fix typo in the greeting label", "--text", "The greeting label has a typo.")).toBe(0);
  expect(await cli("advance", "1")).toBe(0);
  return new Engine({ dir: project, home: `${project}.aidlc-home`, agents: stubAgents() }).load(1);
}

describe("terminal spend cap (PRD 0.49)", () => {
  test("PRD 0.64: by default a run's cap is $1 and only warns: two $0.80 calls go on to G2, \"Over the cost cap\" once", async () => {
    const r = await lightRun("cap-default", [], 0.8);
    expect(r.stage).toBe("verified");
    expect(r.parkCause ?? null).toBeNull();
    expect(r.log.filter((e) => e.title === "Over the cost cap").map((e) => e.text)).toEqual(["This run cost $1.60, over its $1.00 cap. It goes on; the cap only warns."]);
    expect(r.policyVersion).toMatch(/\+run-cap-1\.00$/);
  });

  test("--max-run-usd raises it, and the run's log records the value", async () => {
    const r = await lightRun("cap-raised", ["--max-run-usd", "3"], 0.8);
    expect(r.stage).not.toBe("parked");
    expect(r.log.some((e) => e.title === "Over the cost cap")).toBe(false);
    expect(r.policyVersion).toMatch(/\+run-cap-3\.00$/);
  });

  test("a run continued with another cap logs \"Run cap changed to $X\" once, so the log always shows the cap applied", async () => {
    const project = path.join(SCRATCH, `cap-default-${process.pid}`); // at G2 with a $1 cap from the first test
    const cli = (...a: string[]) => quiet(() => runCli([...a, "--project", project], async () => stubAgents({ cost: 0.8 })));
    const titles = async () => (await new Engine({ dir: project, home: `${project}.aidlc-home`, agents: stubAgents() }).since(1, { seq: 0 })).events.map((e) => e.title);
    expect(await cli("advance", "1", "--max-run-usd", "3")).toBe(0);
    expect(await cli("advance", "1", "--max-run-usd", "3")).toBe(0);
    expect((await titles()).filter((t) => t.startsWith("Run cap changed"))).toEqual(["Run cap changed to $3.00"]);
    expect(await cli("show", "1")).toBe(0); // show calls no agent: nothing to record
    expect((await titles()).filter((t) => t.startsWith("Run cap changed"))).toEqual(["Run cap changed to $3.00"]);
    const r = await new Engine({ dir: project, home: `${project}.aidlc-home`, agents: stubAgents() }).load(1);
    expect(r.stage).not.toBe("parked");
  });

  test("no unlimited run: a cap that is not a number from $0.10 to $50 is refused before anything runs", async () => {
    for (const bad of ["0", "-1", "abc", "Infinity", "51", ""]) {
      const project = path.join(SCRATCH, `cap-bad-${process.pid}`);
      const err = await quiet(() => runCli(["show", "1", "--project", project, "--max-run-usd", bad], async () => stubAgents()).catch((e: unknown) => e));
      expect(String(err), bad).toMatch(/--max-run-usd/);
    }
  });
});

describe("terminal turn and time limits (PRD 0.49)", () => {
  const run = newRun({ id: 7, title: "Add a farewell message", text: "Users get a farewell with their name.", requester: "Rina", at: 0 });
  const calls: { args: string[]; timeoutMs: number }[] = [];
  const runner: Runner = async (args, _cwd, timeoutMs) => {
    calls.push({ args, timeoutMs });
    return { exit: 0, out: JSON.stringify({ result: "", total_cost_usd: 0, duration_ms: 1, structured_output: { verdict: "PASS", findings: [{ criterion: "AC-1", met: true, evidence: "x" }] } }), ms: 1 };
  };
  const qa = (o: Partial<Parameters<typeof claudeAgents>[0]> = {}) =>
    claudeAgents({ runner, model: "sonnet", version: "x", ...o }).qa({ run, dir: "/tmp/sample", runDir: ".aidlc/runs/7/", attempt: 1, findings: [], ci: null });
  const turns = (a: string[]) => Number(a[a.indexOf("--max-turns") + 1]);

  test("the defaults are the worker's per-call limits; an option raises them and never lowers them", async () => {
    calls.length = 0;
    await qa();
    await qa({ limits: raisedLimits({ "max-turns": "80", "max-minutes": "45" }) });
    await qa({ limits: raisedLimits({ "max-turns": "5", "max-minutes": "1" }) });
    expect(calls.map((c) => turns(c.args))).toEqual([LIMITS.qa.turns, 80, LIMITS.qa.turns]);
    expect(calls.map((c) => c.timeoutMs)).toEqual([LIMITS.qa.minutes * 60_000, 45 * 60_000, LIMITS.qa.minutes * 60_000]);
  });

  test("a turn or time limit that is not a positive whole number is refused, so none can be switched off", () => {
    for (const bad of ["0", "-3", "abc", "Infinity", "1.5"]) {
      expect(() => raisedLimits({ "max-turns": bad }), bad).toThrow(/--max-turns/);
      expect(() => raisedLimits({ "max-minutes": bad }), bad).toThrow(/--max-minutes/);
    }
    expect(raisedLimits({})).toEqual({});
  });

  test("--max-step-usd raises a call's dollar limit, never lowers it, and cannot switch it off", async () => {
    const usd = (a: string[]) => Number(a[a.indexOf("--max-budget-usd") + 1]);
    calls.length = 0;
    await qa();
    await qa({ limits: raisedLimits({ "max-step-usd": "20" }) });
    await qa({ limits: raisedLimits({ "max-step-usd": "1" }) });
    expect(calls.map((c) => usd(c.args))).toEqual([LIMITS.qa.usd, 20, LIMITS.qa.usd]);
    for (const bad of ["0", "-3", "abc", "Infinity", "1.5"]) expect(() => raisedLimits({ "max-step-usd": bad }), bad).toThrow(/--max-step-usd/);
  });
});
