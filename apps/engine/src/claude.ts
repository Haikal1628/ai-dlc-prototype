import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { SEVERITIES, type Agent, type Question, type Severity } from "@starterkit/shared/aidlc/run";
import type { AgentInput, Agents, Finding, QaOut, SecurityFinding, SecurityOut, WorkOut } from "./agents";
import { scrubbedEnv, sh, type Ran } from "./proc";
import { DIFF_FILE, SCREENS_DIR, SYSTEM, taskPrompt, type PromptRole } from "./prompts";
import { parseQa, QA_SCHEMA } from "./qa-schema";

/**
 * Agents on Claude Code headless (`claude -p`, PRD §4.2). Flags checked against `claude --help` 2.1.348 and
 * code.claude.com/docs (headless, cli-reference) on 2026-12-16:
 * - `--restricted`: no code-running tool unless `--tools` names one, user/project/local settings ignored,
 *   file tools confined to the working directory, bypassPermissions refused.
 * - `--safe-mode`: no CLAUDE.md, skills, plugins, hooks or MCP servers of the person's own setup.
 * - `--permission-mode dontAsk` + `--permission-prompts none`: anything that would ask is denied; nobody answers.
 * - `--tools`: file tools only. No agent runs a command: CI runs the tests, in its own environment.
 * - `--json-schema`: the answer arrives in `structured_output`; absent when the run ends without one (docs).
 * - `--max-turns`, `--max-budget-usd` (a client-side estimate, can pass the cap a little) and a wall-clock timeout.
 * Never `--bare` (it ignores a subscription sign-in), `--dangerously-skip-permissions` or the auto mode.
 */
export type Runner = (args: string[], cwd: string, timeoutMs: number, onLine?: (line: string) => void) => Promise<Ran>;
/** The real CLI. Only scripts the owner starts use it; engine tests never do (`test/boundaries.test.ts`). */
/**
 * The CLI's executable. npm on Windows installs `claude.cmd`, a batch file that passes `%*` on: it breaks an argument
 * holding a newline, and prompts hold many. So the shim resolves to the `claude.exe` it would start.
 */
export function cliPath(found: string): string {
  if (path.basename(found).toLowerCase() !== "claude.cmd") return found;
  const exe = path.join(path.dirname(found), "node_modules/@anthropic-ai/claude-code/bin/claude.exe");
  return existsSync(exe) ? exe : found;
}
const bin = () => cliPath(Bun.which("claude") ?? "claude");
export const claudeCli: Runner = (args, cwd, timeoutMs, onLine) => sh([bin(), ...args], cwd, timeoutMs, scrubbedEnv(), onLine);
/** `claude --version`, e.g. "2.1.348". */
export async function cliVersion(cwd: string): Promise<string> {
  const v = await sh([bin(), "--version"], cwd, 30_000);
  if (v.exit !== 0) throw new Error(`Claude Code is not available: ${v.out.trim()}`);
  return v.out.trim().split(/\s+/)[0] ?? "unknown";
}

type Role = PromptRole;
const ACTOR: Record<Role, Agent> = {
  planner: "Planner", builder: "Builder", qa: "QA", analyst: "BusinessAnalyst", architect: "Architect", designer: "Designer", testAutomation: "TestAutomation", security: "Security",
};
/**
 * Per agent run. [TBD] in the PRD (§7); conservative starting values, recorded in the engine notebook. The conditional
 * roles get less: the run's $1 covers every agent together (PRD §4.5.2); `real-cli.ts` and the API worker wrap these agents
 * in `capped`, which lowers each call's limit to what the run has left.
 */
export const LIMITS: Record<Role, { turns: number; usd: number; minutes: number }> = {
  planner: { turns: 30, usd: 1, minutes: 10 },
  builder: { turns: 40, usd: 2, minutes: 15 },
  qa: { turns: 20, usd: 1, minutes: 10 },
  analyst: { turns: 10, usd: 0.3, minutes: 5 },
  architect: { turns: 20, usd: 0.4, minutes: 8 },
  designer: { turns: 20, usd: 0.4, minutes: 8 },
  testAutomation: { turns: 30, usd: 0.6, minutes: 10 },
  security: { turns: 20, usd: 0.4, minutes: 8 },
};
/** The Business Analyst has no repository access (PRD §4.5.1): it writes its one file and reads nothing of the code. */
const TOOLS: Record<Role, string> = {
  planner: "Read,Glob,Grep,Write,Edit", builder: "Read,Glob,Grep,Write,Edit", qa: "Read,Glob,Grep", analyst: "Write",
  architect: "Read,Glob,Grep,Write", designer: "Read,Glob,Grep,Write", testAutomation: "Read,Glob,Grep,Write", security: "Read,Glob,Grep",
};

