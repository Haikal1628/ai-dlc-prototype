import { isTaskBookkeeping, type Task } from "@starterkit/shared/aidlc/tasks";
import { qaOnlyRead, roundOutcome, type CheckOutcome } from "./check-outcome";
import { EVENT_TITLES } from "@starterkit/shared/aidlc/event-titles";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import type { QaCriterion } from "@starterkit/shared/aidlc/evidence";
import { isQaVerdictText, VERDICTS, type Actor, type Verdict } from "@starterkit/shared/aidlc/run";

/**
 * See the work (PRD 12.11, 0.59), the Software Engineer and QA Automation views: everything here is read from the run's
 * real events. The patch is the engine's redacted, capped diff on an edit event (schema v4). Nothing is made up.
 */
export type PatchLine =
  | { kind: "hunk"; text: string; at: number }
  | { kind: "add"; text: string; new: number }
  | { kind: "del"; text: string; old: number }
  | { kind: "ctx"; text: string; old: number; new: number }
  | { kind: "note"; text: string };

const HEADER = /^(diff --git |index |--- |\+\+\+ |new file mode|deleted file mode|similarity index|rename (from|to) |old mode|new mode)/;
const HUNK = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

/** A unified diff as lines, the kind from each line's first character, the numbers from the hunk headers. Text only. */
export function patchLines(patch: string): PatchLine[] {
  const out: PatchLine[] = [];
  let old = 0, now = 0, inHunk = false;
  for (const line of patch.split(/\r?\n/)) {
    const h = HUNK.exec(line);
    if (h) { old = Number(h[1]); now = Number(h[2]); inHunk = true; out.push({ kind: "hunk", text: line, at: now }); continue; }
    if (!inHunk) { if (!HEADER.test(line) && line.trim()) out.push({ kind: "note", text: line }); continue; }
    const c = line[0];
    if (c === "+") out.push({ kind: "add", text: line.slice(1), new: now++ });
    else if (c === "-") out.push({ kind: "del", text: line.slice(1), old: old++ });
    else if (c === " ") out.push({ kind: "ctx", text: line.slice(1), old: old++, new: now++ });
    else if (line === "") continue;
    else if (HEADER.test(line)) inHunk = false;
    else out.push({ kind: "note", text: line });
  }
  return out;
}

export type WorkFile = { file: string; patch: string | undefined; change: "added" | "changed" | null; locked: boolean; at: number };

/**
 * The files one agent touched, in the order it first touched them, each with its latest change. A file the QA
 * Automation Engineer wrote is a locked acceptance test (the gate lets it write nowhere else).
 */
export function workFiles(events: readonly RunEvent[], actor: Actor): WorkFile[] {
  const files = new Map<string, WorkFile>();
  for (const e of events) {
    if (e.actor !== actor || e.kind !== "edit" || !e.file || isTaskBookkeeping(e)) continue;
    const change = e.patch == null ? null : /^new file mode/m.test(e.patch) ? "added" : "changed";
    files.set(e.file, { file: e.file, patch: e.patch, change, locked: actor === "TestAutomation", at: e.at });
  }
  return [...files.values()];
}

/** A check the system could not run, because a tool for it is not on this computer: it has no exit code, and it is not at work. */
export const didNotRun = (e: Pick<RunEvent, "title" | "exit">): boolean => e.exit === undefined && e.title.startsWith("Did not run ");
export type CommandState = "running" | "ok" | "fail" | "notRun";
export const commandState = (c: { exit: number | undefined; notRun?: true }): CommandState => c.notRun ? "notRun" : c.exit == null ? "running" : c.exit === 0 ? "ok" : "fail";

export type WorkCommand = { seq: number; command: string; exit: number | undefined; notRun?: true; ms: number | undefined; lines: string[]; at: number };
/** What the system ran on the change (CI), in order, each with its exit code, time and the last 20 lines of output. */
export function workCommands(events: readonly RunEvent[]): WorkCommand[] {
  return events.filter((e) => e.kind === "command" && e.command).map((e) => ({
    seq: e.seq, command: e.command!, exit: e.exit, ...(didNotRun(e) ? { notRun: true as const } : {}), ms: e.ms, at: e.at,
    lines: e.text.split(/\r?\n/).filter((l, i, all) => l !== "" || i < all.length - 1).slice(-20),
  }));
}

export type WorkTasks = { items: Task[]; done: number; current: number };
/** The latest logged task list (an Orchestrator event with `tasks`): how many are done and the first undone one (-1: all done). */
export function workTasks(events: readonly RunEvent[]): WorkTasks | null {
  const items = events.findLast((e) => e.tasks)?.tasks;
  return items ? { items, done: items.filter((x) => x.done).length, current: items.findIndex((x) => !x.done) } : null;
}

/** A step's title in plain words: a trailing "(effort …)" or "(model …)" note goes (Technical details shows those). */
export const plainHeadline = (title: string): string => title.replace(/\s*\((?:effort|model)\b[^)]*\)\s*$/i, "");

export type WorkSummary =
  | { kind: "task"; n: number; total: number; title: string }
  | { kind: "done"; total: number }
  | { kind: "live" | "last"; headline: string };
/**
 * Summary only (PRD 12.11, "Ringkasan"): the one status sentence. The current task when a list is logged, every task done
 * when none is left, else the agent's latest step, as under way (live) or last; null before the agent did anything.
 */
