import {
  CHECK_STEPS, KIND_STEP, dangerous, type CheckActivity, type CheckStep, type FindingKind, type StepState,
} from "@starterkit/shared/aidlc/security-check";
import { BRAND } from "@starterkit/shared/brand";
import type { SecurityActivityDto, SecurityCheckDto, SecurityCheckRowDto } from "@starterkit/shared/contracts/aidlc-security";
import type { MessageKey } from "./i18n/core";
import type { T } from "./i18n";
import { stepTime } from "./components/run-kpis";

/** The Security menu's reading of a check (PRD 19.9). Pure: every word comes from the catalog, nothing is made up here. */

/** A piece of the checked code, its secrets already blanked by the engine. Null: it may not be shown. */
export type CheckCode = { from: number; lines: readonly string[] } | null;
/** What a scanner marked and what the agent opens carry their piece of the code (K-12); a server without it says the file only. */
export type CheckWhat = Exclude<CheckActivity, { kind: "reading" | "flagged" }>
  | { kind: "flagged"; step: CheckStep; tool: string; rule: string | null; file: string; line: number | null; code: CheckCode }
  | { kind: "reading"; file: string; from?: number | null; to?: number | null; code?: CheckCode };
export type CheckEvent = Omit<SecurityActivityDto, "what"> & { what: CheckWhat };
/** When it began to work; a check that waited its turn began later than it was asked for. */
export const startedOf = (c: Pick<SecurityCheckRowDto, "createdAt"> & { startedAt?: string | null }): string | null => (c.startedAt === undefined ? c.createdAt : c.startedAt);
export type Tone = "done" | "warn" | "bad" | "busy" | "off";
export const TONE_DOT: Record<Tone, string> = { done: "bg-healthy-mark", warn: "bg-degraded-mark", bad: "bg-down-mark", busy: "bg-progress-mark", off: "bg-fg-3" };

export const checkHref = (id: string) => `/aidlc/security/${encodeURIComponent(id)}`;
export const going = (c: Pick<SecurityCheckRowDto, "state">) => c.state === "pending" || c.state === "running";
export const whereOf = (t: T, c: Pick<SecurityCheckRowDto, "target">) => (c.target.kind === "project" ? t("checks.where.project") : c.target.location);

/** One line of the list: how it went. A part that was not checked keeps "no findings" from reading as clean. */
export function outcomeOf(t: T, c: SecurityCheckRowDto): { text: string; tone: Tone } {
  if (c.state === "failed") return { text: t(`checks.fail.${c.failure ?? "failed"}`), tone: "bad" };
  if (c.state === "pending") return { text: t(c.waits ? "checks.out.stopped" : "checks.out.pending"), tone: "warn" };
  if (c.state === "running") return { text: t("checks.out.running"), tone: "busy" };
  const n = c.counts ? Object.values(c.counts).reduce((a, b) => a + b, 0) : 0, bad = c.counts ? dangerous(c.counts) : 0, lost = c.unchecked ?? 0;
  const text = [n ? t("checks.out.found", { n }) : t("checks.out.none"), ...(bad ? [t("checks.out.bad", { n: bad })] : []), ...(lost ? [t("checks.out.unchecked", { n: lost })] : [])].join(", ");
  return { text, tone: bad ? "bad" : n || lost ? "warn" : "done" };
}

/** A step as the page draws it: the server's state, or "off" for a kind nobody chose. */
export type Shown = StepState | "off";
type Steps = Pick<SecurityCheckDto, "steps" | "kinds" | "state">;
export function stepsOf(c: Steps): Record<CheckStep, Shown> {
  const off = new Set((Object.keys(KIND_STEP) as FindingKind[]).filter((k) => !c.kinds.includes(k)).map((k) => KIND_STEP[k] as CheckStep));
  return Object.fromEntries(c.steps.map((s) => [s.step, off.has(s.step) ? "off" : s.state === "running" && c.state !== "running" ? "unchecked" : s.state])) as Record<CheckStep, Shown>;
}
export const passed = (s: Shown) => s !== "waiting" && s !== "running";
/** The step at work; null while none is. */
export const nowOf = (c: Steps): CheckStep | null => { const s = stepsOf(c); return CHECK_STEPS.find((k) => s[k] === "running") ?? null; };

