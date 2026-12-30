import type { Part } from "@starterkit/shared/aidlc/parts";

/**
 * The Parts tab's pure steps (PRD 0.85): every change saves the whole list (`PUT .../parts`), ids kept, so Rename, Remove
 * and Add a part are list edits; and which step of the split the PO is on.
 */
const bare = (p: Part): Part => ({ id: p.id, name: p.name, sentence: p.sentence, paths: [...p.paths] });
export const renamed = (parts: readonly Part[], id: string, name: string): Part[] => parts.map((p) => (p.id === id ? { ...bare(p), name: name.trim() } : bare(p)));
export const removed = (parts: readonly Part[], id: string): Part[] => parts.filter((p) => p.id !== id).map(bare);
export const added = (parts: readonly Part[], part: Part): Part[] => [...parts.map(bare), bare(part)];

/** Step 1 "What is <project> for?", step 2 "Our suggestion", or "Not quite": "What should this project have?". */
export function splitStep(s: { suggestion: readonly Part[] | null; notQuite: boolean }): "describe" | "suggestion" | "again" {
  if (!s.suggestion) return "describe";
  return s.notQuite ? "again" : "suggestion";
}