export function workSummary(events: readonly RunEvent[], actor: Actor, live: boolean): WorkSummary | null {
  // The task list is the code roles' plan of work; a document role's or a reviewer's sentence is its own latest step.
  const tasks = actor === "Builder" || actor === "TestAutomation" ? workTasks(events) : null;
  if (tasks) return tasks.current < 0 ? { kind: "done", total: tasks.items.length } : { kind: "task", n: tasks.current + 1, total: tasks.items.length, title: tasks.items[tasks.current]!.title };
  const headline = workStatus(events, actor)?.headline;
  return headline ? { kind: live ? "live" : "last", headline } : null;
}

export type WorkStatus = { startedAt: number; ms: number; cost: number; headline: string | null; lastAt: number };
/**
 * The status bar: when the agent started, the time of its own events, its latest step, its last event, and the cost so
 * far of the whole run (every role's events: the same number as the G2 card).
 */
export function workStatus(events: readonly RunEvent[], actor: Actor): WorkStatus | null {
  const own = events.filter((e) => e.actor === actor);
  if (!own.length) return null;
  const steps = own.filter((e) => e.kind === "step" && e.title !== "Step started");
  return {
    startedAt: own[0]!.at,
    ms: own.reduce((n, e) => n + (e.ms ?? 0), 0),
    cost: events.reduce((n, e) => n + (e.cost ?? 0), 0),
    headline: steps.at(-1)?.title ?? null,
    lastAt: own.at(-1)!.at,
  };
}

/** What a CI command checks, read from the command the project names (the engine runs them in order, then its own: the browser check, the security scan and the deploy check). */
export type CheckKind = "lint" | "build" | "test" | "browser" | "security" | "deploy" | "structure" | "other";
export function checkKind(command: string): CheckKind {
  if (command.startsWith("browser check")) return "browser";
  if (command.startsWith("security scan")) return "security";
  if (command.startsWith("deploy check")) return "deploy";
  if (command === "structure check") return "structure";
  if (/\blint\b/.test(command)) return "lint";
  if (/\bbuild\b/.test(command)) return "build";
  if (/\b(test|tests|vitest|jest)\b/.test(command)) return "test";
  return "other";
}
export type CiCheck = { seq: number; kind: CheckKind; command: string; exit: number | undefined; notRun?: true; ms: number | undefined; lines: string[] };
export type CiRound = { n: number; result: CheckOutcome | "running"; checks: CiCheck[]; ms: number };
/**
 * The CI full terminal (PRD 12.11): CI's commands grouped by round. A round ends at CI's result step ("CI green", with
 * or without the app tried, or "CI failed (n/max)"), or where the system stopped the run because a check could not run; commands after the last end are
 * the round still running.
 */
export function ciRounds(events: readonly RunEvent[]): CiRound[] {
  const rounds: CiRound[] = [];
  let open: CiCheck[] = [];
  const close = (result: CiRound["result"]) => {
    rounds.push({ n: rounds.length + 1, result, checks: open, ms: open.reduce((s, c) => s + (c.ms ?? 0), 0) });
    open = [];
  };
  for (const e of events) {
    if (e.title === EVENT_TITLES.stepFailed && open.length > 0) close("failed");
    if (e.actor !== "CI") continue;
    if (e.kind === "command" && e.command) {
      open.push({ seq: e.seq, kind: checkKind(e.command), command: e.command, exit: e.exit, ...(didNotRun(e) ? { notRun: true as const } : {}), ms: e.ms,
        lines: e.text.split(/\r?\n/).filter((l, i, all) => l !== "" || i < all.length - 1).slice(-40) });
    } else if (e.kind === "step") {
      const result = roundOutcome(e.title);
      if (result) close(result);
    }
  }
  if (open.length > 0) close("running");
  return rounds;
}

/** `onlyRead`: nobody had built or tried the app, so QA judged its code and nothing else. */
export type QaReview = { verdict: Verdict; onlyRead?: true; note: string; criteria: QaCriterion[] | null; notChecked: string[] | null };
/**
 * See the work for the QA Engineer (PRD 12.11, QA Evaluator): the latest "QA verdict: X" with its note (the cost
 * sentence dropped), and its goals: on the verdict event itself for every verdict, or, in a log written before that,
 * as the Verified PR's evidence carries them (PRD 12.13). Null before any verdict.
 */
export function qaReview(events: readonly RunEvent[]): QaReview | null {
  const at = events.findLastIndex((e) => e.actor === "QA" && e.title.startsWith("QA verdict: "));
  if (at < 0) return null;
  const v = events[at]!.title.slice("QA verdict: ".length) as Verdict;
  if (!VERDICTS.includes(v)) return null;
  // The verdict's own goals (every verdict, design ruling on gap 1); an older log has them on the Verified PR only.
  const own = events[at]!.criteria;
  const proof = own ? { criteria: own } : events.slice(at).findLast((e) => e.evidence?.qa)?.evidence?.qa;
  const said = events[at]!.text.replace(/\s*Cost \$[\d.,]+\.\s*$/, "").trim();
  // The engine's own sentence restates the verdict's meaning, which the view already shows: only QA's words count.
  return { verdict: v, ...(qaOnlyRead(events.slice(0, at + 1)) ? { onlyRead: true as const } : {}), note: isQaVerdictText(said) ? "" : said, criteria: proof ? proof.criteria : null, notChecked: events[at]!.notChecked ?? null };
}
