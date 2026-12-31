import { describe, expect, test } from "bun:test";
import { newRun } from "@starterkit/shared/aidlc/run";
import type { AgentInput } from "../src/agents";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { AGENT_MODEL } from "@starterkit/shared/aidlc/model";
import { claudeAgents, cliModel, cliPath, effortFor, LIMITS, type Runner } from "../src/claude";
import { SCRATCH, track } from "./helpers";
import { SYSTEM, taskPrompt } from "../src/prompts";
import { parseQa, QA_SCHEMA } from "../src/qa-schema";
import { departuresMarkdown, designDiffers, readDepartures } from "../src/evidence";

/** A fake CLI: records each call and answers with the JSON the test gives. No process starts. */
function fake(answer: (args: string[]) => { exit?: number; json?: unknown }) {
  const calls: { args: string[]; cwd: string; timeoutMs: number }[] = [];
  const runner: Runner = async (args, cwd, timeoutMs) => {
    calls.push({ args, cwd, timeoutMs });
    const a = answer(args);
    return { exit: a.exit ?? 0, out: a.json === undefined ? "not json" : JSON.stringify(a.json), ms: 5 };
  };
  return { calls, runner };
}
const run = newRun({ id: 7, title: "Add a farewell message", text: "Users get a farewell with their name.", requester: "Rina", at: 0 });
const input = (over: Partial<AgentInput> = {}): AgentInput => ({ run, dir: "/tmp/sample", runDir: ".aidlc/runs/7/", attempt: 1, findings: [], ci: null, ...over });
const opt = (v: string[], flag: string) => v[v.indexOf(flag) + 1];

describe("Claude Code adapter: the reviewers' diff (fake runner, no CLI call)", () => {
  test("a 60,000-character diff stays out of the command line: in a file the agent reads, gone before the gate", async () => {
    const dir = track(path.join(SCRATCH, `claude-diff-${process.pid}`));
    mkdirSync(path.join(dir, ".aidlc/runs/7"), { recursive: true });
    const diff = `diff --git a/src/farewell.ts b/src/farewell.ts\n${"+x\n".repeat(20_000)}`;
    const file = path.join(dir, ".aidlc/runs/7/change.diff");
    let during = "";
    const { calls, runner } = fake(() => {
      during = Bun.file(file).size ? "present" : "empty";
      return { json: { result: "", total_cost_usd: 0, duration_ms: 1, structured_output: { verdict: "PASS", findings: [{ criterion: "AC-1", met: true, evidence: "src/farewell.ts" }] } } };
    });
    await claudeAgents({ runner, model: "sonnet", version: "x" }).qa(input({ dir, diff }));
    expect(during).toBe("present");
    expect(await Bun.file(file).exists()).toBe(false);
    const line = calls[0]!.args.join(" ");
    expect(line.length).toBeLessThan(32_767);
    expect(opt(calls[0]!.args, "-p")).toContain(".aidlc/runs/7/change.diff");
    expect(opt(calls[0]!.args, "-p")).not.toContain("+x\n+x");
  });
  test("the approved design's pictures are in the run folder for the call only, also when it fails", async () => {
    const dir = track(path.join(SCRATCH, `claude-design-${process.pid}`)), at = path.join(dir, ".aidlc/runs/7/approved-design");
    mkdirSync(path.join(dir, ".aidlc/runs/7"), { recursive: true });
    const stored = path.join(dir, "stored.png");
    writeFileSync(stored, "a picture");
    const during: boolean[] = [];
    const runner: Runner = async () => { during.push(existsSync(path.join(at, "cart-loading-dark.png"))); throw new Error("spawn failed"); };
    const a = claudeAgents({ runner, model: "sonnet", version: "x" }), design = [{ name: "cart-loading-dark.png", file: stored }];
    for (const call of [a.builder, a.qa]) await expect(call(input({ dir, design }))).rejects.toThrow(/spawn failed/);
    expect([during, existsSync(at), existsSync(stored)]).toEqual([[true, true], false, true]);
  });
  test("the file is removed also when the call fails", async () => {
    const dir = track(path.join(SCRATCH, `claude-diff-fail-${process.pid}`));
    mkdirSync(path.join(dir, ".aidlc/runs/7"), { recursive: true });
    const runner: Runner = async () => { throw new Error("spawn failed"); };
    await expect(claudeAgents({ runner, model: "sonnet", version: "x" }).security!(input({ dir, diff: "diff" }))).rejects.toThrow(/spawn failed/);
    expect(await Bun.file(path.join(dir, ".aidlc/runs/7/change.diff")).exists()).toBe(false);
  });
});

