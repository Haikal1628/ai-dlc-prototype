import { makeEvent, parseEvent, type RunEvent } from "./events";
import { newRun, type LogEv, type RunState, type Stage } from "./run";
import type { RunRecord } from "./store";

/**
 * The events that put a run in a stage it stays in until a person or the end: the last one of them in a log is the stage
 * the log shows. Steps between stages (triage, building, CI, QA) are not named here: a log that ends there shows none.
 */
const MARKERS: readonly [RegExp, Stage][] = [
  [/^(Merged|No deploy set up|Release cancelled)$/, "merged"],
  [/^(Waiting for G3|G3 held)$/, "g3"],
  [/^Live$/, "live"],
  [/^Rolled back$/, "rolledBack"],
  [/^(G1 rejected|G2 rejected|Parked run closed)$/, "rejected"],
  [/^Kill switch$/, "killed"],
  [/^(Run parked|Request reopened)$/, "parked"],
  [/^Verified PR: waiting for G2$/, "verified"],
  [/^Waiting for G1$/, "g1"],
  [/^Blocking question for the Owner$/, "needsInput"],
];
const markerOf = (title: string) => MARKERS.find(([re]) => re.test(title))?.[1] ?? null;

/** The stage a log shows, or null with why: no marker, or a person decided after the last one (the run moved on). */
function stageOf(events: RunEvent[]): { stage: Stage | null; reason: string | null } {
  let at = -1;
  for (let i = events.length - 1; i >= 0 && at < 0; i--) if (markerOf(events[i]!.title)) at = i;
  if (at < 0) return { stage: null, reason: "The log holds no event that names a waiting or final stage." };
  const moved = events.slice(at + 1).find((e) => e.kind === "decision");
  if (moved) return { stage: null, reason: `The log ends after "${moved.title}", while the run was moving on from "${events[at]!.title}".` };
  return { stage: markerOf(events[at]!.title), reason: null };
}

const logEv = (e: RunEvent): LogEv => ({
  actor: e.actor, title: e.title, text: e.text, at: e.at,
  ...(e.person ? { person: e.person } : {}), ...(e.cost != null ? { cost: e.cost } : {}), ...(e.ms != null ? { ms: e.ms } : {}),
  ...(e.version ? { version: e.version } : {}), ...(e.directed ? { directed: true } : {}), ...(e.viaEscalation ? { viaEscalation: true } : {}),
  ...(e.card ? { card: e.card } : {}), ...(e.review ? { review: e.review } : {}), ...(e.setAside ? { setAside: e.setAside } : {}),
  ...(e.health ? { health: e.health } : {}), ...(e.readiness ? { readiness: e.readiness } : {}), ...(e.releaseBlock ? { releaseBlock: e.releaseBlock } : {}),
  ...(e.fields?.length ? { fields: [...e.fields] } : {}), ...(e.model ? { model: e.model } : {}), ...(e.roster ? { roster: [...e.roster] } : {}),
});

/**
 * A recorded run from an engine `events.jsonl` (design ruling on WB 4c): every line through parseEvent (schema v1 or v2,
 * stored as v2), one run, seq from 1 without a gap; the first bad line refuses the whole log, by its line number. The
 * record is derived from the events (the log is the source of truth): renumbered to the project's run `id`, its log the
 * events, its stage the one the log shows, else unknown with why (`recorded`).
 */
export function importLog(lines: readonly unknown[], o: { id: number; title: string; sha256: string }): { record: RunRecord<never, never>; events: RunEvent[] } | { problem: string } {
  if (!lines.length) return { problem: "The log holds no events." };
  const parsed: RunEvent[] = [];
  for (const [i, line] of lines.entries()) {
    const e = parseEvent(line);
    if (!e) return { problem: `Line ${i + 1} is not a run event of schema v1 or v2.` };
    if (parsed.length && e.run !== parsed[0]!.run) return { problem: `Line ${i + 1} belongs to run ${e.run}, not run ${parsed[0]!.run}: import one run's log at a time.` };
    if (e.seq !== i + 1) return { problem: `Line ${i + 1} has seq ${e.seq}; the log must count up from 1 without a gap (expected ${i + 1}).` };
    parsed.push(e);
  }
  const events = parsed.map((e) => makeEvent({ ...e, run: o.id }));
  const first = events[0]!, last = events.at(-1)!;
  const { stage, reason } = stageOf(events);
  const requester = events.find((e) => e.person)?.person ?? "unknown";
  const base = newRun({ id: o.id, title: o.title, text: "Imported from a recorded run log.", requester, at: first.at });
  // A log that shows no stage keeps the run's first one; the row and `recorded` say it is unknown, and why.
  const run: RunState = { ...base, stage: stage ?? base.stage, at: last.at, policyVersion: first.policyVersion, applying: null, log: events.map(logEv) };
  const record: RunRecord<never, never> = {
    run, base: "", lockedAt: "", head: "", seq: events.length, logged: run.log.length, attempts: { Planner: 0, Builder: 0, QA: 0 }, open: null, findings: [],
    lastCi: null, lastQa: null, effort: {}, exported: null, recorded: { fromRun: parsed[0]!.run, sha256: o.sha256, stage, reason },
  };
  return { record, events };
}
