import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { AGENT_MODEL } from "@starterkit/shared/aidlc/model";
import { SEVERITIES, type Severity } from "@starterkit/shared/aidlc/run";
import { CHECK_MAX, type CheckActivity, type CheckLanguage, type CheckPlace, type UncheckedPart } from "@starterkit/shared/aidlc/security-check";
import { maskText } from "@starterkit/shared/log-redact";
import { placeSlopRules, removeSlopRules } from "./antislop";
import type { Runner } from "./claude";
import { readToolLog } from "./figma-log";
import { CODE, type RepoCopy } from "./security-copy";
import type { Excerpts } from "./security-excerpt";
import { CHECK_HOME, CHECK_SYSTEM, checkPrompt, FINDINGS_FILE } from "./security-prompts";
import type { Raw } from "./security-scan";

/**
 * The Security Engineer's part of a check (PRD 19.9, K-3): it reads the blanked copy with file tools that can't write, weighs
 * what the scanners found and adds what they can't see. What it may not do is held here, not in its prompt alone: it can't
 * dismiss a known weakness of a library or a key of a known form, nor lower one, and a finding it says nothing about stays, unreviewed.
 */
const TOOLS = "Read,Glob,Grep";
/** Findings per call, and calls per check: what is over stays in the report as the scanner's word. */
export const WEIGH_AT_ONCE = 40, WEIGH_CALLS = 10;

const text = { type: "string" } as const, level = { type: "string", enum: [...SEVERITIES] } as const;
export const REVIEW_SCHEMA = {
  type: "object", additionalProperties: false, required: ["findings", "added"],
  properties: {
    findings: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["n", "verdict"],
        properties: { n: { type: "integer" }, verdict: { type: "string", enum: ["real", "false", "same"] }, same: { type: "integer" }, level, title: text, effect: text, fix: text, reason: text },
      },
    },
    added: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["kind", "level", "title", "effect", "fix", "places"],
        properties: {
          kind: { type: "string", enum: ["code", "secret"] }, level, title: text, effect: text, fix: text, cwe: text,
          places: { type: "array", minItems: 1, items: { type: "object", additionalProperties: false, required: ["file", "line"], properties: { file: text, line: { type: "integer" } } } },
        },
      },
    },
  },
} as const;

export interface Said { level: Severity; title: string; effect: string; fix: string }
/** What became of one scanner finding, by its place in the list. Nothing: the agent did not get to it. */
export type Weighed = ({ is: "real" } & Said) | { is: "false"; title: string; reason: string } | { is: "same"; as: number };
export interface Added extends Said { kind: "code" | "secret"; places: CheckPlace[]; refs: string[] }
export interface Reviewed { weighed: Map<number, Weighed>; added: Added[]; unchecked: UncheckedPart[]; cost: number; ms: number; costLowerBound: boolean }

/** A library's weakness is a fact of its version, and a blanked key can't be told from a sample: neither is the agent's to wave away. */
export const mayDismiss = (r: Raw): boolean => r.kind === "code" || (r.kind === "secret" && r.level !== "High" && r.places.some((p) => p.commit === null));