describe("Claude Code adapter (fake runner, no CLI call)", () => {
  test("cut off by a person: the runner gets the caller's signal, and no role makes an answer of it, no INCONCLUSIVE either", async () => {
    const seen: unknown[] = [], { signal } = new AbortController();
    const runner: Runner = async (_args, _cwd, _timeout, _line, given) => { seen.push(given); return { exit: 1, out: "half an ans", ms: 5, stopped: "asked" }; };
    const a = claudeAgents({ runner, model: "sonnet", version: "x" });
    for (const call of [a.planner, a.builder, a.qa, a.architect!, a.designer!, a.security!, a.planCheck!]) await expect(call(input({ signal }))).rejects.toThrow(/stopped by a person/);
    expect(seen).toEqual(Array(7).fill(signal));
  });
  test("a call ended at its time limit says so, not the last piece of what it wrote", async () => {
    const runner: Runner = async () => ({ exit: 1, out: '{"type":"stream_event","event":{"delta', ms: 5, stopped: "time" });
    await expect(claudeAgents({ runner, model: "sonnet", version: "x" }).builder(input())).rejects.toThrow("Builder run ended without an answer: it was still running after 20 minutes");
  });
  test("PRD 0.98 (pesanan A4): every call carries its own dollar limit (--max-budget-usd), beside the turn limit", async () => {
    const { calls, runner } = fake(() => ({ json: { result: "", total_cost_usd: 0, duration_ms: 1, structured_output: { verdict: "PASS", findings: [] } } }));
    await claudeAgents({ runner, model: "sonnet", version: "x" }).qa(input());
    expect(opt(calls[0]!.args, "--max-budget-usd")).toBe(String(LIMITS.qa.usd));
    expect(Number(opt(calls[0]!.args, "--max-turns"))).toBeGreaterThan(0);
  });

  test("noLimits leaves out --max-turns and the kill timer, and keeps the lock-down flags", async () => {
    const { calls, runner } = fake(() => ({ json: { result: "", total_cost_usd: 0, duration_ms: 1, structured_output: { verdict: "PASS", findings: [] } } }));
    await claudeAgents({ runner, model: "sonnet", version: "x", noLimits: true }).qa(input());
    expect(calls[0]!.args).not.toContain("--max-turns");
    expect(calls[0]!.args).not.toContain("--max-budget-usd");
    expect(calls[0]!.timeoutMs).toBe(0);
    expect(calls[0]!.args).toContain("--restricted");
  });

  test("every role runs headless, locked down and limited: no permission skipping, no code-running tool", async () => {
    const { calls, runner } = fake(() => ({ json: { result: "", total_cost_usd: 0.1, duration_ms: 900, structured_output: { verdict: "PASS", findings: [{ criterion: "AC-1", met: true, evidence: "src/farewell.ts" }] } } }));
    const a = claudeAgents({ runner, model: "sonnet", version: "2.1.348" });
    await a.planner(input());
    await a.builder(input());
    await a.qa(input());
    expect(calls).toHaveLength(3);
    for (const { args, cwd, timeoutMs } of calls) {
      expect(cwd).toBe("/tmp/sample");
      expect(timeoutMs).toBeGreaterThan(0);
      for (const f of ["-p", "--restricted", "--safe-mode", "--strict-mcp-config", "--no-session-persistence"]) expect(args).toContain(f);
      expect(opt(args, "--output-format")).toBe("json");
      expect(opt(args, "--permission-mode")).toBe("dontAsk");
      expect(opt(args, "--permission-prompts")).toBe("none");
      expect(opt(args, "--model")).toBe("sonnet");
      expect(Number(opt(args, "--max-turns"))).toBeGreaterThan(0);
      expect(Number(opt(args, "--max-budget-usd"))).toBeGreaterThan(0);
      expect(() => JSON.parse(opt(args, "--json-schema")!)).not.toThrow();
      expect(args.join(" ")).not.toMatch(/dangerously|bypassPermissions|--bare|\bauto\b|Bash|PowerShell|WebFetch|WebSearch/);
    }
    expect(opt(calls[0]!.args, "--tools")).toBe("Read,Glob,Grep,Write,Edit");
    expect(opt(calls[1]!.args, "--tools")).toBe("Read,Glob,Grep,Write,Edit");
    expect(opt(calls[2]!.args, "--tools")).toBe("Read,Glob,Grep");
    // dontAsk denies file edits too (first real run, 2026-12-16): the role's own tools are allowed explicitly, nothing more.
    for (const c of calls) expect(opt(c.args, "--allowedTools")).toBe(opt(c.args, "--tools"));
    expect(a.models.Builder).toMatch(/sonnet.*2\.1\.348/);
  });

  test("effort cascade (PRD §7): the first attempt at medium, every retry at high", () => {
    expect(effortFor("Builder", 1)).toBe("medium");
    expect(effortFor("Builder", 2)).toBe("high");
    expect(effortFor("Builder", 3)).toBe("high");
    expect(effortFor("Planner", 1)).toBe("medium");
  });

  test("an agent an Admin set runs on its own model and effort, a level up on a retry, and its label says so; the others as before (PRD 19.7)", async () => {
    const { calls, runner } = fake(() => ({ json: { result: "", total_cost_usd: 0, duration_ms: 1, structured_output: { summary: "done", verdict: "PASS", findings: [] } } }));
    const a = claudeAgents({ runner, model: AGENT_MODEL, version: "x", settings: { Builder: { model: "claude-sonnet-5-6", effort: "high" } } });
    await a.builder(input());
    await a.builder(input({ attempt: 2 }));
    await a.qa(input());
    expect(calls.map((c) => [opt(c.args, "--model"), opt(c.args, "--effort")])).toEqual([["claude-sonnet-5-6", "high"], ["claude-sonnet-5-6", "xhigh"], [AGENT_MODEL, "medium"]]);
    expect([a.models.Builder, a.models.QA]).toEqual([expect.stringMatching(/^claude-sonnet-5-6 via /), expect.stringMatching(/^claude-opus-5-5 via /)]);
  });

  test("an attempt that was cut off, or lost with its process, is no retry: the next one runs, and is told, as if it were that one", async () => {
    const { calls, runner } = fake(() => ({ json: { result: "", total_cost_usd: 0.2, duration_ms: 10, structured_output: { summary: "done" } } }));
    const a = claudeAgents({ runner, model: "sonnet", version: "x" });
    await a.builder(input({ attempt: 2, tries: 1 }));
    await a.builder(input({ attempt: 3, tries: 2 }));
    expect(calls.map((x) => opt(x.args, "--effort"))).toEqual(["medium", "high"]);
    expect(calls.map((x) => /^## Attempt\n(\d+)$/m.exec(opt(x.args, "-p")!)?.[1])).toEqual(["1", "2"]);
  });

  test("the Builder's retry runs at high effort and carries QA's findings and the CI failure", async () => {
    const { calls, runner } = fake(() => ({ json: { result: "", total_cost_usd: 0.2, duration_ms: 10, structured_output: { summary: "fixed" } } }));
    const out = await claudeAgents({ runner, model: "sonnet", version: "x" }).builder(input({
      attempt: 2, findings: ["AC-1: the name is missing"], ci: { pass: false, ms: 1, commands: [{ command: "bun test", exit: 1, ms: 1, tail: "expected Budi" }] },
    }));
    expect(opt(calls[0]!.args, "--effort")).toBe("high");
    const prompt = opt(calls[0]!.args, "-p")!;
    expect(prompt).toMatch(/AC-1: the name is missing/);
    expect(prompt).toMatch(/expected Budi/);
    expect(out).toMatchObject({ meter: { cost: 0.2, ms: 10 }, effort: "high" });
  });

  test("a Planner question comes back as a blocking question for the Owner", async () => {
    const q = { text: "Which languages?", options: ["English", "English and Indonesian"], blocking: true };
    const { runner } = fake(() => ({ json: { total_cost_usd: 0.05, duration_ms: 10, structured_output: { summary: "", question: q } } }));
    // Without "changesScope" the adapter takes the safe side: a question that may change the scope, with no suggestion.
    expect((await claudeAgents({ runner, model: "sonnet", version: "x" }).planner(input())).question).toEqual({ ...q, changesScope: true });
  });

  test("a suggested answer comes back only on a question that does not change the scope (pesanan C2)", async () => {
    const ask = (extra: object) => fake(() => ({ json: { total_cost_usd: 0.05, duration_ms: 10, structured_output: { summary: "", question: {
      text: "Which date format?", options: ["DD/MM/YYYY", "YYYY-MM-DD"], blocking: true, suggested: 1, suggestedWhy: "The report sorts dates this way.", ...extra } } } })).runner;
    expect((await claudeAgents({ runner: ask({ changesScope: false }), model: "sonnet", version: "x" }).planner(input())).question)
      .toMatchObject({ changesScope: false, suggested: 1, suggestedWhy: "The report sorts dates this way." });
    const scope = (await claudeAgents({ runner: ask({ changesScope: true }), model: "sonnet", version: "x" }).planner(input())).question!;
    expect([scope.suggested, scope.suggestedWhy]).toEqual([undefined, undefined]);
  });

  test("a Planner or Builder run that fails throws (the engine parks the run), never passes silently", async () => {
    const { runner } = fake(() => ({ exit: 1, json: { is_error: true, result: "Budget limit reached" } }));
    await expect(claudeAgents({ runner, model: "sonnet", version: "x" }).builder(input())).rejects.toThrow(/Budget limit reached/);
  });

  test("QA output that is missing, broken or self-contradicting is INCONCLUSIVE, never PASS", async () => {
    const answers: unknown[] = [
      { total_cost_usd: 0.1 },
      { structured_output: { verdict: "MAYBE", findings: [] } },
      { structured_output: { verdict: "PASS", findings: [{ criterion: "AC-1", met: false, evidence: "no" }] } },
      { structured_output: { verdict: "PASS", findings: [] } },
      { structured_output: { verdict: "BLOCKED", findings: [{ criterion: "AC-1", met: false, evidence: "test contradicts spec" }] } },
    ];
    for (const json of answers) {
      const { runner } = fake(() => ({ json }));
      expect((await claudeAgents({ runner, model: "sonnet", version: "x" }).qa(input())).verdict).toBe("INCONCLUSIVE");
    }
    const { runner } = fake(() => ({ exit: 1 }));
    expect((await claudeAgents({ runner, model: "sonnet", version: "x" }).qa(input())).verdict).toBe("INCONCLUSIVE");
  });

  test("a refused QA answer keeps the raw answer in the note, so a person can see why (E3 parallel batch, run a)", async () => {
    const { runner } = fake(() => ({ json: { structured_output: { verdict: "MAYBE", findings: [] } } }));
    const out = await claudeAgents({ runner, model: "sonnet", version: "x" }).qa(input());
    expect(out.verdict).toBe("INCONCLUSIVE");
    expect(out.note).toMatch(/"verdict":"MAYBE"/);
  });

  test("parseQa accepts a well-formed verdict, BLOCKED with its cause included", () => {
    expect(parseQa({ verdict: "BLOCKED", blockedBy: "spec", findings: [{ criterion: "AC-1", met: false, evidence: "contradiction" }], note: "n" }))
      .toEqual({ verdict: "BLOCKED", blockedBy: "spec", findings: [{ criterion: "AC-1", met: false, evidence: "contradiction" }], note: "n" });
    expect(parseQa({ verdict: "FAIL", findings: [{ criterion: "AC-1", met: false, evidence: "x" }] })?.verdict).toBe("FAIL");
  });

  test("parseQa keeps what settled each criterion; one without it, or with a word of its own, keeps its verdict and says nothing", () => {
    const met = { criterion: "AC-1", met: true, evidence: "x" };
    expect(parseQa({ verdict: "PASS", findings: ["test", "picture", "code"].map((proof) => ({ ...met, proof })) })?.findings.map((f) => f.proof)).toEqual(["test", "picture", "code"]);
    for (const bad of [undefined, "a feeling", 1]) expect(parseQa({ verdict: "PASS", findings: [{ ...met, proof: bad }] })).toEqual({ verdict: "PASS", findings: [met] });
    expect(QA_SCHEMA.properties.findings.items.required).toContain("proof");
    expect(SYSTEM.qa).toMatch(/In proof, say what settled it.*"test" only when.*"picture" only when.*else "code"/s);
  });

  test("parseQa keeps what QA did not check; an answer without the list, or with a bad one, keeps its verdict and says nothing", () => {
    const met = { verdict: "PASS", findings: [{ criterion: "AC-1", met: true, evidence: "x" }] };
    expect(parseQa({ ...met, notChecked: [" No phone was tried. ", ""] })?.notChecked).toEqual(["No phone was tried."]);
    expect(parseQa({ ...met, notChecked: [] })?.notChecked).toEqual([]);
    for (const bad of [undefined, "none", [1]]) expect(parseQa({ ...met, notChecked: bad })).toEqual({ verdict: "PASS", findings: met.findings });
  });

  test("parseQa keeps QA's what to try; an answer without it, or with a bad one, keeps its verdict and says nothing", () => {
    const met = { verdict: "PASS", findings: [{ criterion: "AC-1", met: true, evidence: "x" }] };
    expect(parseQa({ ...met, whatToTry: "  Type a name and read the greeting. " })?.whatToTry).toBe("Type a name and read the greeting.");
    for (const bad of [undefined, "", "  ", 3, ["a"]]) expect(parseQa({ ...met, whatToTry: bad })).toEqual({ verdict: "PASS", findings: met.findings });
    expect(QA_SCHEMA.required).not.toContain("whatToTry");
    expect(SYSTEM.qa).toContain("In whatToTry,");
  });
});

describe("prompts", () => {
  test("Planner and Builder must ask the Owner about a conflict with a locked test, never settle it by default (E3 finding)", () => {
    for (const p of [SYSTEM.planner, SYSTEM.builder]) expect(p).toMatch(/conflict.*locked test.*blocking question/is);
    expect(SYSTEM.planner).toMatch(/never.*default/i);
  });
  test("the Builder adds or updates a unit test for its change and never touches locked acceptance tests (E3 batch finding)", () => {
    expect(SYSTEM.builder).toMatch(/add or update a unit test that covers the change; never touch locked acceptance tests/i);
  });
});

describe("cliPath", () => {
  test("an npm .cmd shim on Windows resolves to the executable it starts (a batch file breaks multi-line arguments)", () => {
    const dir = track(path.join(SCRATCH, "cli-path"));
    rmSync(dir, { recursive: true, force: true });
    const exe = path.join(dir, "node_modules/@anthropic-ai/claude-code/bin/claude.exe");
    mkdirSync(path.dirname(exe), { recursive: true });
    writeFileSync(exe, "");
    writeFileSync(path.join(dir, "claude.cmd"), "");
    expect(cliPath(path.join(dir, "claude.cmd"))).toBe(exe);
    expect(cliPath(path.join(dir, "other.cmd"))).toBe(path.join(dir, "other.cmd"));
    expect(cliPath("/usr/local/bin/x")).toBe("/usr/local/bin/x");
  });
});

describe("the Planner after a reroute", () => {
  test("is told what the light attempt changed (files and lines), not the diff", async () => {
    const { buildReady, intakeDone, newRun, rerouteToFull, triaged } = await import("@starterkit/shared/aidlc/run");
    const T = 1_800_000_000_000;
    let r = buildReady(triaged(intakeDone(newRun({ id: 3, title: "Fix typo in a label", text: "The label says Recieve.", requester: "Rina", at: T }), T), T), T, { cost: 0, ms: 1 });
    r = rerouteToFull(r, "The diff touches the high-risk path auth.", T, { cost: 0, ms: 1 }, undefined, { files: [{ path: "src/auth/session.ts", lines: 3 }], sha256: "b".repeat(64) });
    const text = taskPrompt("planner", { run: r, dir: ".", runDir: ".aidlc/runs/3/", attempt: 1, findings: [], ci: null }, { builderPaths: ["src/"], lockedPaths: ["test/acceptance/"] });
    expect(text).toContain("## A light-path attempt was set aside");
    expect(text).toContain("src/auth/session.ts (3 lines)");
    expect(text).toContain("The diff touches the high-risk path auth.");
  });
});

describe("decision 19: agent prompts open with the job name", () => {
  test("System Analyst, Software Engineer, QA Engineer", () => {
    expect(SYSTEM.planner.startsWith("You are the System Analyst")).toBe(true);
    expect(SYSTEM.builder.startsWith("You are the Software Engineer")).toBe(true);
    expect(SYSTEM.qa.startsWith("You are the QA Engineer")).toBe(true);
  });
});

describe("the agents at work on screen (onActivity, fake runner, no CLI call)", () => {
  const dir = path.resolve("/tmp/sample");
  const at = (f: string) => path.join(dir, f);
  /** What `claude -p --output-format stream-json --verbose` writes, one JSON object per line (checked against 2.1.352). */
  const stream = [
    JSON.stringify({ type: "system", subtype: "init", cwd: dir }),
    JSON.stringify({ type: "assistant", message: { content: [{ type: "thinking", thinking: "The null comes from append." }, { type: "text", text: "I start with the router.\nThen the data." }, { type: "tool_use", id: "t1", name: "Read", input: { file_path: at("src/app.js") } }] } }),
    JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1", content: "1\tconst a = 1;\n2\tconst b = 2;\n" }] } }),
    JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id: "t2", name: "Write", input: { file_path: at("src/router.js"), content: "a\nb\nc\n" } }] } }),
    JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t2", content: "File created successfully" }] } }),
    JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id: "t3", name: "Edit", input: { file_path: at("src/app.js"), old_string: "root.append(flashBox());", new_string: "appendNodes(root, [\n  flashBox(),\n]);" } }] } }),
    JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id: "t4", name: "Grep", input: { pattern: "flashBox", path: at("src") } }, { type: "tool_use", id: "t5", name: "Glob", input: { pattern: "**/*.js" } }] } }),
    JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t4", content: "src/app.js:59:function flashBox() {\nsrc/app.js:155:  root.append(flashBox());" }, { type: "tool_result", tool_use_id: "t5", content: "No files found" }] } }),
    JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t9", is_error: true, content: "Permission to use Bash has been denied." }] } }),
    JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id: "t6", name: "StructuredOutput", input: { summary: "done" } }] } }),
    JSON.stringify({ type: "result", subtype: "success", is_error: false, result: "", total_cost_usd: 0.12, duration_ms: 4000, structured_output: { summary: "done" } }),
  ];
  const streaming = () => {
    const calls: { args: string[]; watched: boolean }[] = [];
    const runner: Runner = async (args, _cwd, _t, onLine) => {
      calls.push({ args, watched: !!onLine });
      for (const l of stream) onLine?.(l);
      return { exit: 0, out: stream.join("\n"), stdout: stream.join("\n"), ms: 5 };
    };
    return { calls, runner };
  };

  test("each step is one block, in order: what happens, then the content (edit lines, file start, what a search found)", async () => {
    const { calls, runner } = streaming();
    const seen: string[] = [];
    const out = await claudeAgents({ runner, model: "sonnet", version: "x", onActivity: (a, l) => seen.push(`${a}: ${l}`) }).builder(input({ dir }));
    expect(seen).toEqual([
      "Builder: Thinking:\n  The null comes from append.",
      "Builder: Says:\n  I start with the router.\n  Then the data.",
      "Builder: Reading src/app.js",
      "Builder:   ⎿ Read 2 lines",
      "Builder: Writing src/router.js (3 lines)\n+ a\n+ b\n+ c",
      "Builder: Editing src/app.js (1 line replaced by 3)\n- root.append(flashBox());\n+ appendNodes(root, [\n+   flashBox(),\n+ ]);",
      'Builder: Searching for "flashBox" in src',
      "Builder: Listing files **/*.js",
      "Builder:   ⎿ 2 results\n    src/app.js:59:function flashBox() {\n    src/app.js:155:  root.append(flashBox());",
      "Builder:   ⎿ Nothing found",
      "Builder:   ⎿ Refused or failed: Permission to use Bash has been denied.",
      'Builder: Handing in the answer\n"summary": "done"',
    ]);
    expect(calls[0]!.watched).toBe(true);
    expect(opt(calls[0]!.args, "--output-format")).toBe("stream-json");
    expect(calls[0]!.args).toContain("--verbose");
    // The answer still comes from the last line: the result object, as with json.
    expect(out.meter.cost).toBe(0.12);
  });

  test("a long file or edit shows its start and how much more there is", async () => {
    const { agentWatcher, SHOW } = await import("../src/claude");
    const see = agentWatcher(dir);
    const big = Array.from({ length: 100 }, (_, n) => `line ${n + 1}`).join("\n");
    const [w] = see(JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id: "w", name: "Write", input: { file_path: at("src/big.js"), content: big } }] } }));
    const lines = w!.split("\n");
    expect(lines[0]).toBe("Writing src/big.js (100 lines)");
    expect(lines.length).toBe(1 + SHOW.writeLines + 1);
    expect(lines.at(-1)).toBe(`… ${100 - SHOW.writeLines} more lines`);
  });

  test("without onActivity the call stays one json answer and nothing streams", async () => {
    const { calls, runner } = streaming();
    await claudeAgents({ runner, model: "sonnet", version: "x" }).builder(input({ dir }));
    expect(opt(calls[0]!.args, "--output-format")).toBe("json");
    expect(calls[0]!.args).not.toContain("--verbose");
    expect(calls[0]!.watched).toBe(false);
  });

  test("a line that is not JSON, or says nothing, gives no block", async () => {
    const { agentWatcher } = await import("../src/claude");
    const see = agentWatcher(dir);
    expect(see("not json")).toEqual([]);
    expect(see(JSON.stringify({ type: "rate_limit_event" }))).toEqual([]);
    expect(see(JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "  " }, { type: "thinking", thinking: "" }] } }))).toEqual([]);
    expect(see(JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", name: "Read", input: { file_path: "C:/elsewhere/x.md" } }] } }))).toEqual(["Reading C:/elsewhere/x.md"]);
    expect(see(JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "unknown", content: "File created" }] } }))).toEqual([]);
    // A screenshot QA opens comes back as an image, not as lines of text.
    see(JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id: "img", name: "Read", input: { file_path: at(".aidlc/runs/2/screens/menu-phone-dark.png") } }] } }));
    expect(see(JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "img", content: [{ type: "image", source: { type: "base64", media_type: "image/png", data: "iVBO" } }] }] } }))).toEqual(["  ⎿ Viewed the image"]);
  });
});

