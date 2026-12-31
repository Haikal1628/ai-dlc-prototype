import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { AGENT_MODEL, type AgentSettings, type Effort, effortOnTry, readAgentSettings, SETTINGS_UNREADABLE } from "@starterkit/shared/aidlc/model";
import { findsCause, QA_NO_ANSWER, SEVERITIES, type Agent, type Models, type Question, type RunState, type Severity } from "@starterkit/shared/aidlc/run";
import { CallFailed, ModelRefused, modelRefused, StepCostLimit, type AgentInput, type Agents, type CallMeter, type Finding, type PlanCheckOut, type QaOut, type SecurityFinding, type SecurityOut, type WorkOut } from "./agents";
import { PLAN_CHECK_MAX, planCheckOf } from "@starterkit/shared/aidlc/plan-check";
import { scrubbedEnv, sh, type Ran } from "./proc";
import { placeSlopRules, removeSlopRules } from "./antislop";
import { placeDeployGuide, removeDeployGuide } from "./deploy-guide";
import { placeStructure, removeStructure } from "./structure";
import { typedBlocks } from "./typing";
import { DESIGN_DIR, DIFF_FILE, SCREENS_DIR, SYSTEM, taskPrompt, type PromptRole } from "./prompts";
import { parseQa, QA_SCHEMA } from "./qa-schema";
import { makeProduct } from "./product";
import { realReferenceShots } from "./reference-shots";
import { shortPlan } from "@starterkit/shared/aidlc/plan-summary";
import { progressBlock, qaChecksIn } from "@starterkit/shared/aidlc/qa-progress";

/**
 * Agents on Claude Code headless (`claude -p`, PRD §4.2). Flags checked against `claude --help` 2.1.348 and
 * code.claude.com/docs (headless, cli-reference) on 2026-12-16:
 * - `--restricted`: no code-running tool unless `--tools` names one, user/project/local settings ignored,
 *   file tools confined to the working directory, bypassPermissions refused.
 * - `--safe-mode`: no CLAUDE.md, skills, plugins, hooks or MCP servers of the person's own setup.
 * - `--permission-mode dontAsk` + `--permission-prompts none`: anything that would ask is denied; nobody answers.
 * - `--tools`: file tools only. No agent runs a command: CI runs the tests, in its own environment.
 * - `--json-schema`: the answer arrives in `structured_output`; absent when the run ends without one (docs).
 * - `--max-turns`, a wall-clock timeout and `--max-budget-usd` per call (PRD 0.98 section 7, pesanan A4): a call that reaches
 *   its dollar limit ends there and the run parks (`stepCostLimit`). That guards one step. The run's own cost cap is another
 *   thing and only warns: past it the run goes on (PRD 0.64).
 * Never `--bare` (it ignores a subscription sign-in), `--dangerously-skip-permissions` or the auto mode.
 */
export type Runner = (args: string[], cwd: string, timeoutMs: number, onLine?: (line: string) => void, signal?: AbortSignal) => Promise<Ran>;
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
export const claudeCli: Runner = (args, cwd, timeoutMs, onLine, signal) => sh([bin(), ...args], cwd, timeoutMs, scrubbedEnv(), { onLine, signal });
/** `claude --version`, e.g. "2.1.348". */
export async function cliVersion(cwd: string): Promise<string> {
  const v = await sh([bin(), "--version"], cwd, 30_000);
  if (v.exit !== 0) throw new Error(`Claude Code is not available: ${v.out.trim()}`);
  return v.out.trim().split(/\s+/)[0] ?? "unknown";
}

type Role = PromptRole;
const ACTOR: Record<Role, Agent> = {
  planner: "Planner", builder: "Builder", qa: "QA", architect: "Architect", designer: "Designer", security: "Security", planCheck: "Planner",
};
/**
 * Per agent call (PRD 0.98 section 7): turns, minutes and dollars. `usd` is the step's own guard (pesanan A4): $3 for the
 * Software Engineer, $1 for the System Analyst and the QA Engineer, $0.50 for the others.
 */