/** Effort cascade (PRD §7 "Retry (cascade)"): the first attempt at medium, every retry of the role at high. */
export function effortFor(_actor: Agent, attempt: number): "medium" | "high" {
  return attempt <= 1 ? "medium" : "high";
}

const QUESTION = {
  type: "object", additionalProperties: false, required: ["text", "options", "blocking"],
  properties: { text: { type: "string" }, options: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 4 }, blocking: { type: "boolean" } },
};
const WORK_SCHEMA = {
  type: "object", additionalProperties: false, required: ["summary"],
  properties: { summary: { type: "string" }, question: QUESTION, defaults: { type: "array", items: { type: "string" } } },
};

const SECURITY_SCHEMA = {
  type: "object", additionalProperties: false, required: ["findings"],
  properties: {
    findings: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["level", "title", "advice"],
        properties: { level: { type: "string", enum: [...SEVERITIES] }, title: { type: "string" }, file: { type: "string" }, advice: { type: "string" } },
      },
    },
  },
};
/** The Security Engineer's answer, or null when it does not match the schema (the step then fails closed). */
export function parseSecurity(x: unknown): SecurityFinding[] | null {
  if (!x || typeof x !== "object" || !Array.isArray((x as { findings?: unknown }).findings)) return null;
  const out: SecurityFinding[] = [];
  for (const f of (x as { findings: unknown[] }).findings) {
    const g = f as Record<string, unknown> | null;
    if (!g || !(SEVERITIES as readonly unknown[]).includes(g.level) || typeof g.title !== "string" || typeof g.advice !== "string") return null;
    out.push({ level: g.level as Severity, title: g.title, advice: g.advice, ...(typeof g.file === "string" ? { file: g.file } : {}) });
  }
  return out;
}

export interface ClaudeOptions {
  runner: Runner;
  /** One model for every role first (PRD §10 point 3); an alias such as "sonnet" or a full name. */
  model: string;
  /** `claude --version`, recorded with the model on every run (TR-12). */
  version: string;
  paths?: { builderPaths: string[]; lockedPaths: string[] };
  /** No dollar limit on a call (the owner's local runs): `--max-budget-usd` is left out; turns and minutes still apply. */
  noSpendCap?: boolean;
  /** No turn or time limit on a call either (the owner's terminal runs, 17 Dec 2026): no `--max-turns`, no kill timer. */
  noLimits?: boolean;
  /**
   * Each thing an agent does, as it does it (`--live`: the owner watches the agents work, 18 Dec 2026). When set, the call
   * streams (`--output-format stream-json --verbose`) and every tool use or message becomes one line through `activity`;
   * the answer is still the last line, the same result object `json` gives. Unset: one `json` answer at the end.
   */
  onActivity?: (actor: Agent, line: string) => void;
}

const oneLine = (s: string, max: number) => { const t = s.replace(/\s+/g, " ").trim(); return t.length > max ? `${t.slice(0, max - 3)}...` : t; };
/** A path as the agent's working copy names it: relative and with forward slashes, or as given when it lies outside. */
function rel(dir: string, p: unknown): string {
  if (typeof p !== "string" || !p) return "";
  const r = path.relative(dir, p).replace(/\\/g, "/");
  return !r ? "." : r.startsWith("..") || path.isAbsolute(r) ? p.replace(/\\/g, "/") : r;
}
const lineCount = (s: unknown) => (typeof s === "string" ? s.split("\n").length - (s.endsWith("\n") ? 1 : 0) : 0);
function toolLine(name: string, x: Record<string, unknown>, dir: string): string {
  const file = rel(dir, x.file_path), where = x.path ? ` in ${rel(dir, x.path)}` : "";
  if (name === "Read") return `Reading ${file}`;
  if (name === "Write") return `Writing ${file} (${lineCount(x.content)} lines)`;
  if (name === "Edit") {
    const a = lineCount(x.old_string), b = lineCount(x.new_string);
    return `Editing ${file} (${a} line${a === 1 ? "" : "s"} replaced by ${b})`;
  }
  if (name === "Glob") return `Listing files ${oneLine(String(x.pattern ?? ""), 80)}${where}`;
  if (name === "Grep") return `Searching for "${oneLine(String(x.pattern ?? ""), 80)}"${where}`;
  if (name === "StructuredOutput") return "Handing in the answer";
  return `Using ${name}`;
}
/**
 * One line of `stream-json` as screen lines: each tool the agent calls, each thing it says, and each tool call that was
 * refused or failed. System, rate-limit and result lines say nothing here; a line that is not JSON is skipped.
 */
