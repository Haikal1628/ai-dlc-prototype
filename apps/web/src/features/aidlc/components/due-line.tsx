"use client";
import { cn } from "@starterkit/ui/lib/cn";
import { Icon } from "@starterkit/ui/ui/icon";
import { TimeIcon, WarningIcon } from "@starterkit/ui/ui/icons";
import { useT } from "../i18n/lang";
import { dueLine } from "../lists-model";
import { useNow } from "../store";

/**
 * The decision card's deadline (PRD 4.4): the time left or overdue as the Decisions list words it, and what happens then.
 * Late has a warning icon and a heavier line, never colour alone. Loaded on demand: it needs the browser's clock.
 */
export function DueLine({ due }: { due: { at: number; pauses: number | null } }) {
  const t = useT();
  const { text, late } = dueLine(t, due, useNow());
  return (
    <p data-slot="decision-due" className={cn("m-0 flex items-start gap-1.5 text-body-sm", late ? "font-medium text-fg" : "text-fg-2")}>
      <Icon icon={late ? WarningIcon : TimeIcon} size={16} strokeWidth={2.5} aria-hidden="true" className={cn("mt-0.5 shrink-0", late ? "text-degraded-ink" : "text-fg-3")} />{text}
    </p>
  );
}
