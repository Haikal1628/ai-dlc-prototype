"use client";

import { useId, useRef } from "react";
import { SharedIndicator, useMotionLayer } from "../motion";
import { cn } from "../lib/cn";
import { useIndicator } from "../ui/use-indicator";
import { formatNumber } from "../lib/format";
import { nextIndex } from "../lib/roving";

/**
 * Segmented control (spec §5.9), single choice — a radiogroup with roving focus (arrow keys). Track --tray, a
 * transparent 1 px border (base.css), radius 10, padding 2; segments 28 px, radius 6, padding 0 10, `label`; optional count after the label.
 * The active "thumb" (--seg-active + shadow-sm) is one positioned element that slides between segments with a CSS
 * transform; until it is measured (server HTML) the active segment fills itself. Only fg / fg-2 text sits on the
 * thumb (fg-3 is under 4.5:1 on it in dark), so the active count uses fg-2. Once the deferred Framer layer is loaded
 * the thumb is a `layoutId` element inside the active segment, moved with the spec §7.3 spring.
 */
export function Segmented<T extends string>({ value, onChange, options, label, fill, look = "track", size }: {
  value: T; onChange: (v: T) => void; options: readonly { value: T; label: string; count?: number }[]; label: string;
  /** The track takes the whole width and its segments share it evenly. */
  fill?: boolean;
  /** `tabs`: words with an underline under the chosen one, as a card's head (Panel `tabs`); same keys and roles. */
  look?: "track" | "tabs";
  /** `lg`: 36 px in all, beside `lg` buttons (an AI-DLC page's toolbar). */
  size?: "lg";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const box = useIndicator(ref, "[role=radio][aria-checked=true]", [options.length]);
  const kit = useMotionLayer();
  const layoutId = `seg-${useId()}`;
  const tabs = look === "tabs";
  const hasMatch = options.some((o) => o.value === value);
  function onKey(e: React.KeyboardEvent<HTMLButtonElement>, i: number) {
    const n = nextIndex(i, e.key, options.length);
    if (n == null) return;
    e.preventDefault();
    const target = options[n];
    if (target) onChange(target.value);
    (ref.current?.querySelectorAll<HTMLElement>("[role=radio]")[n])?.focus();
  }
  return (
    <div ref={ref} role="radiogroup" aria-label={label} className={cn("relative", tabs ? "inline-flex min-w-0 gap-6 self-stretch" : cn("rounded-ctl border border-line bg-tray p-0.5", fill ? "flex w-full" : "inline-flex shrink-0 justify-self-start"))}>
      {box && !kit && (
        <span aria-hidden="true" className={cn("indicator-move pointer-events-none absolute left-0", tabs ? "-bottom-px h-0.5 rounded-xs bg-fg" : "inset-y-0.5 rounded-sm bg-seg-active shadow-sm")}
          style={{ transform: `translateX(${box.x}px)`, width: box.width }} />
      )}
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} tabIndex={on || (!hasMatch && i === 0) ? 0 : -1}
            onClick={() => onChange(o.value)} onKeyDown={(e) => onKey(e, i)}
            className={cn("relative z-10 inline-flex cursor-pointer items-center gap-1.5 rounded-sm whitespace-nowrap transition-colors duration-(--dur-fast)", tabs ? "h-12 text-body font-medium" : size === "lg" ? "h-7.5 px-3 text-label" : "h-7 px-2.5 text-label",
              on ? "text-fg" : "text-fg-2 hover:text-fg", on && !box && !kit && (tabs ? "underline decoration-2 underline-offset-8" : "bg-seg-active shadow-sm"), fill && "flex-1 justify-center")}>
            {on && <SharedIndicator layoutId={layoutId} radius={tabs ? 2 : 6} className={tabs ? "pointer-events-none absolute inset-x-0 -bottom-px h-0.5 rounded-xs bg-fg" : "pointer-events-none absolute inset-0 -z-10 rounded-sm bg-seg-active shadow-sm"} />}
            {o.label}
            {o.count != null && <span className={cn("text-caption tabular", on ? "text-fg-2" : "text-fg-3")}>{formatNumber(o.count)}</span>}
          </button>
        );
      })}
    </div>
  );
}
