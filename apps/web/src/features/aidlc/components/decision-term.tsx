"use client";
import { useId, useState } from "react";

/**
 * A word from Help's glossary inside a card (Q25, mockup bantuan.png 1): underlined with dashes; a press shows its meaning
 * under it, a second press, Escape or leaving it hides it. The meaning is the button's description for screen readers.
 */
export function Term({ word, meaning }: { word: string; meaning: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-block">
      <button type="button" aria-expanded={open} aria-describedby={id} onClick={() => setOpen((o) => !o)} onBlur={() => setOpen(false)}
        onKeyDown={(e) => { if (e.key === "Escape" && open) { e.stopPropagation(); setOpen(false); } }}
        className="cursor-help rounded-xs text-fg underline decoration-dashed decoration-fg-3 underline-offset-4 outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary">{word}</button>
      <span id={id} role="tooltip" data-open={open || undefined}
        className="absolute top-full left-0 z-20 mt-1 hidden w-72 rounded-md bg-card px-3 py-2 text-caption text-fg shadow-overlay ring-1 ring-line data-open:block">{meaning}</span>
    </span>
  );
}