export function activity(line: string, dir: string): string[] {
  let j: { type?: string; message?: { content?: unknown } };
  try { j = JSON.parse(line); } catch { return []; }
  const content = Array.isArray(j?.message?.content) ? (j.message!.content as Record<string, unknown>[]) : [];
  if (j.type === "assistant") {
    return content.flatMap((c) => {
      if (c.type === "tool_use") return [toolLine(String(c.name), (c.input ?? {}) as Record<string, unknown>, dir)];
      if (c.type === "text" && typeof c.text === "string" && c.text.trim()) return [`Says: "${oneLine(c.text, 200)}"`];
      return [];
    });
  }
  if (j.type === "user") {
    return content.filter((c) => c.type === "tool_result" && c.is_error === true).map((c) => {
      const t = typeof c.content === "string" ? c.content : JSON.stringify(c.content ?? "");
      return `Tool refused or failed: ${oneLine(t, 160)}`;
    });
  }
  return [];
}
interface Called { ok: boolean; cost: number; ms: number; structured: unknown; message: string; effort: string }

function parseOut(r: Ran): Record<string, unknown> | null {
  const text = (r.stdout ?? r.out).trim();
  for (const line of [text, ...text.split(/\r?\n/).reverse()]) {
    try { const j = JSON.parse(line); if (j && typeof j === "object") return j as Record<string, unknown>; } catch { /* next */ }
  }
  return null;
}
const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);

function asQuestion(x: unknown): Question | undefined {
  if (!x || typeof x !== "object") return undefined;
  const q = x as Record<string, unknown>;
  const options = Array.isArray(q.options) ? q.options.filter((o): o is string => typeof o === "string") : [];
  if (typeof q.text !== "string" || options.length < 2) return undefined;
  return { text: q.text, options, blocking: q.blocking !== false };
}

