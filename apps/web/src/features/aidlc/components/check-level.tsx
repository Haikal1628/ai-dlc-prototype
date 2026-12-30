"use client";
import type { Severity } from "@starterkit/shared/aidlc/run";
import { cn } from "@starterkit/ui/lib/cn";
import { useT } from "../i18n/lang";

/** A level as text beside a small dot, never a badge: the worst two in the down mark, Medium degraded, Low quiet. */
export const LEVEL_DOT: Record<Severity, string> = { Critical: "bg-down-mark", High: "bg-down-mark", Medium: "bg-degraded-mark", Low: "bg-stopped-mark" };
export function CheckLevel({ level }: { level: Severity }) {
  const t = useT();
  return <span className="inline-flex items-center gap-2 text-body-sm text-fg"><span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", LEVEL_DOT[level])} />{t(`work.sec.level.${level}`)}</span>;
}
