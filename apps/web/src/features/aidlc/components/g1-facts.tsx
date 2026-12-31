"use client";
import type { PlanField, PlanPhoto, RetiredTest } from "@starterkit/shared/aidlc/plan-summary";
import { useT } from "../i18n/lang";
import { Row } from "./decision-row";

/**
 * G1's plan (the structured Goal Baseline in short form): what is built, how we know it works, what is left out, the
 * attached photos it makes files of the app (B8), the old tests it retires (PRD 19.3 M-1) and the fields it adds; then what it changes or only names outside the request's part (run #3) and where another request is at work (Q53).
 */
export function PlanFacts({ plan, outside, named, alsoChanges }: {
  plan?: { build: string; criteria: readonly string[]; notIncluded: readonly string[]; fields?: readonly PlanField[]; photos?: readonly PlanPhoto[]; retiredTests?: readonly RetiredTest[] };
  outside: readonly string[]; named: readonly string[]; alsoChanges: readonly { part: string; run: number }[];
}) {
  const t = useT();
  return (
    <>
      {plan && (
        <dl className="m-0 grid gap-3 rounded-lg bg-tray p-4">
          <Row label={t("plan.build")}>{plan.build}</Row>
          <Row label={t("plan.done")}>
            <ol className="m-0 grid list-none gap-1.5 p-0">
              {plan.criteria.map((c, i) => (
                <li key={`${i}-${c}`} className="flex items-start gap-2"><span aria-hidden="true" className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-card text-caption tabular text-fg-3">{i + 1}</span>{c}</li>
              ))}
            </ol>
          </Row>
          <Row label={t("plan.out")}>{plan.notIncluded.length ? plan.notIncluded.join(", ") : t("plan.outNone")}</Row>
          {plan.photos && plan.photos.length > 0 && (
            <Row label={t("plan.photos")}>
              <ul data-slot="plan-photos" className="m-0 grid list-none gap-1 p-0 wrap-anywhere">{plan.photos.map((p) => <li key={p.to}>{t("plan.photo", { from: p.from, to: p.to })}</li>)}</ul>
            </Row>
          )}
          {plan.retiredTests && plan.retiredTests.length > 0 && (
            <Row label={t("plan.retired")}>
              <ul data-slot="plan-retired" className="m-0 grid list-none gap-1 p-0 wrap-anywhere">
                {plan.retiredTests.map((r) => <li key={`${r.file}-${r.test ?? ""}`}>{t(r.test === undefined ? "plan.retiredFile" : "plan.retiredTest", { file: r.file, test: r.test ?? "", n: r.criterion, reason: r.reason })}
                  {r.tests && <ul className="m-0 mt-1 list-disc pl-5 text-fg-3">{r.tests.map((name) => <li key={name}>{name}</li>)}{r.more ? <li>{t("plan.retiredMore", { n: r.more })}</li> : null}</ul>}
                </li>)}
              </ul>
            </Row>
          )}
          {plan.fields && plan.fields.length > 0 && <Row label={t("plan.fields")}>{plan.fields.map((f) => t(`plan.field.${f}`)).join(", ")}</Row>}
        </dl>
      )}
      {!plan && (
        <p data-slot="plan-none" className="m-0 rounded-lg bg-tray px-4 py-3 text-body-sm text-fg-3">{t("plan.none")}</p>
      )}

      {/* Run #3: a plan that needed package.json was approved without a word about it, then the gate refused the work. */}
      {outside.length > 0 && (
        <p data-slot="also-outside" className="m-0 rounded-lg border border-line bg-tray p-3.5 text-body-sm text-fg">{t("ui.run.alsoOutside", { names: outside.join(", ") })}</p>
      )}
      {named.length > 0 && (
        <p data-slot="only-named" className="m-0 rounded-lg border border-line bg-tray p-3.5 text-body-sm text-fg">{t("ui.run.onlyNamed", { names: named.join(", ") })}</p>
      )}
      {alsoChanges.map((a) => (
        <p key={a.part} data-slot="also-changes" className="m-0 rounded-lg border border-line bg-tray p-3.5 text-body-sm text-fg">{t("plan.also", a)}</p>
      ))}
    </>
  );
}
