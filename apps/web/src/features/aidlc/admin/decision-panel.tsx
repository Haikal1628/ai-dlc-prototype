"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { AdminDecisionDetailDto } from "@starterkit/shared/contracts/aidlc-admin";
import { ErrorState } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { formatNumber } from "@starterkit/ui/lib/format";
import { Button } from "@starterkit/ui/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@starterkit/ui/ui/dialog";
import { Icon } from "@starterkit/ui/ui/icon";
import { ArrowRightIcon, CopyIcon } from "@starterkit/ui/ui/icons";
import { Skeleton } from "@starterkit/ui/ui/skeleton";
import { toast } from "@starterkit/ui/ui/toast";
import { ApiError, errorText } from "@/lib/client/api";
import type { T } from "../i18n";
import { useT } from "../i18n/lang";
import { usdText } from "../usd";
import { decisionSentence, waitedText, whoLine } from "./audit-model";
import { useAdminDecision } from "./use-admin-insights";

/** What was in front of the person, one row each; a check that was not logged says so. */
export function frontRows(t: T, d: AdminDecisionDetailDto): { key: string; label: string; value: string; mono?: boolean }[] {
  const none = t("admin.audit.panel.none");
  const ci = d.checks?.ci, qa = d.checks?.qa;
  return [
    { key: "ci", label: t("admin.audit.panel.ci"), value: ci ? t(ci.untried ? "admin.audit.panel.ciUntried" : ci.green ? "admin.audit.panel.ciGreen" : "admin.audit.panel.ciRed", { n: formatNumber(ci.round) }) : none },
    { key: "qa", label: t("admin.audit.panel.qa"), value: qa ? t("admin.audit.panel.qaMet", { x: formatNumber(qa.met), y: formatNumber(qa.total) }) : none },
    // PRD 1.27: no cost limit any more, so the cost stands alone.
    { key: "cost", label: t("admin.audit.panel.cost"), value: d.costLowerBound ? t("admin.spend.atLeast", { usd: usdText(d.costUsd) }) : usdText(d.costUsd) },
    { key: "suggestion", label: t("admin.audit.col.suggestion"), value: d.suggestion === "none" ? t("admin.audit.suggestion.none") : t(`admin.audit.panel.${d.suggestion}`) },
    // A commit reads by its first 7 characters, as git shows it; a Goal Baseline version as it is.
    { key: "version", label: t("admin.audit.panel.version"), value: d.boundTo ? (/^[0-9a-f]{40}$/.test(d.boundTo) ? d.boundTo.slice(0, 7) : d.boundTo) : none, mono: !!d.boundTo },
    { key: "waited", label: t("admin.audit.panel.waited"), value: d.waitedMs === null ? t("admin.audit.panel.noWait") : waitedText(t, d.waitedMs, d.slaHours) },
  ];
}

