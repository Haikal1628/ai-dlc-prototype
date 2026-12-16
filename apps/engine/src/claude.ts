import { existsSync } from "node:fs";
import path from "node:path";
import type { Agent, Question } from "@starterkit/shared/aidlc/run";
import type { AgentInput, Agents, Finding, QaOut } from "./agents";
import { sh, type Ran } from "./proc";
import { SYSTEM, taskPrompt } from "./prompts";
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
export type Runner = (args: string[], cwd: string, timeoutMs: number) => Promise<Ran>;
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
export const claudeCli: Runner = (args, cwd, timeoutMs) => sh([bin(), ...args], cwd, timeoutMs);
/** `claude --version`, e.g. "2.1.348". */
export async function cliVersion(cwd: string): Promise<string> {
  const v = await sh([bin(), "--version"], cwd, 30_000);
  if (v.exit !== 0) throw new Error(`Claude Code is not available: ${v.out.trim()}`);
  return v.out.trim().split(/\s+/)[0] ?? "unknown";
}

type Role = "planner" | "builder" | "qa";
const ACTOR: Record<Role, Agent> = { planner: "Planner", builder: "Builder", qa: "QA" };
/** Per agent run. [TBD] in the PRD (§7); conservative starting values, recorded in the engine notebook. */
export const LIMITS: Record<Role, { turns: number; usd: number; minutes: number }> = {
  planner: { turns: 30, usd: 1, minutes: 10 },
  builder: { turns: 40, usd: 2, minutes: 15 },
  qa: { turns: 20, usd: 1, minutes: 10 },
};
const TOOLS: Record<Role, string> = { planner: "Read,Glob,Grep,Write,Edit", builder: "Read,Glob,Grep,Write,Edit", qa: "Read,Glob,Grep" };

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

export interface ClaudeOptions {
  runner: Runner;
  /** One model for every role first (PRD §10 point 3); an alias such as "sonnet" or a full name. */
  model: string;
  /** `claude --version`, recorded with the model on every run (TR-12). */
  version: string;
  paths?: { builderPaths: string[]; lockedPaths: string[] };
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
    const args = [
      "-p", taskPrompt(role, i, paths),
      "--append-system-prompt", SYSTEM[role],
      "--output-format", "json", "--json-schema", JSON.stringify(schema),
      "--model", o.model, "--effort", effort,
      "--max-turns", String(l.turns), "--max-budget-usd", String(Math.min(l.usd, i.maxUsd ?? l.usd)),
      "--tools", TOOLS[role], "--allowedTools", TOOLS[role],
      "--permission-mode", "dontAsk", "--permission-prompts", "none",
      "--restricted", "--safe-mode", "--strict-mcp-config", "--no-session-persistence",
    ];
    const r = await o.runner(args, i.dir, l.minutes * 60_000);
    const j = parseOut(r);
    const message = typeof j?.result === "string" && j.result ? j.result : r.out.trim().slice(-500) || `exit ${r.exit}`;
    return { ok: r.exit === 0 && !!j && j.is_error !== true, cost: num(j?.total_cost_usd), ms: num(j?.duration_ms) || r.ms, structured: j?.structured_output, message, effort };
  }
  async function work(role: "planner" | "builder", i: AgentInput) {
    const c = await call(role, i, WORK_SCHEMA);
    if (!c.ok || !c.structured || typeof c.structured !== "object") throw new Error(`${ACTOR[role]} run ended without an answer: ${c.message}`);
    const s = c.structured as Record<string, unknown>;
    const question = asQuestion(s.question);
    const defaults = Array.isArray(s.defaults) ? s.defaults.filter((d): d is string => typeof d === "string") : [];
    return { meter: { cost: c.cost, ms: c.ms }, effort: c.effort, ...(question ? { question } : {}), ...(role === "planner" ? { defaults } : {}) };
  }
  const label = (role: Role) => `${o.model} via Claude Code ${o.version}, ${TOOLS[role]}`;
  return {
    models: { Planner: label("planner"), Builder: label("builder"), QA: label("qa") },
    planner: (i) => work("planner", i),
    builder: (i) => work("builder", i),
    async qa(i): Promise<QaOut> {
      const c = await call("qa", i, QA_SCHEMA);
      const a = c.ok ? parseQa(c.structured) : null;
      if (a) return { meter: { cost: c.cost, ms: c.ms }, effort: c.effort, ...a };
      const none: Finding[] = [{ criterion: "QA output", met: false, evidence: c.ok ? "The answer did not match the verdict schema." : `QA did not finish: ${c.message}` }];
      return { meter: { cost: c.cost, ms: c.ms }, effort: c.effort, verdict: "INCONCLUSIVE", findings: none, note: `Invalid or missing QA output counts as INCONCLUSIVE, never PASS. Raw answer: ${JSON.stringify(c.structured ?? null).slice(0, 2000)}` };
    },
  };
}
