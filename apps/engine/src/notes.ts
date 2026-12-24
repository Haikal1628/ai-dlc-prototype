import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { PromptRole } from "./prompts";

/**
 * What a person wrote with a decision, whole. The run's log keeps the first 160 characters of a reason (`why` in the shared
 * run contract), so a longer note would reach the agent cut off in the middle; the engine keeps the full text beside the
 * run, in its home, and gives it to the role that acts on it.
 */
export interface DecisionNote { gate: NoteGate; person: string; at: number; text: string }
export type NoteGate = "g1" | "g2" | "answer" | "parked" | "g3" | "rollback";
export const LOG_REASON_MAX = 160;

const READERS: Record<NoteGate, readonly PromptRole[]> = {
  g1: ["planner", "architect"], g2: ["builder"], answer: ["planner", "designer", "builder"], parked: ["planner", "builder"], g3: [], rollback: [],
};
const notesFile = (home: string, id: number) => path.join(home, "runs", String(id), "decision-notes.json");

export function readNotes(home: string, id: number): DecisionNote[] {
  const f = notesFile(home, id);
  return existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as DecisionNote[]) : [];
}
/** Kept when the log would cut it, or when nothing else carries it (an answer is one of the options, its note is not). */
export function keepNote(home: string, id: number, n: DecisionNote): void {
  const text = n.text.trim();
  if (!text || (n.gate !== "answer" && text.length <= LOG_REASON_MAX)) return;
  mkdirSync(path.dirname(notesFile(home, id)), { recursive: true });
  writeFileSync(notesFile(home, id), `${JSON.stringify([...readNotes(home, id), { ...n, text }], null, 2)}\n`);
}
export const notesFor = (role: PromptRole, notes: DecisionNote[]): DecisionNote[] => notes.filter((n) => READERS[n.gate].includes(role));
