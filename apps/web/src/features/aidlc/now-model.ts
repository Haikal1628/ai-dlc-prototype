import type { AidlcActivityDto } from "@starterkit/shared/contracts/aidlc";

/**
 * What the agent does this moment, read from its live activity (Alvien, 23 Dec 2026: "user bisa langsung lihat agentnya
 * lagi ngerjain apa"). Only what the agent reported: no block of this step yet is null, never a guess.
 */
export type Doing = "reading" | "writing" | "editing" | "searching" | "looking" | "thinking" | "saying" | "answering" | "using";
export interface Now {
  doing: Doing;
  /** The file it is about, as the working copy names it. */
  file: string | null;
  /** When it began: the first block in a row about the same thing. */
  since: number;
  /** The newest lines of it, oldest first: what was just typed, or what it said. */
  lines: string[];
}
export const NOW_LINES = 5;

const HEADS: [RegExp, Doing][] = [
  [/^Reading (\S+)/, "reading"], [/^Writing (\S+)/, "writing"], [/^Editing (\S+)/, "editing"],
  [/^Searching /, "searching"], [/^Listing files /, "looking"], [/^Thinking/, "thinking"], [/^Says:/, "saying"],
  [/^(?:Preparing|Handing in) the answer/, "answering"], [/^Using /, "using"],
];
/** A tool's answer ("  ⎿ Read 31 lines") belongs to the block above it, so it is not a thing of its own. */
function headOf(block: string): { doing: Doing; file: string | null } | null {
  for (const [re, doing] of HEADS) { const m = re.exec(block); if (m) return { doing, file: m[1] ?? null }; }
  return null;
}
/** Lines worth showing: what is typed or said, not how much was read or found. */
const SHOWS: ReadonlySet<Doing> = new Set(["writing", "editing", "saying", "thinking"]);

export function nowOf(blocks: readonly AidlcActivityDto[], actor: string, startedAt: number): Now | null {
  let now = null as Now | null;
  // Newest first, until something else than the newest thing shows.
  for (const b of [...blocks].reverse()) {
    const at = Date.parse(b.at);
    if (b.actor !== actor || at < startedAt) break;
    const head = headOf(b.block);
    if (!head) continue;
    if (now && (now.doing !== head.doing || now.file !== head.file)) break;
    const lines = SHOWS.has(head.doing) ? b.block.split("\n").slice(1).filter((l) => l.trim() && l.trim() !== "+") : [];
    now = { ...head, since: at, lines: [...lines, ...(now?.lines ?? [])].slice(-NOW_LINES) };
  }
  return now;
}

/** When the agent's step at work began: the log's last "Step started", else 0 (every block counts). */
export const stepStartedAt = (log: readonly { title: string; at: number }[]): number => log.findLast((e) => e.title === "Step started")?.at ?? 0;

/** The name a person reads: the file alone, the folders stay in its tooltip. */
export const fileName = (file: string): string => file.split("/").at(-1) || file;
