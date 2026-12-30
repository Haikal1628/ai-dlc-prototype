"use client";

import { memo, useMemo } from "react";
import { cn } from "@starterkit/ui/lib/cn";
import { TYPING } from "@starterkit/ui/motion";
import { codeTokens, langOf, type CodeKind } from "../code-tokens";
import { hiddenParts } from "../hidden-model";
import { useStick } from "../use-stick";
import { lettersOf, useTyped } from "../use-typed";
import type { PatchLine } from "../work-model";
import { Masked } from "./masked";

/** A changed line carries a thin bar at its edge over a faint band (PRD 1.40); a removed one is plain and struck through, every other keeps its syntax colours. */
const LINE_TONE: Record<PatchLine["kind"], string> = {
  add: "border-code-mint bg-code-add", del: "border-code-red bg-code-del", ctx: "border-transparent", hunk: "text-code-mute", note: "text-code-mute italic",
};
// The removed mark is the minus sign (U+2212): a hyphen reads as part of the code.
const MARK: Record<PatchLine["kind"], string> = { add: "+", del: "\u2212", ctx: " ", hunk: "", note: "" };
const INK: Record<CodeKind, string> = {
  keyword: "text-code-pink", fn: "text-code-cyan", string: "text-code-mint", comment: "text-code-mute italic", plain: "",
};
type CodeLang = ReturnType<typeof langOf>;

/** One line's text in its syntax colours; text in React nodes only, never HTML (AGENTS §3). */
function Code({ text, lang }: { text: string; lang: CodeLang }) {
  // What the engine hid is named in words (Q26) and never coloured as code.
  return <Masked line={text} render={(s) => codeTokens(s, lang).map((tk, i) => (tk.kind === "plain" ? tk.text : <span key={i} className={INK[tk.kind]}>{tk.text}</span>))} />;
}

/** The line being typed: its first `n` letters, the caret, and the rest unseen in its place, so nothing below moves. */
function Typing({ text, lang, n }: { text: string; lang: CodeLang; n: number }) {
  // A line with something hidden is never cut in the middle of the words that say so.
  if (hiddenParts(text).some((p) => !("text" in p))) return <Code text={text} lang={lang} />;
  const tokens = codeTokens(text, lang);
  return (
    <>
      {tokens.map((tk, i) => {
        const from = tokens.slice(0, i).reduce((sum, x) => sum + x.text.length, 0), part = tk.text.slice(0, Math.max(0, n - from));
        return part && <span key={i} className={INK[tk.kind]}>{part}</span>;
      })}
      <span aria-hidden="true" data-slot="code-caret" className="-mr-0.5 inline-block h-4 w-0.5 bg-code-cyan align-middle" />
      <span className="opacity-0">{text.slice(n)}</span>
    </>
  );
}

/** `n`: the letters typed so far; null, the whole line; -1, its turn has not come. */
const Row = memo(function Row({ l, n, lang }: { l: PatchLine; n: number | null; lang: CodeLang }) {
  const changed = l.kind === "add" || l.kind === "del";
  const no = l.kind === "add" ? l.new : l.kind === "del" ? l.old : l.kind === "ctx" ? l.new : null;
  return (
    <li data-line={l.kind} className={cn("grid grid-cols-[3rem_1.25rem_minmax(0,1fr)] border-l-2 pr-2 pl-1.5", LINE_TONE[l.kind], n === -1 && "opacity-0")}>
      <span className={cn("pr-2 text-right tabular select-none", changed ? "text-code-ink" : "text-code-mute")}>{no || ""}</span>
      <span aria-hidden="true" className={cn("text-center select-none", l.kind === "add" ? "text-code-mint" : "text-code-red")}>{MARK[l.kind]}</span>
      {l.kind === "del"
        ? <span className="whitespace-pre-wrap break-all text-code-del-ink line-through decoration-code-del-ink/40"><Masked line={l.text} /></span>
        : <span className="whitespace-pre-wrap break-all">{n === null || n === -1 ? <Code text={l.text} lang={lang} /> : <Typing text={l.text} lang={lang} n={n} />}</span>}
    </li>
  );
});

/**
 * The diff, one row per line: the new (or old) line number, the +/− mark and the text. The change is typed letter by letter
 * from the top, a real edit's own text in its own order (PRD 12.11); a removed line goes at once.
 */
export function Lines({ lines, lineWord, file = "", live, whole = false }: {
  lines: readonly PatchLine[]; lineWord: (n: number) => string; file?: string;
  /** The agent writes this file now: lines come in as it does, the newest stays in view; `typing` until the file is there. */
  live?: { typing: boolean };
  /** Seen before: what is there already shows at once. */
  whole?: boolean;
}) {
  const lang = langOf(file);
  /** Where each line starts, in letters; the last one is where all of them end. */
  const starts = useMemo(() => { const at = [0]; for (const l of lines) at.push(at.at(-1)! + lettersOf(l)); return at; }, [lines]);
  const total = starts.at(-1)!, shown = useTyped(total, { whole, within: live ? TYPING.live : TYPING.replay });
  const reached = live ? lines.findIndex((l, i) => lettersOf(l) > 0 && starts[i]! >= shown && shown < total) : -1;
  const rows = reached === -1 ? lines : lines.slice(0, reached);
  const { ref, onScroll } = useStick<HTMLOListElement>(rows.length, live !== undefined);
  return (
    <ol ref={ref} onScroll={onScroll} className="scroll-quiet min-h-0 overflow-auto py-2 font-mono text-body-sm text-code-ink">
      {rows.map((l, i) => {
        // A hunk header is a quiet separator naming where the change starts, never the raw "@@ … @@".
        if (l.kind === "hunk") return <li key={i} data-line="hunk" className={cn("px-2 py-1 font-sans text-caption text-code-mute", i > 0 && "mt-2 border-t border-code-sep")}><span className="pl-16">{lineWord(l.at)}</span></li>;
        const letters = lettersOf(l), n = shown - starts[i]!;
        return <Row key={i} l={l} lang={lang} n={letters === 0 || n >= letters ? null : n <= 0 ? -1 : n} />;
      })}
      {live?.typing && shown >= total && <li aria-hidden="true" data-slot="code-cursor" className="px-2 py-0.5 pl-19"><span className="inline-block h-4 w-0.5 animate-pulse bg-code-cyan align-middle" /></li>}
    </ol>
  );
}
