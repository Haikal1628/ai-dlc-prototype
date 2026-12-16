/**
 * The AI-DLC run event log (`events.jsonl`, one JSON object per line, append-only, TR-11) and the per-run artifact files
 * (PRD §5.3). Written by the agent engine, read by the web (log, live coding view §12.11, network view §12.10).
 * A reader refuses a line of another schema version instead of half-reading it. Pure: no I/O.
 */
import { ACTORS, type Actor, type RunState } from "./run";

export const EVENT_SCHEMA_VERSION = 1;
/** `queue`: the run waited for a free run slot (a cap on concurrent runs across projects). */
export type EventKind = "step" | "decision" | "edit" | "command" | "gate" | "apply" | "queue";
export const EVENT_KINDS: readonly EventKind[] = ["step", "decision", "edit", "command", "gate", "apply", "queue"];

export interface RunEvent {
  v: typeof EVENT_SCHEMA_VERSION;
  run: number;
  /** 1, 2, 3 … in the order written. */
  seq: number;
  /** Epoch ms. */
  at: number;
  actor: Actor;
  /** A person's name, on events of a person (Owner, Approver, Admin). */
  person?: string;
  kind: EventKind;
  title: string;
  text: string;
  policyVersion: string;
  cost?: number;
  ms?: number;
  model?: string;
  effort?: string;
  /** A Builder's edit: the file it changed. */
  file?: string;
  /** A command run by the Builder or CI, and its exit code. */
  command?: string;
  exit?: number;
}

/** The run's log as events: people's entries are decisions, the rest are steps. */
export function toEvents(r: RunState): RunEvent[] {
  return r.log.map((e, i) => {
    const out: RunEvent = {
      v: EVENT_SCHEMA_VERSION, run: r.id, seq: i + 1, at: e.at, actor: e.actor, kind: e.person ? "decision" : "step", title: e.title, text: e.text,
      policyVersion: r.policyVersion,
    };
    if (e.person) out.person = e.person;
    if (e.cost != null) out.cost = e.cost;
    if (e.ms != null) out.ms = e.ms;
    return out;
  });
}

const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
/** One line read back, or null when it is not a valid event of this schema version. */
export function parseEvent(x: unknown): RunEvent | null {
  if (!x || typeof x !== "object") return null;
  const e = x as Record<string, unknown>;
  if (e.v !== EVENT_SCHEMA_VERSION || !isNum(e.run) || !isNum(e.seq) || !isNum(e.at)) return null;
  if (!(ACTORS as readonly unknown[]).includes(e.actor) || !(EVENT_KINDS as readonly unknown[]).includes(e.kind)) return null;
  if (typeof e.title !== "string" || typeof e.text !== "string" || typeof e.policyVersion !== "string") return null;
  const out: RunEvent = {
    v: EVENT_SCHEMA_VERSION, run: e.run, seq: e.seq, at: e.at, actor: e.actor as Actor, kind: e.kind as EventKind, title: e.title, text: e.text,
    policyVersion: e.policyVersion,
  };
  for (const k of ["person", "model", "effort", "file", "command"] as const) if (typeof e[k] === "string") out[k] = e[k];
  for (const k of ["cost", "ms", "exit"] as const) if (isNum(e[k])) out[k] = e[k];
  return out;
}

/** The files of one run in the target project, under runDir(id) (PRD §5.3). Acceptance tests are a folder. */
export const ARTIFACTS = {
  request: "request.md",
  goalBaseline: "goal-baseline.md",
  spec: "spec.md",
  plan: "plan.md",
  tasks: "tasks.md",
  acceptanceTests: "acceptance/",
  qaVerdict: "qa-verdict.json",
  evidence: "evidence.md",
  events: "events.jsonl",
} as const;
export const runDir = (id: number) => `.aidlc/runs/${id}/`;
