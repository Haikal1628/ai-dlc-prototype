"use client";
import { Icon } from "@starterkit/ui/ui/icon";
import { CheckIcon, WarningIcon } from "@starterkit/ui/ui/icons";
import { cn } from "@starterkit/ui/lib/cn";
import { useT } from "../i18n/lang";
import { SourceMark } from "./status";

/** The G2 evidence bundle's fixed read order (PRD §12.6). */
export const EVIDENCE_ORDER = ["baseline", "ci", "tests", "diff", "qa", "safety", "cost", "comment"] as const;
export type EvidenceKey = (typeof EVIDENCE_ORDER)[number];
export type EvidenceItem = { key: EvidenceKey; ok: boolean; text: string };

/**
 * The G2 evidence bundle and checklist: the eight items always in the PRD's order whatever order they come in, each
 * with its check in words ("Met" / "Not met", never colour alone) and its source mark; the AI comment comes last,
 * marked as the agent's own words and folded.
 */
export function EvidenceBundle({ items }: { items: readonly EvidenceItem[] }) {
  const t = useT();
  const sorted = [...items].sort((a, b) => EVIDENCE_ORDER.indexOf(a.key) - EVIDENCE_ORDER.indexOf(b.key));
  return (
    <section data-slot="evidence" className="grid gap-2">
      <h4 className="text-label text-fg">{t("evidence.title")}</h4>
      <ol className="grid gap-1.5">
        {sorted.map((i) => i.key === "comment" ? (
          <li key={i.key}>
            <details className="rounded-md border border-line px-3 py-2">
              <summary className="cursor-pointer text-body-sm text-fg">{t("evidence.comment")} <SourceMark kind="agent" /></summary>
              <p className="mt-2 text-body-sm text-fg-2">{i.text}</p>
            </details>
          </li>
        ) : (
          <li key={i.key} data-ok={i.ok} className="grid grid-cols-[auto_minmax(10rem,auto)_1fr_auto] items-baseline gap-3 text-body-sm">
            <Icon icon={i.ok ? CheckIcon : WarningIcon} className={cn("size-3.5 self-center", i.ok ? "text-healthy-ink" : "text-down-ink")} />
            <span className="text-fg">{t(`evidence.${i.key}`)}</span>
            <span className="text-fg-2">{i.text} <span className={i.ok ? "sr-only" : "text-down-ink"}>({t(i.ok ? "evidence.met" : "evidence.notMet")})</span></span>
            <SourceMark kind="system" />
          </li>
        ))}
      </ol>
    </section>
  );
}
