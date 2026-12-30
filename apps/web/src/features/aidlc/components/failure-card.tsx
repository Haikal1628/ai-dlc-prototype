"use client";
import type { FailureCard as Card } from "@starterkit/shared/aidlc/run";
import { useT } from "../i18n/lang";

const LINES = ["what", "cause", "causedBy", "impact", "attempts", "next"] as const;

/** The six-line failure card every park shows (PRD §12.0, TR rules): headings from the catalog, the lines as recorded. */
export function FailureCard({ card, headingLevel = 3 }: { card: Card; headingLevel?: 2 | 3 }) {
  const t = useT();
  const H = headingLevel === 2 ? "h2" : "h3";
  const value = (k: (typeof LINES)[number]) => (k === "causedBy" ? t(`causedBy.${card.causedBy}`) : card[k]);
  return (
    <section data-slot="failure-card" className="grid gap-3 rounded-lg border border-down-mark/40 bg-card p-4">
      <H className="text-title-sm text-fg">{t("failure.title")}</H>
      <dl className="grid grid-cols-[minmax(8rem,auto)_1fr] gap-x-4 gap-y-2 text-body-sm">
        {LINES.map((k) => (
          <div key={k} className="contents">
            <dt className="text-fg-3">{t(`failure.${k}`)}</dt>
            <dd className="text-fg">{value(k)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
