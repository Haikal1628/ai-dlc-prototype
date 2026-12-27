"use client";

import { cn } from "@starterkit/ui/lib/cn";
import { InfoTip } from "@starterkit/ui/ds";
import { Icon } from "@starterkit/ui/ui/icon";
import { CheckIcon, InsightIcon, WarningIcon } from "@starterkit/ui/ui/icons";
import type { Recommendation } from "@starterkit/shared/aidlc/recommend";
import { useT } from "../i18n/lang";

/** Parts of the Decision card that only some decisions show, loaded on demand so the run page stays light. */
export function RecommendationBox({ rec, choiceLabel, reasons, still }: { rec: Recommendation; choiceLabel: string | null; reasons: readonly string[]; still: readonly string[] }) {
  const t = useT();
  const has = rec.choice != null;
  // Less text (Q48, mockup teks-ringkas.html): one line, "AI suggests: Approve"; why, where it comes from and what to
  // still read yourself sit behind its "i". With no recommendation there is no "i": its one reason stays in sight.
  return (
    <section data-slot="recommendation" data-choice={rec.choice ?? "none"} aria-label={t("rec.tag")}
      className={cn("grid gap-1 rounded-lg border px-3.5 py-2.5", has ? "border-primary/30 bg-primary-soft" : "border-line bg-tray")}>
      <p className="m-0 flex items-center gap-2 text-body font-medium text-fg">
        <Icon icon={InsightIcon} size={16} className={has ? "text-primary" : "text-fg-3"} />
        {has ? t("rec.title", { choice: choiceLabel ?? "" }) : t("rec.noneTitle")}
        {has && <InfoTip label={t("rec.sourceTitle")}>
          <span className="grid gap-1.5">
            {reasons.map((r) => (
              <span key={r} className="flex items-start gap-2">
                {/* A tick only for a fact that passed; the plan check's reasons are an opinion, for a change as often as for a yes. */}
                {rec.because === "planChecked" ? <span aria-hidden className="mx-1 mt-1.5 size-1.5 shrink-0 rounded-full bg-fg-3" /> : <Icon icon={CheckIcon} size={14} className="mt-0.5 shrink-0 text-healthy-ink" />}
                {r}
              </span>
            ))}
            {still.map((x) => <span key={x} className="flex items-start gap-2"><Icon icon={WarningIcon} size={14} className="mt-0.5 shrink-0 text-degraded-ink" />{x}</span>)}
            <span className="text-fg-3">{t(rec.because === "planChecked" ? "rec.source.plan" : "rec.source")}</span>
          </span>
        </InfoTip>}
      </p>
      {!has && <p className="m-0 text-body-sm text-fg-2">{t(`rec.none.${rec.because as "highRisk"}`)}</p>}
    </section>
  );
}

/** A plan's files shared with another request at work (G1, kontrak-agent-0.79 section 4): a warning, nothing blocked. */
export function PlanClash({ clashes }: { clashes: readonly { run: number; files: readonly string[] }[] }) {
  const t = useT();
  return (
    <section data-slot="clash" aria-label={t("plan.clash")} className="grid gap-2 rounded-lg border border-line bg-tray p-3.5">
      <p className="m-0 flex items-center gap-2 text-body font-medium text-fg">
        <Icon icon={WarningIcon} size={16} className="shrink-0 text-degraded-ink" />{t("plan.clash")}
      </p>
      <ul className="m-0 grid list-none gap-1 p-0 text-body-sm text-fg-2">
        {clashes.map((c) => (
          <li key={c.run} className="min-w-0">{t("plan.clashLine", { run: c.run })} <span className="break-all font-mono text-fg">{c.files.join(", ")}</span></li>
        ))}
      </ul>
      <p className="m-0 text-body-sm text-fg-3">{t("plan.clashNote")}</p>
    </section>
  );
}