/** When each step began: at the last thing the steps before it told. Only what the log says; null when it says nothing. */
export function beganOf(events: readonly CheckEvent[], startedAt: string | null, step: CheckStep): number | null {
  const before = CHECK_STEPS.slice(0, CHECK_STEPS.indexOf(step));
  if (!before.length) return startedAt ? Date.parse(startedAt) : null;
  const last = events.findLast((e) => before.includes(e.step));
  return last ? Date.parse(last.at) : null;
}
/** How long a finished step took: a scanner's own time from the report, else from the log. */
export function tookOf(c: SecurityCheckDto, events: readonly CheckEvent[], startedAt: string | null, step: CheckStep): number | null {
  const own = c.report?.scans.find((s) => s.step === step)?.ms;
  if (own) return own;
  const from = beganOf(events, startedAt, step), last = events.findLast((e) => e.step === step);
  return from !== null && last ? Math.max(0, Date.parse(last.at) - from) : null;
}
export const timeOf = (t: T, ms: number) => (ms < 3_600_000 && ms >= 60_000 ? `${stepTime(t, ms)} ${t("dur.sec", { n: Math.floor(ms / 1000) % 60 })}` : stepTime(t, ms));

const TOOLS: Partial<Record<CheckStep, string>> = { secrets: "Gitleaks", code: "Semgrep", libraries: "OSV" };
/** Who does the step: the system itself, a scanner by its name, or the Security Engineer. */
export const whoOf = (t: T, step: CheckStep): string => (step === "copy" ? BRAND.name : TOOLS[step] ?? t.actor("Security"));

/** The step's result in two or three words, from what it told and the report. */
export function resultOf(t: T, c: SecurityCheckDto, events: readonly CheckEvent[], step: CheckStep, s: Shown): string {
  if (s === "off") return t("checks.res.off");
  if (s === "waiting" || s === "running") return "";
  if (step === "copy") { const w = events.find((e) => e.what.kind === "copied")?.what, n = w?.kind === "copied" ? w.files : c.report?.files; return n === undefined ? "" : t("checks.res.files", { n }); }
  if (s === "unchecked") return t(step === "review" ? "checks.res.unsifted" : "checks.res.unchecked");
  if (step === "review") return c.report ? [t("checks.res.real", { n: c.report.findings.length }), ...(c.report.dismissed.length ? [t("checks.res.aside", { n: c.report.dismissed.length })] : [])].join(", ") : "";
  const n = events.find((e) => e.what.kind === "scanned" && e.what.step === step)?.what;
  return n?.kind === "scanned" ? t("checks.out.found", { n: n.count }) : "";
}
/** What the scanners marked so far, before anyone sifted it. */
export const markedOf = (events: readonly CheckEvent[]) => events.reduce((n, e) => n + (e.what.kind === "scanned" ? e.what.count : 0), 0);

export type LogInk = "cyan" | "mint" | "gold" | "red" | "pink";
/** One line of the terminal: its first word, the rest, and the first word's colour. */
export function logWords(t: T, w: CheckWhat): { head: string; rest: string; ink: LogInk } {
  switch (w.kind) {
    case "copied": return { head: t("checks.log.copied"), rest: t("checks.log.copiedText", { n: w.files, branch: w.branch, commit: w.commit.slice(0, 7) }), ink: "mint" };
    case "scanned": return { head: w.version ? `${w.tool} ${w.version}` : w.tool, rest: w.count ? t("checks.log.scanned", { n: w.count }) : t("checks.log.scannedNone"), ink: "gold" };
    case "notScanned": return { head: w.tool ?? whoOf(t, w.step), rest: ` ${t(`checks.why.${w.why}` as MessageKey)}`, ink: "red" };
    case "flagged": return { head: t("checks.log.flagged"), rest: ` ${w.file}${w.line ? `:${w.line}` : ""}`, ink: "gold" };
    case "reading": return { head: t("checks.log.reading"), rest: ` ${w.file}`, ink: "cyan" };
    case "listing": case "searching": return { head: t("checks.log.searching"), rest: ` ${w.pattern}`, ink: "cyan" };
    case "found": return { head: t("checks.log.found"), rest: t("checks.log.foundText", { n: w.count }), ink: "cyan" };
    case "refused": return { head: t("checks.log.refused"), rest: t("checks.log.refusedText"), ink: "red" };
    case "says": case "thinks": return { head: "", rest: w.text, ink: "pink" };
    case "answering": return { head: t("checks.log.answering"), rest: t("checks.log.answeringText"), ink: "mint" };
    case "shortened": return { head: "", rest: t("checks.log.shortened"), ink: "gold" };
  }
}

