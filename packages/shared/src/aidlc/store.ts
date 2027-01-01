/**
 * Where a run's state, decisions and events live (design ruling E5.2b, option A): the store is the only source of truth for
 * them; git holds code and artifacts only. The engine works through this seam: the CLI and its tests use a file store, the
 * API worker a Postgres store, and both pass the same contract (`store-contract.ts`). Pure: no I/O here; MemoryRunStore
 * is the reference store the contract is checked on.
 */
import { checkedAgentSettings, type AgentSettings } from "./model";
import type { ProductFrom } from "./product";
import type { SecurityFixes } from "./security-check";
import { eventsSince, makeEvent, type RunEvent } from "./events";
import type { BuildWith } from "./build-with";
import { isAgentActor, newRun, type Agent, type ConditionalAgent, type Policy, type RunState, type Stage } from "./run";

/** `Ci` and `Qa`: the engine's last CI run and QA answer, kept opaque here. */
export interface RunRecord<Ci = unknown, Qa = unknown> {
  run: RunState;
  /** main when the run started. */
  base: string;
  /** The commit at G1 (full path) or at the start (light path): locked acceptance tests must not change after it. */
  lockedAt: string;
  /** The run branch commit this record describes. A branch ahead of it holds a step that was applied but never recorded. */
  head: string;
  /** The last event's sequence number. */
  seq: number;
  /** How many entries of run.log are already events. */
  logged: number;
  /** Calls per agent so far; a role never called has no entry. */
  attempts: Partial<Record<Agent, number>>;
  /** How many of them came to nothing: cut off by a person, or lost with their process. The next call is no retry of those. */
  lost?: Partial<Record<Agent, number>>;
  /** An agent step saved as started and not saved as finished: on load it was interrupted. */
  open: { agent: Agent; attempt: number } | null;
  findings: string[];
  lastCi: Ci | null;
  lastQa: Qa | null;
  /** The effort of each agent's latest call, written on its log events (TR-12). */
  effort: Partial<Record<Agent, string>>;
  /** The QA Automation Engineer's tests are applied and not locked yet: the next step locks them first. */
  relock?: boolean;
  /** The agent that finished last and the files it handed over (for the next agent's handoff event, PRD §4.5.3). */
  handed?: { agent: Agent; files: string[] } | null;
  /** What the Software Engineer wrote in its last step where the project's .gitignore keeps git from seeing it: thrown away, and named when the checks fail. */
  leftOut?: string[];
  /** The event log exported with the evidence bundle at G2: up to which event, and its sha256. */
  exported: { seq: number; sha256: string } | null;
  /** A run imported from an engine log (read-only): where it came from and the stage its events show, or why none. */
  recorded?: Recorded;
}
/** `stage` null = the log does not show one; `reason` says why. */
export interface Recorded { fromRun: number; sha256: string; stage: Stage | null; reason: string | null }

/** A save made from a read that is no longer current: another writer saved first. Nothing was written. */
export class StaleWrite extends Error {
  constructor(id: number, expected: number, found: number) {
    super(`Run ${id} changed since it was read (event ${found}, read at ${expected}). Read it again.`);
    this.name = "StaleWrite";
  }
}

export interface RunStore<Ci = unknown, Qa = unknown> {
  /** The project's runs, oldest first. */
  ids(): Promise<number[]>;
  load(id: number): Promise<RunRecord<Ci, Qa> | null>;
  /** A new run with its first events; refused when the run exists. */
  create(rec: RunRecord<Ci, Qa>, events: RunEvent[]): Promise<void>;
  /**
   * The new state and the events after it, written together. `expectedSeq` is the seq the caller read: a store that moved
   * on since refuses with StaleWrite. Events must continue the sequence and end at `rec.seq`.
   */
  save(rec: RunRecord<Ci, Qa>, events: RunEvent[], expectedSeq: number): Promise<void>;
  /** Events after a sequence number or a time, in order, and how many stored lines were refused. */
  events(id: number, after?: { at?: number; seq?: number }): Promise<{ events: RunEvent[]; refused: number }>;
}

/**
 * The record's log entries past `logged` as its next events, in order, numbered after `seq`: a person's entry is a decision,
 * an agent's carries the role's model and effort (TR-12). The engine and the API write a run's events through this one
 * function, so both logs read the same. Returns the events and the counters to save with them.
 */
