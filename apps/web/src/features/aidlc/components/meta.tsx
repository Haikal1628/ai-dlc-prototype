"use client";

import type { ReactNode } from "react";
import { cn } from "@starterkit/ui/lib/cn";
import { Icon } from "@starterkit/ui/ui/icon";
import type { IconData } from "@starterkit/ui/ui/icon";
import { Tooltip, TooltipContent, TooltipTrigger } from "@starterkit/ui/ui/tooltip";

/**
 * Less text (PRD 0.57, Alvien): an icon in place of a word. The icon is 16 px at the sidebar's stroke (2.5, "not too
 * thin") in fg-3, the number or short word in fg-2. The full words stay: screen readers read them (sr-only, the short
 * text is hidden from them) and a pointer sees them as the tooltip. No tab stop of its own, so a list row stays one stop.
 * `hidden` drops the item (a count of 0).
 */
export function MetaItem({ icon, label, hidden = false, tip = true, className, iconClassName, children }: { icon: IconData; label: string; hidden?: boolean; tip?: boolean; className?: string; iconClassName?: string; children?: ReactNode }) {
  if (hidden) return null;
  const item = (
    <span data-slot="meta-item" className={cn("inline-flex min-w-0 items-center gap-1.5 text-body-sm text-fg-2", className)}>
      <Icon icon={icon} size={16} strokeWidth={2.5} aria-hidden="true" className={cn("shrink-0 text-fg-3", iconClassName)} />
      <span className="sr-only">{label}</span>
      {children != null && <span aria-hidden="true" className="truncate">{children}</span>}
    </span>
  );
  // In a menu item the item itself is the control: no tooltip of its own, the words stay for screen readers.
  if (!tip) return item;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{item}</TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-64">{label}</TooltipContent>
    </Tooltip>
  );
}

/** Meta items side by side, spaced, never joined by "·" (PRD 0.57). */
export function MetaRow({ className, children }: { className?: string; children: ReactNode }) {
  return <span data-slot="meta-row" className={cn("flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1", className)}>{children}</span>;
}
