"use client";

import type { CSSProperties } from "react";
import { cn } from "@starterkit/ui/lib/cn";
import type { PatchLine } from "../work-model";

/** Changed lines reveal in order, `--stagger` apart, at most 20 steps (motion rule: no stagger past 20 siblings). */
const STEPS_MAX = 19;

const LINE_TONE: Record<PatchLine["kind"], string> = {
  add: "bg-diff-add", del: "bg-diff-del", ctx: "", hunk: "text-fg-3", note: "text-fg-3 italic",
};
const MARK: Record<PatchLine["kind"], string> = { add: "+", del: "-", ctx: " ", hunk: "", note: "" };

/** The diff, one row per line: the new (or old) line number, the +/- mark and the text, revealed in order. */
export function Lines({ lines, lineWord }: { lines: readonly PatchLine[]; lineWord: (n: number) => string }) {
  let step = 0;
  return (
    <ol className="scroll-quiet min-h-0 overflow-auto py-2 font-mono text-body-sm">
      {lines.map((l, i) => {
        const changed = l.kind === "add" || l.kind === "del";
        const style = changed ? ({ animationDelay: `calc(var(--stagger) * ${Math.min(step++, STEPS_MAX)})` } as CSSProperties) : undefined;
        const n = l.kind === "add" ? l.new : l.kind === "del" ? l.old : l.kind === "ctx" ? l.new : null;
        // A hunk header is a quiet separator naming where the change starts, never the raw "@@ … @@".
        if (l.kind === "hunk") return <li key={i} data-line="hunk" className={cn("px-2 py-1 font-sans text-caption text-fg-3", i > 0 && "mt-2 border-t border-line")}><span className="pl-16">{lineWord(l.at)}</span></li>;
        return (
          <li key={i} data-line={l.kind} style={style} className={cn("grid grid-cols-[3rem_1rem_minmax(0,1fr)] px-2", LINE_TONE[l.kind], changed && "animate-reveal-in")}>
            <span className="pr-2 text-right text-fg-3 tabular select-none">{n ?? ""}</span>
            <span aria-hidden="true" className={cn("select-none", l.kind === "add" ? "text-diff-add-ink" : "text-diff-del-ink")}>{MARK[l.kind]}</span>
            <span className="whitespace-pre-wrap break-all text-fg">{l.text}</span>
          </li>
        );
      })}
    </ol>
  );
}
