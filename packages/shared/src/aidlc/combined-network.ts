import { DESKS, ranBefore, TOOK_OVER, type DeskId } from "./desks";
import type { RunEvent } from "./events";
import type { Agent } from "./run";

/**
 * The combined network (PRD §12.10.3 "Jaring gabungan", FR-UI-25): every run of a period on one drawing of the desks of
 * a run's own network (`desks.ts`), to show where work gets stuck. Pure, from each run's log only:
 * - a handoff line between neighbouring columns counts the runs whose work passed it: the desk before ran, the one after
 *   was reached; a column no desk of the run reached is passed over, as on a run's own network. An engine `handoff` event
 *   says the same thing as the titles it stands beside, so a line counts once per run whichever says so;
 * - a line back to the Software Engineer counts every time a check sent the work back: CI failed, the Security Engineer
 *   returned it, QA failed it (the "Builder and CI" arc of many retries);
 * - a line to the parking shelf counts every time a run parked, from the desk the log last reached before it (the
 *   Product Owner's desk when it reached no other one: the request and G1 are theirs).
 * A run whose log is not whole (`complete` false, no event, or no "Request sent") is not guessed at: it counts as unread.
 */
export const LINE_KINDS = ["handoff", "back", "parked"] as const;
export type LineKind = (typeof LINE_KINDS)[number];
/** The parking shelf a parked line ends at. */
export const PARKED = "parked";
export interface CombinedLine {
  /** `from>to`, also how the runs one line counts are asked for. */
  key: string; from: DeskId; to: DeskId | typeof PARKED; kind: LineKind;
  /** Handoffs: the runs that passed it. Back and parked: how many times, `runs` of them. */
  times: number; runs: number;
}
export interface CombinedNetwork {
  /** The desks any read run reached, in the drawing's order. */
  desks: DeskId[];
  lines: CombinedLine[];
  read: number; unread: number;
}
export interface NetworkLog { events: readonly RunEvent[]; complete: boolean }

const BACK: readonly [string, (e: RunEvent) => boolean][] = [
  ["ci", (e) => e.actor === "CI" && e.title.startsWith("CI failed")],
  ["security", (e) => !!e.security?.returned],
  ["qa", (e) => e.actor === "QA" && e.title === "QA verdict: FAIL"],
];
const AGENT_DESK: Partial<Record<string, string>> = Object.fromEntries(DESKS.map((d) => [d.role, d.id]));
const deskOfAgent = (a: Agent): string | undefined => AGENT_DESK[(TOOK_OVER as Partial<Record<Agent, Agent>>)[a] ?? a];

/** The desk an event shows the work at, or undefined (the Orchestrator's own steps, a person outside a gate). */
function deskOf(e: RunEvent): string | undefined {
  if (e.title === "Request sent" || e.title === "Waiting for G1") return "owner";
  if (e.title === "Verified PR: waiting for G2") return "approver";
  if (e.person) return /^G2( |:)/.test(e.title) ? "approver" : undefined;
  if (e.security) return "security";
  if (e.handoff) return deskOfAgent(e.handoff.to);
  return e.actor === "CI" ? "ci" : deskOfAgent(e.actor as Agent);
}

/** One run's lines with how many times each was used, or null when its log cannot be read whole. */
export function linesOfRun(log: NetworkLog): Map<string, number> | null {
  const events = [...log.events].sort((a, b) => a.seq - b.seq);
  if (!log.complete || !events.some((e) => e.title === "Request sent")) return null;
  const reached = new Set<string>(["owner"]), ran = new Set<string>([...ranBefore(events), "owner"]);
  for (const e of events) {
    const d = deskOf(e);
    if (d) reached.add(d);
    const from = e.handoff && deskOfAgent(e.handoff.from);
    if (from) { ran.add(from); reached.add(from); }
  }
  const lines = new Map<string, number>();
  const add = (key: string, n = 1) => lines.set(key, (lines.get(key) ?? 0) + n);
  const columns = [...new Set(DESKS.map((d) => d.column))].map((c) => DESKS.filter((d) => d.column === c && reached.has(d.id)).map((d) => d.id)).filter((c) => c.length > 0);
  columns.slice(0, -1).forEach((col, i) => {
    for (const a of col) if (ran.has(a)) for (const b of columns[i + 1]!) add(`${a}>${b}`);
  });
  for (const [check, is] of BACK) { const n = events.filter(is).length; if (n) add(`${check}>builder`, n); }
  let at = "owner";
  for (const e of events) {
    if (e.title === "Run parked") add(`${at}>${PARKED}`);
    else at = deskOf(e) ?? at;
  }
  return lines;
}

/** A check's line runs back to the Software Engineer; no handoff does, since every check sits after it. */
const kindOf = (from: DeskId, to: DeskId | typeof PARKED): LineKind => (to === PARKED ? "parked" : to === "builder" && BACK.some(([c]) => c === from) ? "back" : "handoff");

export function combinedNetwork(logs: readonly NetworkLog[]): CombinedNetwork {
  const totals = new Map<string, { times: number; runs: number }>();
  let read = 0;
  for (const log of logs) {
    const lines = linesOfRun(log);
    if (!lines) continue;
    read++;
    for (const [key, n] of lines) {
      const t = totals.get(key) ?? { times: 0, runs: 0 };
      totals.set(key, { times: t.times + n, runs: t.runs + 1 });
    }
  }
  const lines = [...totals].map(([key, t]) => { const [from, to] = key.split(">") as [DeskId, DeskId | typeof PARKED]; return { key, from, to, kind: kindOf(from, to), ...t }; });
  const used = new Set(lines.flatMap((l) => [l.from, l.to]));
  return { desks: DESKS.filter((d) => used.has(d.id)).map((d) => d.id), lines, read, unread: logs.length - read };
}