export function logEvents(rec: RunRecord<unknown, unknown>, policyVersion = rec.run.policyVersion): { events: RunEvent[]; seq: number; logged: number } {
  const events: RunEvent[] = [];
  let seq = rec.seq;
  for (const e of rec.run.log.slice(rec.logged)) {
    events.push(makeEvent({
      run: rec.run.id, seq: ++seq, at: e.at, actor: e.actor, kind: e.person ? "decision" : "step", title: e.title, text: e.text, policyVersion,
      ...(e.person ? { person: e.person } : {}), ...(e.cost != null ? { cost: e.cost } : {}), ...(e.ms != null ? { ms: e.ms } : {}),
      ...(e.version ? { version: e.version } : {}), ...(e.directed ? { directed: true } : {}), ...(e.viaEscalation ? { viaEscalation: true } : {}),
      ...(e.card ? { card: e.card } : {}), ...(e.review ? { review: e.review } : {}), ...(e.setAside ? { setAside: e.setAside } : {}), ...(e.area ? { area: e.area } : {}),
      ...(e.roster ? { roster: e.roster } : {}), ...(e.security ? { security: e.security } : {}),
      ...(e.findings ? { findings: e.findings } : {}), ...(e.evidence ? { evidence: e.evidence } : {}), ...(e.criteria ? { criteria: e.criteria } : {}), ...(e.notChecked ? { notChecked: e.notChecked } : {}), ...(e.whatToTry ? { whatToTry: e.whatToTry } : {}),
      ...(e.health ? { health: e.health } : {}), ...(e.readiness ? { readiness: e.readiness } : {}), ...(e.releaseBlock ? { releaseBlock: e.releaseBlock } : {}), ...(e.clash ? { clash: e.clash } : {}), ...(e.preview ? { preview: e.preview } : {}), ...(e.fields?.length ? { fields: e.fields } : {}),
      // The model the event was spent on (stamped when it was logged, pesanan C4 b), else the run's model for the agent.
      ...(isAgentActor(e.actor) && (e.model ?? rec.run.models[e.actor]) ? { model: e.model ?? rec.run.models[e.actor], ...(rec.effort?.[e.actor] ? { effort: rec.effort[e.actor] } : {}) } : {}),
    }));
  }
  return { events, seq, logged: rec.run.log.length };
}

/** The record with `run` as its new state, and the events its new log entries become (`logEvents`), counters updated. */
export function recordWith<Ci, Qa>(rec: RunRecord<Ci, Qa>, run: RunState): { record: RunRecord<Ci, Qa>; events: RunEvent[] } {
  const out = logEvents({ ...rec, run });
  return { record: { ...rec, run, seq: out.seq, logged: out.logged }, events: out.events };
}
/** What a record holds once its open step is over without a result: no step open, and that call counted as lost. */
export function withoutOpen({ open, lost }: Pick<RunRecord, "open" | "lost">): Pick<RunRecord, "open" | "lost"> {
  return { open: null, lost: open ? { ...lost, [open.agent]: (lost?.[open.agent] ?? 0) + 1 } : lost };
}
/**
 * A new request as a record nothing has touched in git yet: its run branch is the first effect to apply (Option A), so the
 * engine adopts it through the store like one it opened itself. What the API writes for "submit a request".
 */
export function requestRecord(i: { id: number; title: string; text: string; requester: string; at: number; policy?: Policy; area?: string; roles?: readonly ConditionalAgent[]; designFirst?: boolean; product?: ProductFrom; fixes?: SecurityFixes; agentSettings?: AgentSettings; buildWith?: BuildWith }): { record: RunRecord<never, never>; events: RunEvent[] } {
  const run: RunState = { ...newRun(i.agentSettings ? { ...i, agentSettings: checkedAgentSettings(i.agentSettings) } : i), applying: { kind: "start" } };
  const blank: RunRecord<never, never> = {
    run, base: "", lockedAt: "", head: "", seq: 0, logged: 0, attempts: { Planner: 0, Builder: 0, QA: 0 }, open: null, findings: [], lastCi: null, lastQa: null,
    effort: {}, exported: null,
  };
  return recordWith(blank, run);
}

/** Checks a write's events: consecutive from `from`, of this run, ending at `rec.seq`. */
export function checkSequence(rec: RunRecord<unknown, unknown>, events: RunEvent[], from: number) {
  const ok = events.every((e, i) => e.seq === from + i && e.run === rec.run.id) && rec.seq === from + events.length - 1;
  if (!ok) throw new Error(`Run ${rec.run.id}: events must continue the sequence from ${from} and end at the record's event ${rec.seq}.`);
}

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** The reference store: in memory, one writer at a time. Values are copied in and out, as a real store would. */
export class MemoryRunStore<Ci = unknown, Qa = unknown> implements RunStore<Ci, Qa> {
  private readonly runs = new Map<number, { rec: RunRecord<Ci, Qa>; events: RunEvent[] }>();
  async ids() { return [...this.runs.keys()].sort((a, b) => a - b); }
  async load(id: number) { const x = this.runs.get(id); return x ? copy(x.rec) : null; }
  async create(rec: RunRecord<Ci, Qa>, events: RunEvent[]) {
    if (this.runs.has(rec.run.id)) throw new Error(`Run ${rec.run.id} already exists.`);
    checkSequence(rec, events, 1);
    this.runs.set(rec.run.id, { rec: copy(rec), events: copy(events) });
  }
  async save(rec: RunRecord<Ci, Qa>, events: RunEvent[], expectedSeq: number) {
    const x = this.runs.get(rec.run.id);
    if (!x) throw new Error(`Run ${rec.run.id} does not exist.`);
    if (x.rec.seq !== expectedSeq) throw new StaleWrite(rec.run.id, expectedSeq, x.rec.seq);
    checkSequence(rec, events, expectedSeq + 1);
    this.runs.set(rec.run.id, { rec: copy(rec), events: [...x.events, ...copy(events)] });
  }
  async events(id: number, after: { at?: number; seq?: number } = {}) {
    const x = this.runs.get(id);
    if (!x) throw new Error(`Run ${id} does not exist.`);
    return { events: eventsSince(copy(x.events), after), refused: 0 };
  }
}