export function claudeAgents(o: ClaudeOptions): Agents {
  const paths = o.paths ?? { builderPaths: ["src/", "test/"], lockedPaths: ["test/acceptance/"] };
  async function call(role: Role, i: AgentInput, schema: object): Promise<Called> {
    const effort = effortFor(ACTOR[role], i.attempt), l = LIMITS[role];
    // The diff goes in a file the agent reads, never in the command line: Windows refuses one over 32,767 characters,
    // and a diff alone can pass that. Removed after the call, before the gate looks at what the agent changed.
    const diffFile = i.diff !== undefined ? path.join(i.dir, i.runDir, DIFF_FILE) : null;
    if (diffFile) writeFileSync(diffFile, i.diff!);
    // The screenshots too: the agent's file tools reach only its working copy, so they wait in the run folder for the call.
    const shotDir = i.screens?.length ? path.join(i.dir, i.runDir, SCREENS_DIR) : null;
    const shots = shotDir ? i.screens!.map((f) => `${i.runDir}${SCREENS_DIR}/${path.basename(f)}`) : [];
    if (shotDir) { mkdirSync(shotDir, { recursive: true }); for (const f of i.screens!) copyFileSync(f, path.join(shotDir, path.basename(f))); }
    const args = [
      "-p", taskPrompt(role, i, paths, !!diffFile, shots),
      "--append-system-prompt", SYSTEM[role],
      ...(o.onActivity ? ["--output-format", "stream-json", "--verbose"] : ["--output-format", "json"]), "--json-schema", JSON.stringify(schema),
      "--model", o.model, "--effort", effort,
      ...(o.noLimits ? [] : ["--max-turns", String(l.turns)]),
      ...(o.noSpendCap ? [] : ["--max-budget-usd", String(Math.min(l.usd, i.maxUsd ?? l.usd))]),
      "--tools", TOOLS[role], "--allowedTools", TOOLS[role],
      "--permission-mode", "dontAsk", "--permission-prompts", "none",
      "--restricted", "--safe-mode", "--strict-mcp-config", "--no-session-persistence",
    ];
    let r: Ran;
    try {
      const watch = o.onActivity;
      r = await o.runner(args, i.dir, o.noLimits ? 0 : l.minutes * 60_000, watch ? (line) => { for (const a of activity(line, i.dir)) watch(ACTOR[role], a); } : undefined);
    } finally {
      if (diffFile) rmSync(diffFile, { force: true });
      if (shotDir) rmSync(shotDir, { recursive: true, force: true });
    }
    const j = parseOut(r);
    const message = typeof j?.result === "string" && j.result ? j.result : r.out.trim().slice(-500) || `exit ${r.exit}`;
    return { ok: r.exit === 0 && !!j && j.is_error !== true, cost: num(j?.total_cost_usd), ms: num(j?.duration_ms) || r.ms, structured: j?.structured_output, message, effort };
  }
  async function work(role: "planner" | "builder" | "analyst" | "architect" | "designer" | "testAutomation", i: AgentInput) {
    const c = await call(role, i, WORK_SCHEMA);
    if (!c.ok || !c.structured || typeof c.structured !== "object") throw new Error(`${ACTOR[role]} run ended without an answer: ${c.message}`);
    const s = c.structured as Record<string, unknown>;
    const question = asQuestion(s.question);
    const defaults = Array.isArray(s.defaults) ? s.defaults.filter((d): d is string => typeof d === "string") : [];
    return { meter: { cost: c.cost, ms: c.ms }, effort: c.effort, ...(question ? { question } : {}), ...(role === "planner" ? { defaults } : {}) };
  }
  const label = (role: Role) => `${o.model} via Claude Code ${o.version}, ${TOOLS[role]}`;
  const step = (role: "analyst" | "architect" | "designer" | "testAutomation") => async (i: AgentInput): Promise<WorkOut> => {
    const w = await work(role, i);
    return { meter: w.meter, effort: w.effort, ...(w.question ? { question: w.question } : {}) };
  };
  return {
    models: {
      Planner: label("planner"), Builder: label("builder"), QA: label("qa"), BusinessAnalyst: label("analyst"), Architect: label("architect"),
      Designer: label("designer"), TestAutomation: label("testAutomation"), Security: label("security"),
    },
    planner: (i) => work("planner", i),
    builder: (i) => work("builder", i),
    businessAnalyst: step("analyst"),
    architect: step("architect"),
    designer: step("designer"),
    testAutomation: step("testAutomation"),
    async security(i): Promise<SecurityOut> {
      const c = await call("security", i, SECURITY_SCHEMA);
      const findings = c.ok ? parseSecurity(c.structured) : null;
      // Fail closed: an answer that is missing or off the schema is not "no finding"; the run parks for a person.
      if (!findings) throw new Error(`Security Engineer run ended without a valid answer: ${c.ok ? JSON.stringify(c.structured ?? null).slice(0, 500) : c.message}`);
      return { meter: { cost: c.cost, ms: c.ms }, effort: c.effort, findings };
    },
    async qa(i): Promise<QaOut> {
      const c = await call("qa", i, QA_SCHEMA);
      const a = c.ok ? parseQa(c.structured) : null;
      if (a) return { meter: { cost: c.cost, ms: c.ms }, effort: c.effort, ...a };
      const none: Finding[] = [{ criterion: "QA output", met: false, evidence: c.ok ? "The answer did not match the verdict schema." : `QA did not finish: ${c.message}` }];
      return { meter: { cost: c.cost, ms: c.ms }, effort: c.effort, verdict: "INCONCLUSIVE", findings: none, note: `Invalid or missing QA output counts as INCONCLUSIVE, never PASS. Raw answer: ${JSON.stringify(c.structured ?? null).slice(0, 2000)}` };
    },
  };
}
