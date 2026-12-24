import type { TermBlock } from "./live-activity";
import type { PatchLine } from "./work-model";

/**
 * The files an agent is typing right now, for See the work's editor and document (Alvien, 23 Dec 2026: the live coding
 * belongs in the change, not in the Terminal). Read from the same live blocks: "Writing <file>" with the lines finished
 * since the last block, "Editing <file> (…)" with the lines taken out and put in. Nothing here is guessed: a line no
 * block carried does not show, and an edit has no line numbers because the agent does not name them.
 */
export interface LiveLine { line: PatchLine; /** Its place in the block it came with: lines of one block appear in order. */ step: number }
export interface LiveFile {
  file: string; lines: LiveLine[]; kind: "write" | "edit"; /** The whole file or edit is there. */ done: boolean; seq: number;
}

const WRITE = /^Writing (.+?)(?: \((?:from line (\d+)|(\d+) lines?)\))?$/;
const EDIT = /^Editing (.+?)(?: \((\d+ lines? replaced by .*)\))?$/;

/** The file a block types, or null for any other block. */
export function typedFile(head: string): string | null {
  return (WRITE.exec(head) ?? EDIT.exec(head))?.[1] ?? null;
}

/** In the order last touched, so the last one is where the agent is. */
export function liveFiles(blocks: readonly TermBlock[]): LiveFile[] {
  const files = new Map<string, LiveFile>();
  const put = (f: LiveFile) => { files.delete(f.file); files.set(f.file, f); };
  for (const b of blocks) {
    const w = WRITE.exec(b.head);
    if (w) {
      const [, file, from, total] = w as unknown as [string, string, string?, string?];
      const was = files.get(file);
      // A new write starts bare. The closing line has the count and no lines, and the CLI may send it before the last
      // lines ("(10 lines)", then "(from line 9)": run #5), so a continuation always goes on.
      const goesOn = was?.kind === "write" && (from !== undefined || (total !== undefined && b.lines.length === 0));
      let n = from === undefined ? 1 : Number(from);
      const added = b.lines.map((l, step): LiveLine => (l.startsWith("+") ? { line: { kind: "add", text: l.replace(/^\+ ?/, ""), new: n++ }, step } : { line: { kind: "note", text: l.trim() }, step }));
      put({ file, kind: "write", lines: goesOn ? [...was.lines, ...added] : added, done: total !== undefined || (goesOn && was.done), seq: b.seq });
      continue;
    }
    const e = EDIT.exec(b.head);
    if (!e) continue;
    const file = e[1]!, was = files.get(file);
    const before = was?.kind === "edit" ? was.lines : [];
    // 0: no line number to show.
    const added = b.lines.map((l, step): LiveLine => ({ step, line: l.startsWith("+") ? { kind: "add", text: l.replace(/^\+ ?/, ""), new: 0 } : l.startsWith("-") ? { kind: "del", text: l.replace(/^- ?/, ""), old: 0 } : { kind: "note", text: l.trim() } }));
    // The bare "Editing <file>" only says it began: a file being typed keeps its lines until the edit itself is there.
    if (!added.length) { put(was ? { ...was, done: false, seq: b.seq } : { file, kind: "edit", lines: [], done: false, seq: b.seq }); continue; }
    put({ file, kind: "edit", lines: [...before, ...added], done: true, seq: b.seq });
  }
  return [...files.values()];
}

/** A written document's text so far; null for an edit, whose text around it is not in the blocks. */
export const liveText = (f: LiveFile): string | null =>
  f.kind === "write" && f.lines.length ? f.lines.flatMap(({ line }) => (line.kind === "add" ? [line.text] : [])).join("\n") : null;

/**
 * The Terminal beside an editor: the typed lines are in the editor, so here a file being typed is one row that says so.
 * `shown`: whether the editor (or the document) shows that file; the others keep their lines.
 */
export function quietBlocks(blocks: readonly TermBlock[], shown: (file: string) => boolean): TermBlock[] {
  const out: TermBlock[] = [];
  let last: string | null = null;
  for (const b of blocks) {
    const file = typedFile(b.head);
    if (!file || !shown(file)) { out.push(b); last = null; continue; }
    const verb = b.head.startsWith("Writing") ? "Writing" : "Editing", key = `${verb} ${file}`;
    // Only a head with its count says more than the row already does.
    const counted = b.head !== key && !/ \(from line \d+\)$/.test(b.head);
    const head = counted ? b.head : last === key ? out.at(-1)!.head : key;
    // The first row's seq stays, so the row keeps its place while the file grows.
    if (last === key) out[out.length - 1] = { ...out.at(-1)!, head };
    else out.push({ ...b, head, lines: [] });
    last = key;
  }
  return out;
}