/** A place a scanner marked. `verdict`: only from the report, at the end; until then nobody has said. */
export interface Hit { line: number | null; tool: string; verdict?: { real: true; title: string } | { real: false; reason: string } }
/** A file a scanner marked or the agent opened. `parts`: the pieces of it there are, in line order. `hidden`: its content may not be shown. */
export interface Source { file: string; parts: { from: number; lines: readonly string[] }[]; hits: Hit[]; read: boolean; hidden: boolean; /** The lines the agent opened last. */ span: { from: number; to: number } | null }

/** Overlapping or touching pieces of one file become one. */
function joined(parts: readonly { from: number; lines: readonly string[] }[]): Source["parts"] {
  const out: { from: number; lines: string[] }[] = [];
  for (const p of [...parts].sort((a, b) => a.from - b.from)) {
    const last = out.at(-1);
    if (!last || p.from > last.from + last.lines.length) { out.push({ from: p.from, lines: [...p.lines] }); continue; }
    last.lines.push(...p.lines.slice(last.from + last.lines.length - p.from));
  }
  return out;
}

/**
 * The files the check has marked or opened so far, in the order they came up, and the one under the eye now: what the
 * agent reads, else what a scanner marked last. A verdict comes from the report only.
 */
export function sourcesOf(events: readonly CheckEvent[], report: SecurityCheckDto["report"]): { files: Source[]; now: string | null } {
  const by = new Map<string, Source & { raw: { from: number; lines: readonly string[] }[] }>();
  let now: string | null = null;
  const of = (file: string) => { const s = by.get(file) ?? { file, parts: [], raw: [], hits: [], read: false, hidden: false, span: null }; by.set(file, s); return s; };
  for (const { what: w } of events) {
    if (w.kind !== "flagged" && w.kind !== "reading") continue;
    const s = of(w.file);
    if (w.code) s.raw.push(w.code); else if (w.code === null) s.hidden = true;
    if (w.kind === "flagged") s.hits.push({ line: w.line, tool: w.tool }); else { s.read = true; s.span = w.from && w.to ? { from: w.from, to: w.to } : null; }
    now = w.file;
  }
  const said = (file: string, line: number | null): Hit["verdict"] => {
    const at = (x: { places: readonly { file: string; line: number | null }[] }) => x.places.some((p) => p.file === file && p.line === line);
    const real = report?.findings.find(at); if (real) return { real: true, title: real.title };
    const not = report?.dismissed.find(at); return not && { real: false, reason: not.reason };
  };
  // One the agent found by itself is known only at the end: it joins its file then, where the check kept that file's code.
  for (const f of report?.findings ?? []) if (f.source === "agent") for (const p of f.places) by.get(p.file)?.hits.push({ line: p.line, tool: "" });
  const files = [...by.values()].map(({ raw, ...s }) => ({
    ...s, parts: joined(raw), hidden: s.hidden && !raw.length,
    hits: s.hits.filter((h, i, all) => all.findIndex((x) => x.line === h.line && x.tool === h.tool) === i).map((h) => { const verdict = said(s.file, h.line); return verdict ? { ...h, verdict } : h; }),
  }));
  return { files, now };
}
/** The one file worth opening first once nobody is at work: with a real finding, else the first there is. */
export const firstOf = (files: readonly Source[]): string | null => (files.find((f) => f.hits.some((h) => h.verdict?.real)) ?? files[0])?.file ?? null;
/** The step's scanner is at work and has not told what it found yet: how many files it goes through, if the copy said so. */
export const filesCopied = (events: readonly CheckEvent[]): number | null => { const w = events.find((e) => e.what.kind === "copied")?.what; return w?.kind === "copied" ? w.files : null; };

const GITHUB = /^(?:https?:\/\/)?(?:www\.)?github\.com\/[\w.-]+\/[\w.-]+\/?$/i, FOLDER = /^(?:[a-z]:[\\/]|\/|\\\\)/i;
/** What was typed in "Project, GitHub address or folder": a project by its name, or an address; the server reads the address again. */
export function targetOf(text: string, projects: readonly { id: string; name: string }[]): { projectId: string } | { location: string } | null {
  const v = text.trim(), p = projects.find((x) => x.name.toLowerCase() === v.toLowerCase());
  return p ? { projectId: p.id } : GITHUB.test(v) || FOLDER.test(v) ? { location: v } : null;
}
