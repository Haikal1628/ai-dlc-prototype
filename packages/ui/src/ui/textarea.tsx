"use client";

import { type ComponentProps, useId } from "react";
import { cn } from "../lib/cn";
import type { KitKey } from "../lib/kit-words";
import { useTypedEarly } from "./use-typed-early";

/** Characters left at which the counter starts being announced (and turns into a warning near the limit). */
const ANNOUNCE_FROM = 20;

/**
 * Multi-line text field, the Input's look (radius 10, control border, primary focus ring, Down border when invalid), at
 * least 3 lines, resizable vertically. `limit` adds the GOV.UK character count under it: "120 of 500 characters";
 * typing past the limit is not blocked (no maxlength), the count turns into "12 characters too many" and the field is
 * marked invalid (red border) so the user can trim it; a screen reader hears the count only from 20 characters left,
 * not on every keystroke.
 */
export function Textarea({ className, limit, value, countValue, kit, ref, ...props }: Omit<ComponentProps<"textarea">, "maxLength"> & {
  limit?: number; /** Canonical text for forms that normalize before validation. The typed value stays intact. */ countValue?: string;
  /** The page's kit words (`useKitT()` from ds) for the count; without it, the kit's English. A prop, since ui/ sits under ds/. */
  kit?: (key: KitKey, vars?: Record<string, string | number>) => string;
}) {
  const countId = useId();
  const typed = useTypedEarly(ref);
  const used = countValue?.length ?? (typeof value === "string" ? value.length : 0);
  const left = limit != null ? limit - used : null;
  const over = left != null && left < 0;
  const field = (
    <textarea ref={typed} data-slot="textarea" value={value} rows={3} {...props} aria-invalid={over || props["aria-invalid"] || undefined}
      aria-describedby={[props["aria-describedby"], limit != null ? countId : null].filter(Boolean).join(" ") || undefined}
      className={cn("min-h-20 w-full min-w-0 resize-y rounded-md border border-control-border bg-card px-2.5 py-2 text-body text-fg transition-[border-color,box-shadow] duration-(--dur-fast) outline-none placeholder:text-fg-3",
        "focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-primary-soft",
        "read-only:bg-inset read-only:text-fg-2 disabled:cursor-not-allowed disabled:bg-inset disabled:opacity-60",
        "aria-invalid:border-down-mark aria-invalid:focus-visible:ring-down-soft", className)} />
  );
  if (limit == null || left == null) return field;
  const words = (n: number) => `${n} ${n === 1 ? "character" : "characters"}`;
  const tooMany = (n: number) => kit ? kit(n === 1 ? "kit.charOver" : "kit.charsOver", { n }) : `${words(n)} too many`;
  const leftText = (n: number) => kit ? kit(n === 1 ? "kit.charLeft" : "kit.charsLeft", { n }) : `${words(n)} left`;
  const usedText = kit ? kit("kit.charsUsed", { used, limit }) : `${used} of ${limit} characters`;
  return (
    <div className="grid gap-1">
      {field}
      <span id={countId} className={cn("text-right text-caption tabular", over ? "text-down-ink" : left <= ANNOUNCE_FROM ? "text-degraded-ink" : "text-fg-3")}>
        <span aria-hidden="true">{over ? tooMany(-left) : usedText}</span>
        <span className="sr-only" aria-live="polite">{over ? tooMany(-left) : left <= ANNOUNCE_FROM ? leftText(left) : ""}</span>
      </span>
    </div>
  );
}
