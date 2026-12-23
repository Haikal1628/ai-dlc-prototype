"use client";

import type { CSSProperties, Ref } from "react";
import { cn } from "@starterkit/ui/lib/cn";
import { codeTokens, langOf, type CodeKind } from "../code-tokens";
import type { PatchLine } from "../work-model";
import { Masked } from "./masked";

/** Changed lines reveal in order, `--stagger` apart, at most 20 steps (motion rule: no stagger past 20 siblings). */
const STEPS_MAX = 19;

/** The neon panel (PRD 0.68): a removed line is plain and struck through; every other line keeps its syntax colours. */
const LINE_TONE: Record<PatchLine["kind"], string> = {
  add: "bg-code-add", del: "bg-code-del", ctx: "", hunk: "text-code-mute", note: "text-code-mute italic",
};
// The removed mark is the minus sign (U+2212): a hyphen reads as part of the code.
const MARK: Record<PatchLine["kind"], string> = { add: "+", del: "\u2212", ctx: " ", hunk: "", note: "" };
const INK: Record<CodeKind, string> = {
  keyword: "text-code-pink glow", fn: "text-code-cyan glow", string: "text-code-mint glow", comment: "text-code-mute italic", plain: "",
};

/** One line's text in its syntax colours; text in React nodes only, never HTML (AGENTS §3). */
function Code({ text, lang }: { text: string; lang: ReturnType<typeof langOf> }) {
  // What the engine hid is named in words (Q26) and never coloured as code.
  return <Masked line={text} render={(s) => codeTokens(s, lang).map((tk, i) => (tk.kind === "plain" ? tk.text : <span key={i} className={INK[tk.kind]}>{tk.text}</span>))} />;
}

/** The diff, one row per line: the new (or old) line number, the +/− mark and the text, revealed in order. */
export function Lines({ lines, lineWord, file = "", steps, cursor = false, scrollRef, onScroll }: {
  lines: readonly PatchLine[]; lineWord: (n: number) => string; file?: string;
  /** A file being typed: each line's place in the batch it came with, so new lines appear in order and old ones stay. */
  steps?: readonly number[];
  /** The agent is typing here: a cursor under the last line. */
  cursor?: boolean; scrollRef?: Ref<HTMLOListElement>; onScroll?: () => void;
}) {
  const lang = langOf(file);
  let step = 0;
  return (
    <ol ref={scrollRef} onScroll={onScroll} className="scroll-quiet min-h-0 overflow-auto py-2 font-mono text-body-sm text-code-ink">
      {lines.map((l, i) => {
        const changed = l.kind === "add" || l.kind === "del";
        const style = changed ? ({ animationDelay: `calc(var(--stagger) * ${Math.min(steps?.[i] ?? step++, STEPS_MAX)})` } as CSSProperties) : undefined;
        const n = l.kind === "add" ? l.new : l.kind === "del" ? l.old : l.kind === "ctx" ? l.new : null;
        // A hunk header is a quiet separator naming where the change starts, never the raw "@@ … @@".
        if (l.kind === "hunk") return <li key={i} data-line="hunk" className={cn("px-2 py-1 font-sans text-caption text-code-mute", i > 0 && "mt-2 border-t border-code-sep")}><span className="pl-16">{lineWord(l.at)}</span></li>;
        return (
          <li key={i} data-line={l.kind} style={style} className={cn("grid grid-cols-[3rem_1.25rem_minmax(0,1fr)] px-2", LINE_TONE[l.kind], changed && "animate-reveal-in")}>
            <span className={cn("pr-2 text-right tabular select-none", changed ? "text-code-ink" : "text-code-mute")}>{n || ""}</span>
            <span aria-hidden="true" className={cn("text-center select-none", l.kind === "add" ? "text-code-mint glow" : "text-code-red")}>{MARK[l.kind]}</span>
            {l.kind === "del"
              ? <span className="whitespace-pre-wrap break-all text-code-del-ink line-through decoration-code-del-ink/40"><Masked line={l.text} /></span>
              : <span className="whitespace-pre-wrap break-all"><Code text={l.text} lang={lang} /></span>}
          </li>
        );
      })}
      {cursor && <li aria-hidden="true" data-slot="code-cursor" className="px-2 py-0.5 pl-19"><span className="inline-block h-4 w-0.5 animate-pulse bg-code-cyan align-middle" /></li>}
    </ol>
  );
}
