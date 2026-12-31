import type { RunState } from "@starterkit/shared/aidlc/run";
import type { Change } from "./detail-model";
import { patchLines, type PatchLine } from "./work-model";

/** The code before and after (K-3): a file's change from the run's log, laid out in two columns or one. Pure. */
export type Side = { no: number; text: string; kind: "ctx" | "del" | "add" };
/** `at`: a new piece of the file starts at this line. `note`: the engine's own word, that the rest was cut. */
export type Pair = { at: number } | { note: string } | { l: Side | null; r: Side | null };

/** What was removed stands beside what took its place, line by line; a line without a partner leaves the other side empty. */
export function pairs(lines: readonly PatchLine[]): Pair[] {
  const out: Pair[] = [];
  let del: Side[] = [], add: Side[] = [];
  const flush = () => {
    for (let i = 0; i < Math.max(del.length, add.length); i++) out.push({ l: del[i] ?? null, r: add[i] ?? null });
    del = []; add = [];
  };
  for (const l of lines) {
    if (l.kind === "del") { if (add.length) flush(); del.push({ no: l.old, text: l.text, kind: "del" }); }
    else if (l.kind === "add") add.push({ no: l.new, text: l.text, kind: "add" });
    else {
      flush();
      if (l.kind === "hunk") out.push({ at: l.at });
      else if (l.kind === "note") { if (!/^\\ No newline/.test(l.text)) out.push({ note: l.text }); }
      else out.push({ l: { no: l.old, text: l.text, kind: "ctx" }, r: { no: l.new, text: l.text, kind: "ctx" } });
    }
  }
  flush();
  return out;
}

export type Row = { at: number } | { note: string } | Side;
/** The same in one column: what one place lost, then what it got. */
export function oneColumn(rows: readonly Pair[]): Row[] {
  const out: Row[] = [];
  let add: Side[] = [];
  const flush = () => { out.push(...add); add = []; };
  for (const p of rows) {
    if (!("l" in p)) { flush(); out.push(p); continue; }
    if (p.l?.kind === "ctx") { flush(); out.push(p.r!); continue; }
    if (p.l) out.push(p.l);
    if (p.r) add.push(p.r);
  }
  flush();
  return out;
}

export const pairsOf = (patch: string): Pair[] => pairs(patchLines(patch));
/** A file with nothing before it: its whole text is new, so two columns would leave one empty. */
export const isNew = (patch: string): boolean => /^@@ -0,0 /m.test(patch);
/** Its lines, from the evidence, else counted in the change itself, unless that was cut. */
export function countOf(c: Change): { added: number; removed: number } | null {
  if (c.added !== null && c.removed !== null) return { added: c.added, removed: c.removed };
  if (!c.patch) return null;
  const l = patchLines(c.patch);
  return l.some((x) => x.kind === "note" && x.text.startsWith("cut at ")) ? null : { added: l.filter((x) => x.kind === "add").length, removed: l.filter((x) => x.kind === "del").length };
}
/** The security findings a request was made for that point at this file (K-4). */
export const fixesIn = (fixes: RunState["fixes"], file: string): string[] => (fixes?.findings ?? []).filter((f) => !f.gone && f.places.some((p) => p.file === file)).map((f) => f.title);
