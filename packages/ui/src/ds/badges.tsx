import { BadgeLabel } from "../motion/badge-label";
import type { ReactNode } from "react";
import { Icon } from "../ui/icon";
import { CloseIcon } from "../ui/icons";
import { badgeStyles, type BadgeSize, type BadgeVariant } from "../ui/badge";
import { cn } from "../lib/cn";

/** Count badge (spec §5.8): 18 px pill, --tray (on a tray: --card), label fg-2, tabular. Counts only, never words. */
export function CountBadge({ children, inTray, className, variant = "soft", size = "sm" }: { children: ReactNode; inTray?: boolean; className?: string; variant?: BadgeVariant; size?: BadgeSize }) {
  return (
    <span data-slot="count-badge" className={cn(badgeStyles({ variant, size }), "min-w-4.5 tabular", inTray && variant === "soft" && "bg-card", className)}>{children}</span>
  );
}

/**
 * A chip's colour: a chart slot 1–6 (a chip that names a chart's series, so it matches the series), a category hue
 * (`--cat-*`: a role, reason or change kind beside status chips; never a status or chart hue, review 24 Nov), or
 * "neutral" for the plain, lowest-rank member of a set (Viewer): grey, no hue.
 */
export type CategoryHue = "indigo" | "violet" | "pink" | "teal" | "brown" | "slate";
export type CategorySlot = 1 | 2 | 3 | 4 | 5 | 6 | CategoryHue | "neutral";
const SLOT_DOT: Record<CategorySlot, string> = {
  1: "bg-chart-1", 2: "bg-chart-2", 3: "bg-chart-3", 4: "bg-chart-4", 5: "bg-chart-5", 6: "bg-chart-6",
  indigo: "bg-cat-indigo", violet: "bg-cat-violet", pink: "bg-cat-pink", teal: "bg-cat-teal", brown: "bg-cat-brown", slate: "bg-cat-slate", neutral: "bg-fg-4",
};
/** The CSS colour of a slot's dot, for a chart part that stands for the same value (a reason's breakdown row). */
export const categoryColor = (slot: CategorySlot): string =>
  slot === "neutral" ? "var(--fg-4)" : typeof slot === "number" ? `var(--chart-${slot})` : `var(--cat-${slot})`;

/**
 * Category (spec §5.8, decision 33) for models, teams, result types: a 6 px slot-colour dot and text in --fg (never
 * the series colour), no tinted fill or pill. `slot` follows the entity's
 * series slot so the chip matches its chart colour. Internet results: Allowed = slot 1, Denied = slot 2.
 */
export function CategoryChip({ label, slot, className, children }: { label: string; slot: CategorySlot; className?: string; children?: ReactNode }) {
  return (
    <span data-slot="category-chip" className={cn("inline-flex h-5 max-w-full min-w-0 items-center gap-1.5 text-label whitespace-nowrap text-fg transition-colors duration-(--dur-fast)", className)}>
      <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", SLOT_DOT[slot])} /><span className="min-w-0 truncate" title={label}><BadgeLabel>{label}</BadgeLabel></span>{children}
    </span>
  );
}

/**
 * Active filter chip (spec §5.6): 24 px, radius 6, --primary-soft, primary text, × 14 px removes it. The × is 20 px
 * drawn; a pseudo-element extends its hit area to 28 px (desktop target minimum).
 */
export function FilterChip({ children, onRemove, removeLabel, monospace = true, disabled }: { children: ReactNode; onRemove: () => void; removeLabel: string; monospace?: boolean; disabled?: boolean }) {
  return (
    <span data-slot="filter-chip" className={cn("inline-flex h-6 max-w-full items-center gap-1 rounded-full bg-primary-soft pr-0.5 pl-2 text-label text-primary-ink", monospace && "font-mono")}>
      <span className="min-w-0 truncate" title={typeof children === "string" ? children : undefined}>{children}</span>
      <button type="button" aria-label={removeLabel} onClick={onRemove} disabled={disabled}
        className="press-feedback relative inline-grid size-5 shrink-0 cursor-pointer place-items-center rounded-xs outline-none after:absolute after:-inset-1 after:content-[''] hover:bg-primary/15 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-1 focus-visible:outline-primary">
        <Icon icon={CloseIcon} className="size-3.5" />
      </button>
    </span>
  );
}