export const LIMITS: Record<Role, { turns: number; minutes: number; usd: number }> = {
  planner: { turns: 30, minutes: 10, usd: 1 },
  builder: { turns: 40, minutes: 20, usd: 3 }, // PRD 0.98 section 7 (pesanan A3): from 15 minutes
  qa: { turns: 20, minutes: 10, usd: 1 },
  architect: { turns: 20, minutes: 8, usd: 0.5 },
  designer: { turns: 20, minutes: 8, usd: 0.5 },
  security: { turns: 20, minutes: 8, usd: 0.5 },
  planCheck: { turns: 15, minutes: 5, usd: 0.5 },
};
const TOOLS: Record<Role, string> = {
  planner: "Read,Glob,Grep,Write,Edit", builder: "Read,Glob,Grep,Write,Edit", qa: "Read,Glob,Grep",
  architect: "Read,Glob,Grep,Write", designer: "Read,Glob,Grep,Write", security: "Read,Glob,Grep", planCheck: "Read,Glob,Grep",
};

/** Effort cascade (PRD §7 "Retry (cascade)", 19.7 M-4): the agent's own setting (medium when it has none) first, a level up on every retry. */
export function effortFor(actor: Agent, attempt: number, settings?: AgentSettings): Effort {
  return effortOnTry(settings?.[actor as keyof AgentSettings]?.effort ?? "medium", attempt);
}

