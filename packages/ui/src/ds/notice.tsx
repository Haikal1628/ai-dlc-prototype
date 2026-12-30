"use client";

import type { ReactNode } from "react";
import { Icon } from "../ui/icon";
import { FailedIcon, InfoIcon, SpinnerIcon, SuccessIcon, WarningIcon } from "../ui/icons";
import { cn } from "../lib/cn";
import { useKitT, type KitT } from "./kit-words";

/**
 * Inline notice (spec §5.13): 40 px min, radius 10. Semantic soft fill, matching ink and tinted border:
 * info/progress blue, warning amber, success green, error red. The icon and accessible tone label carry the meaning
 * without color. Only progress spins, respecting reduced motion. Layout owners supply external spacing (Panel notice).
 * `live` → role=status (announced) for notices that appear in response to data; static notices stay plain markup.
 * `lines` → one paragraph per line (the single aggregated page notice, UI standard §1.2); an empty list renders
 * nothing, so pages can pass the lines unconditionally. `toneLabel`: the tone's accessible label in another language.
 */
export const NOTICE_ICON = { info: InfoIcon, warn: WarningIcon, progress: SpinnerIcon, success: SuccessIcon, error: FailedIcon } as const;
type NoticeTone = keyof typeof NOTICE_ICON;
const TONE: Record<NoticeTone, { label: Parameters<KitT>[0]; style: string }> = {
  info: { label: "kit.toneInfo", style: "border-progress-ink/20 bg-progress-soft text-progress-ink" },
  warn: { label: "kit.toneWarn", style: "border-degraded-ink/20 bg-degraded-soft text-degraded-ink" },
  success: { label: "kit.toneSuccess", style: "border-healthy-ink/20 bg-healthy-soft text-healthy-ink" },
  error: { label: "kit.toneError", style: "border-down-ink/20 bg-down-soft text-down-ink" },
  progress: { label: "kit.toneProgress", style: "border-progress-ink/20 bg-progress-soft text-progress-ink" },
};

export function Notice({ tone = "info", toneLabel, live, children, lines }: {
  tone?: NoticeTone; toneLabel?: string; live?: boolean; children?: ReactNode; lines?: { key: string; text: ReactNode }[];
}) {
  const k = useKitT();
  if (lines && lines.length === 0 && children == null) return null;
  const icon = NOTICE_ICON[tone];
  return (
    <div data-slot="notice" data-tone={tone} role={live ? "status" : undefined}
      className={cn("relative flex min-h-10 items-start gap-2.5 rounded-md border px-3 py-2.5 text-body-sm", TONE[tone].style)}>
      <span className="sr-only">{toneLabel ?? k(TONE[tone].label)}: </span>
      <Icon icon={icon} className={cn("mt-px size-4 shrink-0", tone === "progress" && "motion-safe:animate-spin")} />
      {lines ? (
        <div className="grid min-w-0 gap-1 break-words">
          {children != null && <p>{children}</p>}
          {lines.map((l) => <p key={l.key}>{l.text}</p>)}
        </div>
      ) : <p className="min-w-0 break-words">{children}</p>}
    </div>
  );
}
