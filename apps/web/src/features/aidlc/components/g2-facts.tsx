"use client";
import { useEffect, type ReactNode } from "react";
import { Disclosure, Progress } from "@starterkit/ui/ds";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { CheckIcon, ExternalLinkIcon, InfoIcon, WarningIcon } from "@starterkit/ui/ui/icons";
import type { G2Said } from "../g2-model";
import { useT } from "../i18n/lang";
import { usdText as usd } from "../run-page";
import type { DecisionCheck } from "./decision-card";
import { Row } from "./decision-row";
import { MetaItem } from "./meta";

/**
 * Try it (PRD 1.10, design 23 Dec 2026, run #3): with a healthy test server it is the first thing on the card, a box of its
 * own with the address and a button that opens it; an unhealthy one is the evidence's first row, saying why nothing opens.
 */
function TryIt({ preview }: { preview: { url: string; healthy: boolean; account?: string } }) {
  const t = useT();
  const origin = new URL(preview.url).origin + "/";
  if (!preview.healthy) {
    return (
      <div data-slot="g2-try">
        <Row label={t("g2.try")}>
          <span className="inline-flex items-start gap-2"><Icon icon={WarningIcon} size={16} className="mt-0.5 shrink-0 text-degraded-ink" />{t("g2.tryUnhealthy")}</span>
        </Row>
      </div>
    );
  }
  return (
    <section data-slot="g2-try" aria-label={t("g2.try")} className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-tray px-5 py-4">
      <div className="grid min-w-0 gap-1">
        <p className="m-0 inline-flex items-center gap-2 text-body font-semibold text-fg"><Icon icon={CheckIcon} size={16} className="text-healthy-ink" />{t("g2.try")}</p>
        <p className="m-0 text-body-sm text-fg-2">{t("g2.tryHealthy")}</p>
        {preview.account && <p data-slot="g2-account" className="m-0 text-body-sm text-fg-3">{t("g2.signInAs", { account: preview.account })}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-mono text-body-sm text-fg">{origin.replace(/\/$/, "")}</span>
        <Button asChild variant="secondary" size="sm">
          <a href={origin} target="_blank" rel="noopener noreferrer" title={t("g2.tryOpens", { url: origin })}>{t("g2.tryOpen")}<Icon icon={ExternalLinkIcon} size={14} /></a>
        </Button>
      </div>
    </section>
  );
}

/**
 * G2's evidence (PRD 1.10, mockup paralel.html frame 5), loaded on demand so the request page's first load stays under its
 * ceiling: the test server first, What to try in QA's words, what changed, the checks counted with the line under them,
 * what was not checked, the Security notes and the cost. `onShown` tells the card it is on screen: Approve waits for it.
 */
export function G2Facts({ preview, whatToTry, change, checks, passed, said, details, notChecked, notes, cost, onShown }: {
  preview?: { url: string; healthy: boolean; account?: string }; whatToTry?: string | null; change?: { before?: string; after?: string; text?: ReactNode };
  checks?: readonly DecisionCheck[]; passed: number; said?: readonly G2Said[]; details?: ReactNode; notChecked?: readonly string[] | null;
  notes?: readonly string[]; cost?: { usd: number }; onShown: () => void;
}) {
  const t = useT();
  useEffect(() => { onShown(); }, [onShown]);
  return (
    <div className="grid gap-4">
      {preview?.healthy && <TryIt preview={preview} />}
      <dl data-slot="g2-facts" className="m-0 grid border-t border-line [&_[data-slot=decision-row]]:items-center [&_[data-slot=decision-row]]:border-b [&_[data-slot=decision-row]]:border-line [&_[data-slot=decision-row]]:py-3 sm:[&_[data-slot=decision-row]]:grid-cols-[12.5rem_minmax(0,1fr)]">
      {/* Try it first (PRD 1.10, mockup paralel.html frame 5): the change itself is the thing judged. */}
      {preview && !preview.healthy && <TryIt preview={preview} />}
      {whatToTry && (
        <Row label={t("g2.whatToTry")}>
          <span data-slot="g2-what-to-try" className="grid gap-0.5"><span>{whatToTry}</span><span className="text-caption text-fg-3">{t("g2.whatToTryBy")}</span></span>
        </Row>
      )}
      {change && (
        <Row label={t("g2.changed")}>
          {change.before != null && change.after != null
            ? <span className="flex flex-wrap items-center gap-2 font-mono text-body-sm"><span className="rounded-sm border border-line bg-card px-2 py-0.5">{change.before}</span><span role="img" aria-label={t("g2.becomes")}>→</span><span className="rounded-sm border border-line bg-card px-2 py-0.5">{change.after}</span></span>
            : change.text}
        </Row>
      )}
      {checks && checks.length > 0 && (
        <Row label={t("g2.checks")}>
          <span className="grid gap-2">
            {/* Less text (PRD 0.57): an icon (a check only when all passed) and "12/12" beside the bar; the sentence for screen readers. */}
            <MetaItem icon={passed === checks.length ? CheckIcon : checks.some((c) => c.ok === false) ? WarningIcon : InfoIcon} label={t("g2.passed", { n: passed, total: checks.length })} className="font-medium text-fg" iconClassName={passed === checks.length ? "text-healthy-ink" : undefined}>{passed === checks.length ? t("ui.run.allPassed", { n: passed }) : t("ui.run.somePassed", { n: passed, total: checks.length })}</MetaItem>
            <Progress label={t("g2.checks")} hideLabel value={passed} max={checks.length} valueText={t("g2.passed", { n: passed, total: checks.length })} failed={checks.some((c) => c.ok === false)} />
            {/* Who said what, each with its own dot: no "·" chain (Q48). */}
            {said && said.length > 0 && (
              <span data-slot="g2-said" className="flex flex-wrap gap-x-4 gap-y-1 text-body-sm text-fg-2">
                {said.map((s) => <span key={s} className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-1.5 rounded-full bg-fg-3" />{t(`g2.said.${s}`)}</span>)}
              </span>
            )}
            {details && <Disclosure summary={<span className="text-body-sm text-primary">{t("g2.details")}</span>}><div className="pt-2">{details}</div></Disclosure>}
          </span>
        </Row>
      )}
      {notChecked !== undefined && (
        <Row label={t("g2.notChecked")}>
          {notChecked?.length
            ? <ul data-slot="g2-not-checked" className="m-0 grid list-none gap-1 p-0">{notChecked.map((n, i) => (
              <li key={i} className="flex items-start gap-2 text-body-sm text-fg-2"><span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-degraded-mark" />{n}</li>
            ))}</ul>
            : <span data-slot="g2-not-checked" className="text-body-sm text-fg-2">{t(notChecked ? "g2.notChecked.none" : "g2.notChecked.untold")}</span>}
        </Row>
      )}
      {notes && notes.length > 0 && (
        <Row label={t("g2.notes")}>
          <ul className="m-0 grid list-none gap-1 p-0">
            {notes.map((n, i) => (
              <li key={i} data-slot="g2-note" className="flex items-start gap-2 text-body-sm text-fg-2">
                <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-stopped-mark" />{n}
              </li>
            ))}
          </ul>
        </Row>
      )}
      {cost && (
        <Row label={t("g2.cost")}>{usd(cost.usd)}</Row>
      )}
      </dl>
    </div>
  );
}