const QUESTION = {
  type: "object", additionalProperties: false, required: ["text", "options", "blocking", "changesScope"],
  properties: {
    text: { type: "string" }, options: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 4 }, blocking: { type: "boolean" },
    changesScope: { type: "boolean" }, suggested: { type: "integer", minimum: 0, maximum: 3 }, suggestedWhy: { type: "string" },
  },
};
const WORK_SCHEMA = {
  type: "object", additionalProperties: false, required: ["summary"],
  properties: { summary: { type: "string" }, question: QUESTION, defaults: { type: "array", items: { type: "string" } }, departures: { type: "array", items: { type: "string" } } },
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
const PLAN_CHECK_SCHEMA = {
  type: "object", additionalProperties: false, required: ["recommend", "reasons", "check"],
  properties: {
    recommend: { enum: ["approve", "change"] }, reasons: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 3 },
    check: { type: "array", items: { type: "string" }, maxItems: PLAN_CHECK_MAX.check },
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

/** The terminal's model (PRD 0.89, pesanan A1): the shared AGENT_MODEL, as the web worker; `--model` names another. */
export const cliModel = (opt: { model?: string }): string => opt.model || AGENT_MODEL;

export interface ClaudeOptions {
  runner: Runner;
  /** One model for every role first (PRD §10 point 3); an alias such as "sonnet" or a full name. */
  model: string;
  /** What an Admin set per agent (PRD 19.7), for a run that has none of its own (`RunState.agentSettings`, which wins). An agent left out works as before. */
  settings?: AgentSettings;
  /** `claude --version`, recorded with the model on every run (TR-12). */
  version: string;
  paths?: { builderPaths: string[]; lockedPaths: string[]; sharedPaths?: string[] };
  /** No turn or time limit on a call either: no `--max-turns`, no kill timer. The worker's and the terminal's default (PRD 1.27). */
  noLimits?: boolean;
  /** Raised turn, time and dollar limits for every call (`raisedLimits`): each role keeps the higher of its own and these. */
  limits?: { turns?: number; minutes?: number; usd?: number };
  /**
   * Each thing an agent does, as it does it (`--live`: the owner watches the agents work, 18 Dec 2026). When set, the call
   * streams (`--output-format stream-json --verbose`) and every tool use, result or message becomes one block through
   * `agentWatcher` (a header line, then the content: an edit's lines, the start of a written file);
   * the answer is still the last line, the same result object `json` gives. Unset: one `json` answer at the end.
   */
  onActivity?: (actor: Agent, line: string) => void;
}

/**
 * The terminal's `--max-turns` / `--max-minutes` (PRD 0.49, decision 20 row): an explicit, whole, positive number that can
 * only raise a role's limit in LIMITS, never lower it or switch it off. Anything else is refused.
 * `--max-step-usd` does the same for a call's dollar limit (owner, 21 Dec 2026: a large request parked on the Designer's $0.50).
 */
export function raisedLimits(opt: Record<string, string | undefined>): { turns?: number; minutes?: number; usd?: number } {
  const out: { turns?: number; minutes?: number; usd?: number } = {};
  for (const [flag, key] of [["max-turns", "turns"], ["max-minutes", "minutes"], ["max-step-usd", "usd"]] as const) {
    const v = opt[flag];
    if (v === undefined) continue;
    const n = Number(v);
    if (!/^\d+$/.test(v) || !Number.isSafeInteger(n) || n < 1) throw new Error(`--${flag} takes a whole number above 0 (it can only raise the default limit).`);
    out[key] = n;
  }
  return out;
}

/** The terminal's limits: none (PRD 1.27), unless the person gives one; then every call has LIMITS, that one raised. */
export function terminalLimits(opt: Record<string, string | undefined>): Pick<ClaudeOptions, "noLimits" | "limits"> {
  const limits = raisedLimits(opt);
  return Object.keys(limits).length ? { limits } : { noLimits: true };
}

const oneLine = (s: string, max: number) => { const t = s.replace(/\s+/g, " ").trim(); return t.length > max ? `${t.slice(0, max - 3)}...` : t; };
/** A path as the agent's working copy names it: relative and with forward slashes, or as given when it lies outside. */
function rel(dir: string, p: unknown): string {
  if (typeof p !== "string" || !p) return "";
  const r = path.relative(dir, p).replace(/\\/g, "/");
  return !r ? "." : r.startsWith("..") || path.isAbsolute(r) ? p.replace(/\\/g, "/") : r;
}
const lineCount = (s: unknown) => (typeof s === "string" ? s.split("\n").length - (s.endsWith("\n") ? 1 : 0) : 0);
/** A line of code kept as written (its spaces too), only cut when it is long. */
const cut = (l: string, max: number) => (l.length > max ? `${l.slice(0, max - 3)}...` : l);
const linesOf = (s: unknown) => (typeof s === "string" ? s.replace(/\r/g, "").replace(/\n$/, "").split("\n") : []);
/** At most `max` lines of `lines`, each with `mark` in front, and how many were left out. */
function shown(lines: string[], mark: string, max: number): string[] {
  const out = lines.slice(0, max).map((l) => `${mark}${l}`);
  if (lines.length > max) out.push(`… ${lines.length - max} more line${lines.length - max === 1 ? "" : "s"}`);
  return out;
}
/** How much of an agent's work shows on screen: enough to follow it, not whole files. */
export const SHOW = { editLines: 40, writeLines: 30, textLines: 15, resultLines: 5 } as const;

/** A tool call as the screen shows it: a header line and, for a change, the change itself (- removed, + added). */
function toolBlock(name: string, x: Record<string, unknown>, dir: string): string {
  const file = rel(dir, x.file_path), where = x.path ? ` in ${rel(dir, x.path)}` : "";
  if (name === "Read") return `Reading ${file}${typeof x.offset === "number" ? ` from line ${x.offset}` : ""}`;
  if (name === "Write") {
    const n = lineCount(x.content);
    return [`Writing ${file} (${n} line${n === 1 ? "" : "s"})`, ...shown(linesOf(x.content), "+ ", SHOW.writeLines)].join("\n");
  }
  if (name === "Edit") {
    const a = linesOf(x.old_string), b = linesOf(x.new_string);
    const head = `Editing ${file} (${a.length} line${a.length === 1 ? "" : "s"} replaced by ${b.length}${x.replace_all === true ? ", every occurrence" : ""})`;
    return [head, ...shown(a, "- ", SHOW.editLines), ...shown(b, "+ ", SHOW.editLines)].join("\n");
  }
  if (name === "Glob") return `Listing files ${oneLine(String(x.pattern ?? ""), 80)}${where}`;
  if (name === "Grep") return `Searching for "${oneLine(String(x.pattern ?? ""), 80)}"${where}`;
  if (name === "StructuredOutput") return ["Handing in the answer", ...shown(linesOf(JSON.stringify(x, null, 1)).map((l) => l.trim()).filter((l) => l && l !== "{" && l !== "}"), "", SHOW.textLines)].join("\n");
  return `Using ${name}`;
}
const textOf = (c: unknown) => (typeof c === "string" ? c : Array.isArray(c) ? c.map((p) => (p && typeof p === "object" && typeof (p as { text?: unknown }).text === "string" ? (p as { text: string }).text : "")).join("\n") : JSON.stringify(c ?? ""));
/** What a tool answered, in one or a few lines: how much was read, what a search found. Silent for a change that went through. */
function resultBlock(name: string, content: unknown): string | null {
  const lines = linesOf(textOf(content)).filter((l) => l.trim());
  const image = Array.isArray(content) && content.some((p) => p && typeof p === "object" && (p as { type?: unknown }).type === "image");
  if (name === "Read") return image ? "  ⎿ Viewed the image" : `  ⎿ Read ${lines.length} line${lines.length === 1 ? "" : "s"}`;
  if (name === "Glob" || name === "Grep") {
    if (!lines.length || /^No (files|matches) found/i.test(lines[0]!)) return "  ⎿ Nothing found";
    return [`  ⎿ ${lines.length} result${lines.length === 1 ? "" : "s"}`, ...shown(lines.map((l) => cut(l, 160)), "    ", SHOW.resultLines)].join("\n");
  }
  return null;
}

/**
 * Reads an agent's `stream-json` lines as they come and turns each into screen blocks (owner, 18 Dec 2026: "the process
 * as Claude Code shows it, for every agent"): every tool call with its content (an edit's removed and added lines, the
 * start of a written file), what each read or search gave back, what the agent says and thinks, and each tool call that
 * was refused or failed. A block's first line says what happens; the lines under it show it. Not JSON, or nothing to show:
 * no block. One watcher per agent call: it remembers which tool each answer belongs to.
 *
 * With `--include-partial-messages` a file shows line by line while the agent types it, and a thought from its start
 * (`typing.ts`); without them every block comes once, whole, as before.
 *
 * `qa` (QA's call with an approved plan, pesanan C4c): each progress line of QA's own text ("QA-CHECK 2: met", a number of
 * the plan's `count` criteria) also becomes one block of its own, after the text. Only an assistant text part counts: a
 * thought, a tool call's input (a file written, a search), a tool's answer and the diff it reads never do.
 */
export function agentWatcher(dir: string, qa?: { attempt: number; count: number }, clock: () => number = Date.now): (line: string) => string[] {
  const tools = new Map<string, string>();
  const typing = typedBlocks((p) => rel(dir, p), clock);
  return (line) => {
    let j: { type?: string; event?: unknown; message?: { content?: unknown } };
    try { j = JSON.parse(line); } catch { return []; }
    if (j.type === "stream_event") return typing.on(j.event);
    const content = Array.isArray(j?.message?.content) ? (j.message!.content as Record<string, unknown>[]) : [];
    if (j.type === "assistant") {
      return content.flatMap((c) => {
        if (c.type === "tool_use") {
          if (typeof c.id === "string") tools.set(c.id, String(c.name));
          // Its lines already showed as they were typed: only the header with the count is new.
          if (c.name === "Write" && typing.typed(c.id)) return [toolBlock("Write", (c.input ?? {}) as Record<string, unknown>, dir).split("\n", 1)[0]!];
          return [toolBlock(String(c.name), (c.input ?? {}) as Record<string, unknown>, dir)];
        }
        if (c.type === "text" && typeof c.text === "string" && c.text.trim()) {
          const checks = qa ? qaChecksIn(c.text.replace(/\r/g, ""), qa.count).map((k) => progressBlock(qa.attempt, k.n, k.met)) : [];
          return [["Says:", ...shown(linesOf(c.text.trim()), "  ", SHOW.textLines)].join("\n"), ...checks];
        }
        if (c.type === "thinking" && typeof c.thinking === "string" && c.thinking.trim()) return [["Thinking:", ...shown(linesOf(c.thinking.trim()), "  ", SHOW.textLines)].join("\n")];
        return [];
      });
    }
    if (j.type === "user") {
      return content.flatMap((c) => {
        if (c.type !== "tool_result") return [];
        if (c.is_error === true) return [`  ⎿ Refused or failed: ${oneLine(textOf(c.content), 200)}`];
        const r = resultBlock(tools.get(String(c.tool_use_id)) ?? "", c.content);
        return r ? [r] : [];
      });
    }
    return [];
  };
}
interface Called { ok: boolean; meter: CallMeter; structured: unknown; message: string; effort: string; lacks: string | null }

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
  // A suggestion is kept only as asked (pesanan C2); `askQuestion` checks it again and drops it on a scope question.
  const changesScope = q.changesScope !== false;
  // The index names an option as the agent sent them: only when none was dropped, so it cannot move to another one.
  const whole = Array.isArray(q.options) && options.length === q.options.length;
  const hint = !changesScope && whole && typeof q.suggested === "number" && typeof q.suggestedWhy === "string" ? { suggested: q.suggested, suggestedWhy: q.suggestedWhy } : {};
  return { text: q.text, options, blocking: q.blocking !== false, changesScope, ...hint };
}

export function claudeAgents(o: ClaudeOptions): Agents {
  const settingsOf = (run: RunState | undefined): AgentSettings => run?.agentSettings ?? o.settings ?? {};
  /** Only what stands on the lists reaches a command line: a stored value may be from another version of the app, or written by hand. */
  const checkedSettings = (run: RunState): AgentSettings => {
    const s = readAgentSettings(settingsOf(run));
    if (!s) throw new Error(SETTINGS_UNREADABLE);
    return s;
  };
  const paths = o.paths ?? { builderPaths: ["src/", "test/"], lockedPaths: ["test/acceptance/"] };
  async function call(role: Role, i: AgentInput, schema: object): Promise<Called> {
    // The plan check is none of the agents: its work is not shown as one of theirs.
    const shown = role !== "planCheck" && Boolean(o.onActivity || i.onActivity);
    const own = LIMITS[role], settings = checkedSettings(i.run), model = settings[ACTOR[role] as keyof AgentSettings]?.model ?? o.model, effort = effortFor(ACTOR[role], i.tries ?? i.attempt, settings);
    const l = { ...own, turns: Math.max(own.turns, o.limits?.turns ?? 0), minutes: Math.max(own.minutes, o.limits?.minutes ?? 0), usd: Math.max(own.usd, o.limits?.usd ?? 0) };
    // The diff goes in a file the agent reads, never in the command line: Windows refuses one over 32,767 characters,
    // and a diff alone can pass that. Removed after the call, before the gate looks at what the agent changed.
    const diffFile = i.diff !== undefined ? path.join(i.dir, i.runDir, DIFF_FILE) : null;
    if (diffFile) writeFileSync(diffFile, i.diff!);
    // The screenshots too: the agent's file tools reach only its working copy, so they wait in the run folder for the call.
    const shotDir = i.screens?.length ? path.join(i.dir, i.runDir, SCREENS_DIR) : null;
    const shots = shotDir ? i.screens!.map((f) => `${i.runDir}${SCREENS_DIR}/${path.basename(f)}`) : [];
    if (shotDir) { mkdirSync(shotDir, { recursive: true }); for (const f of i.screens!) copyFileSync(f, path.join(shotDir, path.basename(f))); }
    const designDir = i.design?.length ? path.join(i.dir, i.runDir, DESIGN_DIR) : null;
    const design = designDir ? i.design!.map((f) => `${i.runDir}${DESIGN_DIR}/${path.basename(f.name)}`) : [];
    if (designDir) { mkdirSync(designDir, { recursive: true }); for (const f of i.design!) copyFileSync(f.file, path.join(designDir, path.basename(f.name))); }
    const rules = placeSlopRules(role, i.dir, i.runDir, role === "architect" && findsCause(i.run)), guide = await placeDeployGuide(role, i), structure = await placeStructure(role, i, paths.lockedPaths);
    const args = [
      "-p", taskPrompt(role, i, paths, !!diffFile, shots, rules, guide, design, structure),
      "--append-system-prompt", SYSTEM[role],
      ...(shown ? ["--output-format", "stream-json", "--verbose", "--include-partial-messages"] : ["--output-format", "json"]), "--json-schema", JSON.stringify(schema),
      "--model", model, "--effort", effort,
      ...(o.noLimits ? [] : ["--max-turns", String(l.turns), "--max-budget-usd", String(l.usd)]),
      "--tools", TOOLS[role], "--allowedTools", TOOLS[role],
      "--permission-mode", "dontAsk", "--permission-prompts", "none",
      "--restricted", "--safe-mode", "--strict-mcp-config", "--no-session-persistence",
    ];
    let r: Ran, lacks: string | null = null;
    try {
      // The terminal's own listener (--live) and the engine's for this call (the web's "See the work"): either or both.
      const watch = shown ? (actor: Agent, line: string) => { o.onActivity?.(actor, line); i.onActivity?.(line); } : undefined;
      const progress = role === "qa" ? { attempt: i.attempt, count: shortPlan(i.run.planSummary, i.run.baselineVersion)?.criteria.length ?? 0 } : undefined;
      const see = watch ? agentWatcher(i.dir, progress) : null;
      r = await o.runner(args, i.dir, o.noLimits ? 0 : l.minutes * 60_000, watch && see ? (line) => { for (const a of see(line)) watch(ACTOR[role], a); } : undefined, i.signal);
    } finally {
      if (diffFile) rmSync(diffFile, { force: true });
      if (shotDir) rmSync(shotDir, { recursive: true, force: true });
      if (designDir) rmSync(designDir, { recursive: true, force: true });
      if (rules.length) removeSlopRules(i.dir, i.runDir);
      if (guide) removeDeployGuide(i);
      if (structure) lacks = removeStructure(role, i);
    }
    // Cut off by a person: no answer to judge in any role (QA's would read as inconclusive).
    if (r.stopped === "asked") throw new Error(`${ACTOR[role]} run was stopped by a person.`);
    const j = parseOut(r), ms = num(j?.duration_ms) || r.ms;
    // Only the CLI's own last line says what the call cost: one cut off at its time limit, or that crashed, never wrote it.
    const meter: CallMeter = typeof j?.total_cost_usd === "number" ? { cost: num(j.total_cost_usd), ms } : { cost: 0, ms, lost: true };
    // The CLI ended the call at its dollar limit: not an answer to judge, the step stops with what it cost.
    if (!o.noLimits && j?.subtype === "error_max_budget_usd") throw new StepCostLimit(meter, l.usd);
    const message = typeof j?.result === "string" && j.result ? j.result
      : r.stopped ? `it was still running after ${l.minutes} minutes` : r.out.trim().slice(-500) || `exit ${r.exit}`;
    const ok = r.exit === 0 && !!j && j.is_error !== true;
    if (!ok && modelRefused(message)) throw new ModelRefused(model, meter);
    return { ok, meter, structured: j?.structured_output, message, effort, lacks };
  }
  async function work(role: "planner" | "builder" | "architect" | "designer", i: AgentInput) {
    const c = await call(role, i, WORK_SCHEMA);
    if (!c.ok || !c.structured || typeof c.structured !== "object") throw new CallFailed(`${ACTOR[role]} run ended without an answer: ${c.message}`, c.meter);
    const s = c.structured as Record<string, unknown>;
    const question = asQuestion(s.question);
    const strings = (x: unknown) => (Array.isArray(x) ? x.filter((d): d is string => typeof d === "string" && d.trim() !== "") : []);
    const defaults = strings(s.defaults), departures = strings(s.departures);
    return { meter: c.meter, effort: c.effort, ...(question ? { question } : {}), ...(role === "planner" ? { defaults } : {}), ...(role === "builder" ? { departures } : {}), ...(c.lacks ? { lacks: c.lacks } : {}) };
  }
  const models = (settings: AgentSettings): Models => {
    const label = (role: Role) => `${settings[ACTOR[role] as keyof AgentSettings]?.model ?? o.model} via Claude Code ${o.version}, ${TOOLS[role]}`;
    return { Planner: label("planner"), Builder: label("builder"), QA: label("qa"), Architect: label("architect"), Designer: label("designer"), Security: label("security") };
  };
  const step = (role: "architect" | "designer") => async (i: AgentInput): Promise<WorkOut> => {
    const w = await work(role, i);
    return { meter: w.meter, effort: w.effort, ...(w.question ? { question: w.question } : {}), ...(w.lacks ? { lacks: w.lacks } : {}) };
  };
  return {
    models: models(o.settings ?? {}),
    modelsFor: (run) => models(settingsOf(run)),
    product: (i) => makeProduct({ ...i, settings: i.settings ?? o.settings, model: o.model, runner: o.runner, photograph: realReferenceShots }),
    planner: (i) => work("planner", i),
    builder: (i) => work("builder", i),
    architect: step("architect"),
    designer: step("designer"),
    async security(i): Promise<SecurityOut> {
      const c = await call("security", i, SECURITY_SCHEMA);
      const findings = c.ok ? parseSecurity(c.structured) : null;
      // Fail closed: an answer that is missing or off the schema is not "no finding"; the run parks for a person.
      if (!findings) throw new CallFailed(`Security Engineer run ended without a valid answer: ${c.ok ? JSON.stringify(c.structured ?? null).slice(0, 500) : c.message}`, c.meter);
      return { meter: c.meter, effort: c.effort, findings };
    },
    async planCheck(i): Promise<PlanCheckOut> {
      const c = await call("planCheck", i, PLAN_CHECK_SCHEMA);
      return { meter: c.meter, effort: c.effort, check: c.ok ? planCheckOf(c.structured) : null };
    },
    async qa(i): Promise<QaOut> {
      const c = await call("qa", i, QA_SCHEMA);
      const a = c.ok ? parseQa(c.structured) : null;
      if (a) return { meter: c.meter, effort: c.effort, ...a };
      const none: Finding[] = [{ criterion: QA_NO_ANSWER, met: false, evidence: c.ok ? "The answer did not match the verdict schema." : `QA did not finish: ${c.message}` }];
      return { meter: c.meter, effort: c.effort, verdict: "INCONCLUSIVE", findings: none, note: `Invalid or missing QA output counts as INCONCLUSIVE, never PASS. Raw answer: ${JSON.stringify(c.structured ?? null).slice(0, 2000)}` };
    },
  };
}
