import type { RunEvent } from "@starterkit/shared/aidlc/events";
import type { Actor } from "@starterkit/shared/aidlc/run";

/**
 * See the work's document view (PRD 12.11, 0.61): the analyst roles' own documents as plain blocks. Markdown is read into
 * words only (headings, list items, paragraphs, code lines); nothing becomes markup, so a document's text is always
 * React text, never HTML (AGENTS §3).
 */
/** The roles whose work is documents, not code (PRD 12.11): their See the work is the document view. */
const DOC_ROLES: readonly Actor[] = ["Planner", "BusinessAnalyst", "Architect", "Designer"];
export const isDocRole = (actor: Actor): boolean => DOC_ROLES.includes(actor);

export type DocBlock = { kind: "h"; level: number; text: string } | { kind: "li" | "p" | "code"; text: string };

const FENCE = /^\s*(```|~~~)/;
const HEADING = /^\s*(#{1,6})\s+(.*?)\s*#*\s*$/;
const ITEM = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(.*)$/;
const ROW = /^\s*\|(.*)\|\s*$/;
const RULE = /^[\s|:-]+$/;

/** Inline marks go, their words stay: emphasis, code ticks, and a link or an image keeps its text. */
const words = (s: string) => s.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\*\*|__|`/g, "").replace(/\s+/g, " ").trim();

export function docBlocks(md: string): DocBlock[] {
  const out: DocBlock[] = [];
  let para: string[] = [];
  let code: string[] | null = null;
  const flush = () => { if (para.length) out.push({ kind: "p", text: words(para.join(" ")) }); para = []; };
  for (const line of md.replace(/\r\n?/g, "\n").split("\n")) {
    if (code) {
      if (FENCE.test(line)) { out.push({ kind: "code", text: code.join("\n") }); code = null; } else code.push(line);
      continue;
    }
    if (FENCE.test(line)) { flush(); code = []; continue; }
    if (!line.trim()) { flush(); continue; }
    const h = HEADING.exec(line);
    if (h) { flush(); out.push({ kind: "h", level: h[1]!.length, text: words(h[2]!) }); continue; }
    const row = ROW.exec(line);
    if (row) { flush(); if (!RULE.test(row[1]!)) out.push({ kind: "p", text: row[1]!.split("|").map(words).join(" · ") }); continue; }
    const li = ITEM.exec(line);
    if (li) { flush(); out.push({ kind: "li", text: words(li[1]!) }); continue; }
    para.push(line.replace(/^\s*>\s?/, ""));
  }
  if (code) out.push({ kind: "code", text: code.join("\n") });
  flush();
  return out;
}

export type DocSection = { key: string; heading: string | null; level: number; blocks: DocBlock[]; empty: boolean; active: boolean };

function split(md: string): Omit<DocSection, "active">[] {
  const out: Omit<DocSection, "active">[] = [];
  const seen = new Map<string, number>();
  for (const b of docBlocks(md)) {
    if (b.kind === "h") {
      const n = (seen.get(b.text) ?? 0) + 1;
      seen.set(b.text, n);
      out.push({ key: `${b.text}#${n}`, heading: b.text, level: b.level, blocks: [], empty: true });
      continue;
    }
    if (!out.length) out.push({ key: "#0", heading: null, level: 0, blocks: [], empty: true });
    const s = out.at(-1)!;
    s.blocks.push(b);
    s.empty = false;
  }
  // A heading whose deeper sections are written is their title, not a section still to write.
  for (let i = out.length - 2; i >= 0; i--) if (out[i]!.empty && out[i + 1]!.level > out[i]!.level && !out[i + 1]!.empty) out[i]!.empty = false;
  return out;
}

/**
 * One section per heading. A heading with nothing under it is not written yet. The active section, where the writing is,
 * is the last written one that differs from the version before (without one, the last written).
 */
export function docSections(md: string, prev: string | undefined): DocSection[] {
  const now = split(md);
  const before = prev === undefined ? null : new Map(split(prev).map((s) => [s.key, JSON.stringify(s.blocks)]));
  const changed = now.map((s) => !s.empty && (!before || before.get(s.key) !== JSON.stringify(s.blocks)));
  const active = changed.lastIndexOf(true);
  return now.map((s, i) => ({ ...s, active: i === active }));
}

export type WorkDoc = { file: string; name: string; text: string; prev: string | undefined; at: number };

/** The actor's own documents (edits that carry `doc`), in the order first written, each with its latest text and the one before. */
export function workDocs(events: readonly RunEvent[], actor: Actor): WorkDoc[] {
  const docs = new Map<string, WorkDoc>();
  for (const e of events) {
    if (e.actor !== actor || e.kind !== "edit" || !e.file || e.doc === undefined) continue;
    const was = docs.get(e.file);
    const name = (e.file.split("/").pop() ?? e.file).replace(/\.(md|svg)$/i, "");
    docs.set(e.file, { file: e.file, name, text: e.doc, prev: was?.text, at: e.at });
  }
  return [...docs.values()];
}

/** The agent's own steps, in order (the run's bookkeeping "Step started" line left out); the same step in a row is one line with its count. */
export function workSteps(events: readonly RunEvent[], actor: Actor): { title: string; n: number }[] {
  const out: { title: string; n: number }[] = [];
  for (const e of events) {
    if (e.actor !== actor || e.kind !== "step" || e.title === "Step started") continue;
    const last = out.at(-1);
    if (last?.title === e.title) last.n++;
    else out.push({ title: e.title, n: 1 });
  }
  return out;
}