/** Long words that mix digits, small and capital letters: what a key looks like, whatever kind it is. */
const KEYLIKE = /(?<![\w/+-])(?=[\w+=-]*\d)(?=[\w+=-]*[a-z])(?=[\w+=-]*[A-Z])[\w+=-]{24,}/g;
export const cleanText = (s: unknown, max: number, hide: readonly string[] = []): string => {
  let t = typeof s === "string" ? maskText(s).replaceAll("\u0000", "").toWellFormed() : "";
  for (const h of hide) t = t.replaceAll(h, "[redacted]");
  t = t.replace(KEYLIKE, "[redacted]").trim();
  return t.length > max ? `${t.slice(0, max - 1).toWellFormed()}…` : t;
};
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
/** The values written on these lines, so that a password the agent found can't be quoted in what it says of it. */
function valuesAt(code: string, places: readonly CheckPlace[]): string[] {
  return places.flatMap((p) => {
    const l = readFileSync(path.join(code, p.file), "utf8").split("\n")[(p.line ?? 1) - 1] ?? "";
    return [...l.matchAll(/(["'`])((?:(?!\1).){3,})\1/g)].map((m) => m[2]!).concat([...l.matchAll(/[=:]\s*([^\s"'`,;]{3,})/g)].map((m) => m[1]!));
  }).sort((a, b) => b.length - a.length);
}

/**
 * What the agent does, for the terminal of the check: which lines of which file it reads (`excerpt` gives what may be shown of them), what
 * it looks for, what it says. The code a search
 * found and the answer it hands in stay out: a password no scanner knows may stand in them. Its own rule files are not shown.
 */
export function watchCheck(cwd: string, show: (a: CheckActivity) => void, excerpt: Excerpts["read"] = () => null): (line: string) => void {
  const asked = new Map<string, string>(), said = (x: unknown) => cleanText(x, CHECK_MAX.text);
  const parts = (line: string): { type?: string; content: Record<string, unknown>[] } => {
    try {
      const j = JSON.parse(line) as { type?: string; message?: { content?: unknown } } | null;
      return { type: j?.type, content: Array.isArray(j?.message?.content) ? j.message.content as Record<string, unknown>[] : [] };
    } catch { return { content: [] }; }
  };
  return (line) => {
    const { type, content } = parts(line);
    for (const c of content) {
      if (type === "assistant" && c.type === "tool_use") {
        const x = (c.input ?? {}) as Record<string, unknown>, name = String(c.name);
        asked.set(String(c.id), name);
        if (name === "Read") {
          const file = path.relative(cwd, path.resolve(cwd, String(x.file_path ?? ""))).replaceAll("\\", "/");
          const own = file.slice(CODE.length + 1), num = (v: unknown) => (Number.isInteger(v) && (v as number) > 0 ? v as number : null), offset = num(x.offset), limit = num(x.limit);
          const from = offset ?? (limit ? 1 : null), to = limit ? from! + limit - 1 : null;
          if (file.startsWith(`${CODE}/`)) show({ kind: "reading", file: said(own), from, to, code: excerpt(own, from, to) });
        } else if (name === "Glob" || name === "Grep") show({ kind: name === "Glob" ? "listing" : "searching", pattern: said(x.pattern) });
        else if (name === "StructuredOutput") show({ kind: "answering" });
      } else if (type === "assistant" && (c.type === "text" || c.type === "thinking")) {
        const text = said(c.type === "text" ? c.text : c.thinking);
        if (text) show({ kind: c.type === "text" ? "says" : "thinks", text });
      } else if (type === "user" && c.type === "tool_result") {
        const tool = asked.get(String(c.tool_use_id));
        if (c.is_error === true) show({ kind: "refused" });
        else if (tool === "Glob" || tool === "Grep") {
          const text = typeof c.content === "string" ? c.content : Array.isArray(c.content) ? (c.content as { text?: unknown }[]).map((p) => (typeof p?.text === "string" ? p.text : "")).join("\n") : "";
          const lines = text.split("\n").filter((l) => l.trim());
          show({ kind: "found", count: /^No (files|matches) found/i.test(lines[0] ?? "") ? 0 : lines.length });
        }
      }
    }
  };
}

interface Answer { weighed: Map<number, Weighed>; added: Added[]; problems: string[] }
/** What of an answer holds, and what does not in words for its correction. `list`: the findings asked about, by number. */
export function readAnswer(x: unknown, list: ReadonlyMap<number, Raw>, look: boolean, code: string, files: ReadonlySet<string>): Answer {
  const out: Answer = { weighed: new Map(), added: [], problems: [] }, wrong = (p: string) => { out.problems.push(p); };
  const a = (x && typeof x === "object" ? x : {}) as { findings?: unknown; added?: unknown };
  if (!Array.isArray(a.findings) || !Array.isArray(a.added)) { wrong("The answer was not in the shape asked for."); return out; }
  const said = (g: Record<string, unknown>, hide: readonly string[] = []): Said => ({
    level: (SEVERITIES as readonly unknown[]).includes(g.level) ? g.level as Severity : "Medium",
    title: oneLine(cleanText(g.title, CHECK_MAX.title, hide)), effect: cleanText(g.effect, CHECK_MAX.text, hide), fix: cleanText(g.fix, CHECK_MAX.text, hide),
  });
  const whole = (s: Said) => Boolean(s.title && s.effect && s.fix);
  const same = new Map<number, number>();
  for (const g of a.findings as (Record<string, unknown> | null)[]) {
    const n = Number(g?.n), r = list.get(n);
    if (!g || !r) { wrong(`There is no finding ${String(g?.n).slice(0, 20)} to weigh.`); continue; }
    if (out.weighed.has(n) || same.has(n)) { wrong(`Finding ${n} has more than one entry.`); continue; }
    if (g.verdict === "real") {
      const s = said(g);
      if (!whole(s)) { wrong(`Finding ${n} is real, so it needs a title, an effect and a fix.`); continue; }
      out.weighed.set(n, { is: "real", ...s, level: mayDismiss(r) ? s.level : r.level });
    } else if (g.verdict === "false") {
      const reason = cleanText(g.reason, CHECK_MAX.text);
      if (!mayDismiss(r)) wrong(`Finding ${n} can't be dismissed: weigh it as real.`);
      else if (!reason) wrong(`Finding ${n} is set aside without a reason.`);
      else out.weighed.set(n, { is: "false", title: oneLine(cleanText(g.title, CHECK_MAX.title)), reason });
    } else if (g.verdict === "same") same.set(n, Number(g.same));
    else wrong(`Finding ${n} has no verdict.`);
  }
  // Only onto a real one of the same kind: a finding can't go away by pointing at one that was set aside.
  for (const [n, as] of same) {
    if (list.get(n)!.kind === "code" && list.get(as)?.kind === "code" && out.weighed.get(as)?.is === "real") out.weighed.set(n, { is: "same", as });
    else wrong(`Finding ${n} can't be the same as ${as}: that one is no real code finding of this list.`);
  }
  const missing = [...list.keys()].filter((n) => !out.weighed.has(n));
  if (missing.length) wrong(`Not weighed yet: ${missing.join(", ")}.`);
  if (look) for (const g of a.added as (Record<string, unknown> | null)[]) {
    const kind = g?.kind === "secret" ? "secret" as const : "code" as const;
    const places = (Array.isArray(g?.places) ? g.places as (Record<string, unknown> | null)[] : []).flatMap((p): CheckPlace[] => {
      const file = typeof p?.file === "string" ? p.file.replaceAll("\\", "/").replace(new RegExp(`^(\\./)?${CODE}/`), "") : "", line = Number(p?.line);
      const lines = files.has(file) ? readFileSync(path.join(code, file), "utf8").split("\n").length : 0;
      return lines ? [{ file, line: Number.isInteger(line) && line >= 1 && line <= lines ? line : null, commit: null }] : [];
    });
    const s = said(g ?? {}, kind === "secret" ? valuesAt(code, places) : []);
    // A weakness that is nowhere can't be checked by anybody: asked once more, then left out.
    if (!places.length) wrong(`"${s.title.slice(0, 80)}" names no file of the repository.`);
    else if (!whole(s)) wrong(`"${s.title.slice(0, 80)}" needs a title, an effect and a fix.`);
    else out.added.push({ kind, ...s, places, refs: /^CWE-\d+$/.test(String(g!.cwe)) ? [String(g!.cwe)] : [] });
  }
  return out;
}

export interface ReviewJob {
  runner: Runner;
  copy: Pick<RepoCopy, "code" | "files">;
  raw: readonly Raw[];
  /** Whether it also looks for what no scanner sees; not when only secrets or libraries were asked for. */
  look: boolean;
  language: CheckLanguage;
  /** Parts no scanner could read, by name. */
  unread: readonly string[];
  onActivity?: (a: CheckActivity) => void;
  /** The lines people may see of what it reads; none when not given. */
  excerpt?: Excerpts["read"];
  /** AI was switched off, or the check is not wanted any more: the call ends within seconds. */
  signal?: AbortSignal;
}

/** Never throws for what the agent did: what it did not finish is in `unchecked`, and what it finished counts. */
export async function reviewCode(j: ReviewJob): Promise<Reviewed> {
  const out: Reviewed = { weighed: new Map(), added: [], unchecked: [], cost: 0, ms: 0, costLowerBound: false };
  // Nothing to weigh and nothing asked: no agent is paid.
  if (!j.raw.length && !j.look) return out;
  const cwd = path.dirname(j.copy.code), files = new Set(j.copy.files), not = (why: UncheckedPart["why"], n: number | null = null) => { out.unchecked.push({ step: "review", why, what: null, files: n }); };
  // The most severe first: they are what must not be left over.
  const order = j.raw.map((r, n) => ({ n, r })).sort((a, b) => SEVERITIES.indexOf(b.r.level) - SEVERITIES.indexOf(a.r.level));
  const taken = order.slice(0, WEIGH_AT_ONCE * WEIGH_CALLS), parts = Array.from({ length: Math.max(1, Math.ceil(taken.length / WEIGH_AT_ONCE)) }, (_, i) => taken.slice(i * WEIGH_AT_ONCE, (i + 1) * WEIGH_AT_ONCE));
  if (taken.length < order.length) not("tooMany");
  mkdirSync(path.join(cwd, CHECK_HOME), { recursive: true });
  try {
    const rules = placeSlopRules("security", cwd, CHECK_HOME);
    for (const [i, part] of parts.entries()) {
      const list = new Map(part.map((p) => [p.n, p.r])), look = j.look && i === parts.length - 1;
      const known = [...out.weighed.values()].flatMap((w) => (w.is === "real" ? [w.title] : []));
      writeFileSync(path.join(cwd, CHECK_HOME, FINDINGS_FILE), JSON.stringify({
        weigh: part.map(({ n, r }) => ({
          n, kind: r.kind, level: r.level, tool: r.tool, rule: r.rule, says: r.message, refs: r.refs, mayDismiss: mayDismiss(r), ...(r.library ? { library: r.library } : {}),
          places: r.places.slice(0, CHECK_MAX.places).map((p) => (p.commit ? { file: p.file, line: p.line, onlyInHistory: true } : { file: `${CODE}/${p.file}`, line: p.line })),
        })), ...(known.length ? { known } : {}),
      }, null, 1));
      let got: Answer | null = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        const prompt = checkPrompt({ language: j.language, files: files.size, findings: part.length, look, known: known.length, rules, problems: got?.problems ?? [], unread: look ? j.unread : [] });
        const r = await j.runner([
          "-p", prompt, "--append-system-prompt", CHECK_SYSTEM, "--output-format", "stream-json", "--verbose", "--json-schema", JSON.stringify(REVIEW_SCHEMA),
          "--model", AGENT_MODEL, "--effort", "high", "--tools", TOOLS, "--allowedTools", TOOLS,
          "--permission-mode", "dontAsk", "--permission-prompts", "none", "--restricted", "--safe-mode", "--strict-mcp-config", "--no-session-persistence",
        ], cwd, 0, j.onActivity ? watchCheck(cwd, j.onActivity, j.excerpt) : undefined, j.signal);
        const log = readToolLog(r.stdout);
        out.cost += log?.cost ?? 0; out.ms += log?.ms || r.ms;
        if (!log) out.costLowerBound = true;
        const ended = Boolean(log && !log.failed && r.exit === 0 && !j.signal?.aborted), next = ended ? readAnswer(log!.structured, list, look, j.copy.code, files) : null;
        // A correction that is worse than the first answer, or broke off, does not take away what held.
        if (next && (!got || next.weighed.size >= got.weighed.size)) got = next;
        if (!ended) { not(j.signal?.aborted ? "aiOff" : "failed"); break; }
        if (!next!.problems.length) break;
      }
      for (const [n, w] of got?.weighed ?? []) out.weighed.set(n, w);
      out.added.push(...(got?.added ?? []));
      if (got && !out.unchecked.some((u) => u.why !== "tooMany") && got.weighed.size < part.length) not("failed");
      if (out.unchecked.some((u) => u.why === "failed" || u.why === "aiOff")) break;
    }
  } finally {
    removeSlopRules(cwd, CHECK_HOME);
    rmSync(path.join(cwd, CHECK_HOME), { recursive: true, force: true });
  }
  return out;
}
