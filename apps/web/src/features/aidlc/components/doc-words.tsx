"use client";
import { useMemo } from "react";
import { cn } from "@starterkit/ui/lib/cn";
import { docBlocks } from "../doc-model";

/** A document an agent wrote, as words: its marks are read, its HTML never runs (AGENTS §3). */
export function DocWords({ text }: { text: string }) {
  const blocks = useMemo(() => docBlocks(text), [text]);
  return (
    <div className="grid max-w-prose gap-2 text-body text-fg">
      {blocks.map((b, n) => b.kind === "h"
        ? <p key={n} className={cn("m-0 font-medium text-fg", b.level <= 2 && "mt-2")}>{b.text}</p>
        : b.kind === "li"
          ? <p key={n} className="m-0 flex gap-2 text-fg-2"><span aria-hidden="true" className="mt-2.5 size-1 shrink-0 rounded-full bg-fg-3" />{b.text}</p>
          : b.kind === "code"
            ? <pre key={n} className="m-0 overflow-x-auto font-mono text-body-sm text-fg-2 scroll-quiet">{b.text}</pre>
            : <p key={n} className="m-0 text-fg-2">{b.text}</p>)}
    </div>
  );
}