describe("departures from the plan (fake runner, no CLI call)", () => {
  test("the Software Engineer's departures come back from its answer; empty or blank entries drop; other roles report none", async () => {
    const { runner } = fake(() => ({ json: { result: "", total_cost_usd: 0, duration_ms: 1, structured_output: { summary: "done", departures: ["Kept the legend: the plan hides it", " ", 3] } } }));
    const a = claudeAgents({ runner, model: "sonnet", version: "x" });
    expect((await a.builder(input())).departures).toEqual(["Kept the legend: the plan hides it"]);
    expect("departures" in (await a.planner(input()))).toBe(false);
  });

  test("the prompts: the plan wins over design.md, the Designer keeps its alternative under a fixed heading, QA checks the account", () => {
    expect(SYSTEM.builder).toMatch(/design\.md and the plan .* disagree, follow the plan/s);
    expect(SYSTEM.builder).toMatch(/"departures"/);
    expect(SYSTEM.designer).toMatch(/spec\.md, plan\.md and tasks\.md/);
    expect(SYSTEM.designer).toContain('"## Differs from the plan"');
    const paths = { builderPaths: ["src/"], lockedPaths: ["test/acceptance/"] };
    const qa = taskPrompt("qa", input({ departures: ["Kept the legend"] }), paths);
    expect(qa).toContain("departs from the plan or design.md");
    expect(qa).toContain("- Kept the legend");
    expect(taskPrompt("qa", input(), paths)).not.toContain("departs from the plan");
    expect(taskPrompt("builder", input({ departures: ["x"] }), paths)).not.toContain("departs from the plan");
  });

  test("departures.md keeps the list as data; a file without it reads as not reported", () => {
    expect(readDepartures(departuresMarkdown(["a", "b: c"]))).toEqual(["a", "b: c"]);
    expect(readDepartures(departuresMarkdown([]))).toEqual([]);
    expect(departuresMarkdown([])).toContain("None reported");
    expect(readDepartures("# Departures\n\n- typed by hand\n")).toBeNull();
    expect(readDepartures("<!-- departures: {broken -->")).toBeNull();
  });

  test("the Designer's section runs to the next heading of its level; none, or an empty one, is null", () => {
    const d = "# Design\n\n## Theme\n\nradios\n\n## Differs From The Plan\n\nA radiogroup.\n\n### Why\n\nOne heading.\n\n## Keyboard\n\nTab order.\n";
    expect(designDiffers(d)).toBe("A radiogroup.\n\n### Why\n\nOne heading.");
    expect(designDiffers("# Design\n\n## Theme\n")).toBeNull();
    expect(designDiffers("## Differs from the plan\n\n## Next\n")).toBeNull();
    expect(designDiffers("# Design\r\n\r\n## Differs from the plan\r\n\r\nLast part.\r\n")).toBe("Last part.");
  });
});

describe("the terminal's defaults (pesanan A1, A3)", () => {
  test("the model is the shared AGENT_MODEL (Opus 5.5) unless --model names another", () => {
    expect(AGENT_MODEL).toBe("claude-opus-5-5");
    expect(cliModel({})).toBe(AGENT_MODEL);
    expect(cliModel({ model: "" })).toBe(AGENT_MODEL);
    expect(cliModel({ model: "sonnet" })).toBe("sonnet");
  });
  test("the Software Engineer gets 40 turns and 20 minutes a call (PRD 0.98 section 7); the others keep theirs", () => {
    expect(LIMITS.builder).toMatchObject({ turns: 40, minutes: 20 });
    expect(LIMITS.planner).toMatchObject({ turns: 30, minutes: 10 });
    expect(LIMITS.qa).toMatchObject({ turns: 20, minutes: 10 });
  });
});