function Body({ d, runHref }: { d: AdminDecisionDetailDto; runHref: (id: string) => string }) {
  const t = useT();
  const copy = () => navigator.clipboard.writeText(location.href).then(() => toast.success(t("admin.audit.panel.copied")), () => toast.error(t("admin.audit.panel.copyFailed")));
  return (
    <div className="grid content-start gap-5">
      <div className="grid gap-1 pr-10">
        <p className="m-0 text-caption text-fg-3">{t("admin.audit.panel.eyebrow", { when: t.dateTime(Date.parse(d.decidedAt)) })}</p>
        <DialogTitle data-slot="decision-heading" tabIndex={-1} className="text-title-2 text-fg outline-none">
          {decisionSentence(t, d)}
        </DialogTitle>
        <DialogDescription className="text-body-sm text-fg-2">{[d.title, d.projectName, whoLine(t, d)].filter(Boolean).join(" · ")}</DialogDescription>
      </div>
      <Section label={t(d.answer !== null ? "admin.audit.panel.answer" : "admin.audit.panel.reason")}>
        <div className="rounded-lg bg-tray px-4 py-3">
          {d.answer !== null ? <p className="m-0 text-body text-fg">{t("admin.audit.quoted", { text: d.answer })}</p> : d.reason ? <p className="m-0 text-body text-fg">{t("admin.audit.quoted", { text: d.reason })}</p> : <p className="m-0 text-body italic text-fg-3">{t("admin.audit.noReason")}</p>}
        </div>
      </Section>
      <Section label={t("admin.audit.panel.front")}>
        <dl className="m-0 grid">
          {frontRows(t, d).map((r) => (
            <div key={r.key} className="flex items-baseline justify-between gap-4 border-b border-line py-2 last:border-b-0">
              <dt className="text-body-sm text-fg-2">{r.label}</dt>
              <dd className={cn("m-0 text-right text-body-sm text-fg", r.mono && "font-mono")}>{r.value}</dd>
            </div>
          ))}
        </dl>
      </Section>
      {d.around.length > 0 && (
        <Section label={t("admin.audit.panel.around")}>
          <ol className="m-0 grid list-none gap-2 p-0">
            {d.around.map((e) => (
              <li key={e.seq} aria-current={e.current ? "step" : undefined} className="grid grid-cols-[auto_auto_minmax(0,1fr)] items-baseline gap-2">
                <span aria-hidden="true" className={cn("size-2 translate-y-px rounded-full border border-fg-3", e.person && "border-fg bg-fg")} />
                <span className="whitespace-nowrap text-caption tabular-nums text-fg-3">{t.dateTime(Date.parse(e.at))}</span>
                <span className={cn("text-body-sm", e.current ? "font-medium text-fg" : "text-fg-2")}>{e.title}</span>
              </li>
            ))}
          </ol>
        </Section>
      )}
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="secondary"><Link href={runHref(d.runId)}>{t("admin.audit.panel.open")}<Icon icon={ArrowRightIcon} /></Link></Button>
        <Button variant="ghost" onClick={() => void copy()}><Icon icon={CopyIcon} />{t("admin.audit.panel.copy")}</Button>
      </div>
    </div>
  );
}

function Section({ label, children }: { label: string; children: ReactNode }) {
  return <section className="grid gap-2"><h3 className="m-0 text-caption text-fg-3">{label}</h3>{children}</section>;
}

/**
 * One decision, read only, in a panel on the right (mockup audit-run-decisions, dark): the sentence, the reason, what was
 * in front of the person, the run's events around it, and the ways on. Opened from a row; closing returns focus there.
 */
export function DecisionPanel({ id, onClose, returnFocus, runHref }: { id: string; onClose: () => void; returnFocus: () => HTMLElement | null; runHref: (id: string) => string }) {
  const t = useT();
  const q = useAdminDecision(id);
  const gone = q.error instanceof ApiError && q.error.code === "not_found";
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent closeLabel={t("dialog.close")}
        onCloseAutoFocus={(e) => { const back = returnFocus(); if (back) { e.preventDefault(); back.focus(); } }}
        onOpenAutoFocus={(e) => { e.preventDefault(); const el = e.currentTarget as HTMLElement; (el.querySelector<HTMLElement>("[data-slot=decision-heading]") ?? el).focus(); }}
        className="scroll-quiet top-4 right-4 bottom-4 left-auto h-auto w-full max-w-md translate-x-0 translate-y-0 overflow-y-auto bg-sheet p-6 md:max-h-none md:grid-rows-[minmax(0,1fr)]">
        {q.data ? <Body d={q.data} runHref={runHref} />
          : q.error ? (
            <>
              <DialogTitle className="sr-only">{t("admin.audit.panel.label")}</DialogTitle>
              <DialogDescription className="sr-only">{t("admin.audit.panel.label")}</DialogDescription>
              {gone ? <p role="alert" className="m-0 text-body text-fg">{t("admin.audit.panel.gone")}</p>
                : <ErrorState title={t("admin.loadFailed")} cause={errorText(q.error)} onRetry={() => void q.refetch()} />}
            </>
          ) : (
            <div aria-busy="true" className="grid content-start gap-4">
              <DialogTitle className="sr-only">{t("admin.audit.panel.label")}</DialogTitle>
              <DialogDescription className="sr-only">{t("admin.loading")}</DialogDescription>
              <Skeleton className="h-4 w-40" /><Skeleton className="h-14 w-full" /><Skeleton className="h-16 w-full" /><Skeleton className="h-48 w-full" />
            </div>
          )}
      </DialogContent>
    </Dialog>
  );
}
