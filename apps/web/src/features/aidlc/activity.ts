import { isTaskBookkeeping } from "@starterkit/shared/aidlc/tasks";
import type { AidlcEventDto } from "@starterkit/shared/contracts/aidlc";
import type { Basis, EventKind, RunEvent, Source } from "@starterkit/shared/aidlc/events";
import { ACTORS, type Actor } from "@starterkit/shared/aidlc/run";
import type { T } from "./i18n";
import type { Words } from "./localize";
import { titleWords } from "./title-words";
import { storedText } from "./stored-text";

/**
 * The Activity tab's data (W2.1, FR-UI-21, FR-UI-33, PRD §12.11): the event log with its filter by actor and by source,
 * what came after the viewer's last visit, and what the live coding view shows (the files edited, the terminal, the replay
 * timeline). Pure; titles in the viewer's language, texts as recorded.
 */
export const SOURCES: readonly Source[] = ["human", "agent", "system"];
export interface ActivityFilter { actor: Actor | ""; source: Source | "" }
/** The filter lives in the URL (shareable state): `?actor=Builder&source=agent`; an unknown value is no filter. */
export function activityFilter(sp: URLSearchParams): ActivityFilter {
  const actor = sp.get("actor") ?? "", source = sp.get("source") ?? "";
  return { actor: (ACTORS as readonly string[]).includes(actor) ? (actor as Actor) : "", source: (SOURCES as readonly string[]).includes(source) ? (source as Source) : "" };
}

export interface ActivityItem {
  seq: number; at: number; actor: Actor; person?: string; source: Source; basis: Basis; kind: EventKind; title: Words; text: string; isNew: boolean;
  /** A task list event shows its count only ("3 of 5"); the list itself lives in See the work. */
  tasks?: { done: number; total: number };
}
export interface FileEntry { path: string; edits: number; lastSeq: number; lastAt: number }
export interface TerminalEntry { seq: number; at: number; actor: Actor; command: string; exit: number | null; output: string }
export interface TimelineMark { seq: number; at: number; kind: EventKind; source: Source }
export interface ActivityView {
  rows: ActivityItem[];
  actors: { actor: Actor; count: number }[];
  sources: { source: Source; count: number }[];
  newCount: number;
  lastSeq: number;
  files: FileEntry[];
  terminal: TerminalEntry[];
  timeline: TimelineMark[];
}

/** `seenSeq`: the last seq the viewer saw on this run (0: none); later events are new. */
export function activityView(t: T, events: readonly AidlcEventDto[], f: ActivityFilter, seenSeq: number): ActivityView {
  // The tasks.md tick is bookkeeping: no edit row, no file entry (the Task list updated row says it).
  const log = [...events].sort((a, b) => a.seq - b.seq).map((e) => e.event as unknown as RunEvent).filter((e) => !isTaskBookkeeping(e));
  const count = <K extends string>(keys: K[]) => keys.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map<K, number>());
  const byActor = count(log.map((e) => e.actor)), bySource = count(log.map((e) => e.source));
  const files = new Map<string, FileEntry>();
  for (const e of log) {
    if (e.kind !== "edit" || !e.file) continue;
    const was = files.get(e.file);
    files.set(e.file, { path: e.file, edits: (was?.edits ?? 0) + 1, lastSeq: e.seq, lastAt: e.at });
  }
  return {
    rows: log.filter((e) => (!f.actor || e.actor === f.actor) && (!f.source || e.source === f.source)).reverse().map((e) => ({
      seq: e.seq, at: e.at, actor: e.actor, ...(e.person ? { person: e.person } : {}), source: e.source, basis: e.basis, kind: e.kind,
      title: titleWords(t, e.title), text: e.tasks ? "" : storedText(t, e.text), isNew: e.seq > seenSeq,
      ...(e.tasks ? { tasks: { done: e.tasks.filter((x) => x.done).length, total: e.tasks.length } } : {}),
    })),
    actors: [...byActor].map(([actor, n]) => ({ actor, count: n })),
    sources: SOURCES.filter((s) => bySource.has(s)).map((s) => ({ source: s, count: bySource.get(s)! })),
    newCount: log.filter((e) => e.seq > seenSeq).length,
    lastSeq: log.at(-1)?.seq ?? 0,
    files: [...files.values()].sort((a, b) => a.path.localeCompare(b.path)),
    terminal: log.filter((e) => e.kind === "command" && e.command).map((e) => ({ seq: e.seq, at: e.at, actor: e.actor, command: e.command!, exit: e.exit ?? null, output: e.text })),
    timeline: log.map((e) => ({ seq: e.seq, at: e.at, kind: e.kind, source: e.source })),
  };
}

type Storage = { getItem(k: string): string | null; setItem(k: string, v: string): void };
/**
 * The viewer's last visit per run, as the highest seq seen, kept in this browser (it is one viewer's, on one device). A
 * store that is missing or refuses (private mode, full) reads as "never seen" and never breaks the page.
 */
export function createSeenStore(store: Storage | null) {
  const key = (run: string) => `aidlc.seen.${run}`;
  const get = (run: string): number => {
    try {
      const n = Number(store?.getItem(key(run)) ?? 0);
      return Number.isInteger(n) && n > 0 ? n : 0;
    } catch { return 0; }
  };
  return {
    get,
    mark(run: string, seq: number) {
      if (seq <= get(run)) return;
      try { store?.setItem(key(run), String(seq)); } catch { /* the mark is a convenience; a refused write changes nothing else */ }
    },
  };
}
