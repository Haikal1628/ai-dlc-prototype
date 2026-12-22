"use client";

import { useEffect, useMemo, useState } from "react";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import type { Verdict } from "@starterkit/shared/aidlc/run";
import { cn } from "@starterkit/ui/lib/cn";
import { DUR, usePrefersReducedMotion } from "@starterkit/ui/motion";
import { useT } from "../i18n/lang";
import { qaReview, type QaReview } from "../work-model";

/** A practice run is never judged: a labelled sample of the view, three goals met. */
const PRACTICE_REVIEW: QaReview = {
  verdict: "PASS", note: "", criteria: [
    { criterion: "Dates show as day/month/year", met: true, evidence: "formatDate(new Date(2026, 11, 18)) is \"18/12/2026\"." },
    { criterion: "Single-digit days keep a leading zero", met: true, evidence: "formatDate(new Date(2026, 0, 5)) is \"05/01/2026\"." },
    { criterion: "The list shows the new format", met: true, evidence: "The task list renders \"18/12/2026\" for a task due today." },
  ],
};
const BAND: Record<Verdict, string> = {
  PASS: "bg-healthy-soft text-healthy-ink", FAIL: "bg-down-soft text-down-ink",
  INCONCLUSIVE: "bg-degraded-soft text-degraded-ink", BLOCKED: "bg-degraded-soft text-degraded-ink",
};

/**
 * See the work for the QA Engineer (PRD 12.11, QA Evaluator; mockup intip-security-qa.png, part D): the goals from the
 * plan on the left with their state as a dot and a word, the open goal's evidence on the right, then the verdict. The
 * goals come from the Verified PR's evidence (PRD 12.13); before a verdict the view says when they show.
 *
 * A verdict that arrives while the view is open (pesanan C4 c, PRD 12.11 and 12.12 step 8) turns its goals met or not met
 * one by one, then shows the verdict: the moment QA's result lands, told goal by goal. A verdict already there when the
 * view opened, the practice sample and reduced motion show whole at once: the view never replays a check as if it ran now.
 */
export function QaColumns({ events, practice }: { events: readonly RunEvent[]; practice: boolean }) {
  const t = useT();
  const real = useMemo(() => qaReview(events), [events]);
  const sample = practice && !real;
  const review = sample ? PRACTICE_REVIEW : real;
  const goals = review?.criteria ?? [];
  const reduced = usePrefersReducedMotion();
  // How many goals show their state: all, unless this verdict came in while the view was open (adjusted during render).
  const key = real ? JSON.stringify(real) : null;
  const [arrived, setArrived] = useState(key);
  const [shown, setShown] = useState(Number.POSITIVE_INFINITY);
  if (key !== arrived) { setArrived(key); setShown(key && !reduced ? 0 : Number.POSITIVE_INFINITY); }
  const revealing = shown < goals.length;
  useEffect(() => {
    if (!revealing) return;
    const id = setTimeout(() => setShown((n) => n + 1), DUR.draw * 1000);
    return () => clearTimeout(id);
  }, [revealing, shown]);
  const [pick, setPick] = useState<number | null>(null);
  // While goals turn one by one, the newest one is open and stays open after the last; a goal picked by hand stays open.
  const played = Number.isFinite(shown);
  const open = Math.min(pick ?? (played ? Math.max(0, shown - 1) : 0), Math.max(0, goals.length - 1));
  const met = goals.filter((g, i) => g.met && i < shown).length;
  const goal = open < shown ? goals[open] : undefined;
  return (
    <div className="grid min-h-0 grid-cols-[16rem_minmax(0,1fr)] gap-4">
      <aside data-slot="qa-goals" className="grid content-start gap-3 rounded-xl bg-card p-4 shadow-xs ring-1 ring-line">
        <h3 className="flex justify-between gap-2 text-caption text-fg-3">
          <span>{t("work.qa.goals")}{sample && <span className="ml-2">{t("source.simulation")}</span>}</span>
          {goals.length > 0 && <span className="tabular" aria-live="polite">{t("work.qa.met", { n: met, m: goals.length })}</span>}
        </h3>
        {goals.length === 0
          ? <p className="text-body-sm text-fg-3">{review ? t("work.qa.noGoals") : t("work.qa.waiting")}</p>
          : (
            <ol className={cn("m-0 grid list-none gap-2 p-0", goals.length <= 20 && "stagger-children")}>
              {goals.map((g, i) => {
                const checked = i < shown;
                return (
                <li key={i}>
                  <button type="button" data-slot="qa-goal" data-met={checked ? g.met : undefined} data-checking={checked ? undefined : "true"} aria-pressed={i === open} onClick={() => setPick(i)}
                    className={cn("grid w-full gap-1 rounded-lg p-3 text-left focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary",
                      i === open ? "bg-tray shadow-sm" : "hover:bg-tray")}>
                    <span className="flex items-center justify-between gap-2 text-caption text-fg-3">
                      <span>{t("work.qa.goal", { n: i + 1 })}</span>
                      {checked ? (
                        <span className={cn("inline-flex items-center gap-1.5 animate-pop", g.met ? "text-healthy-ink" : "text-down-ink")}>
                          <span aria-hidden="true" className={cn("size-1.5 rounded-full", g.met ? "bg-healthy-mark" : "bg-down-mark")} />
                          {g.met ? t("work.qa.goalMet") : t("work.qa.goalNotMet")}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-fg-3">
                          <span aria-hidden="true" className="size-1.5 rounded-full bg-fg-3" />
                          {t("work.qa.goalChecking")}
                        </span>
                      )}
                    </span>
                    <span className="text-body-sm text-fg">{g.criterion}</span>
                  </button>
                </li>
                );
              })}
            </ol>
          )}
      </aside>
      <section className="grid min-h-0 content-start gap-4">
        {goal && (
          <div data-slot="qa-evidence" className="grid gap-2 rounded-xl bg-card p-5 shadow-xs ring-1 ring-line">
            <h3 className="text-caption text-fg-3">{t("work.qa.evidence", { n: open + 1 })}</h3>
            <p className="text-body font-medium text-fg">{goal.criterion}</p>
            <p className="rounded-lg bg-code-panel px-4 py-3 font-mono text-body-sm text-code-ink ring-1 ring-code-sep">{goal.evidence}</p>
          </div>
        )}
        {review && !revealing && (
          <p data-slot="qa-verdict" data-verdict={review.verdict} className={cn("grid gap-1 rounded-xl px-5 py-3 text-body-sm", BAND[review.verdict])}>
            <span className="font-medium">{t("work.qa.verdict", { verdict: review.verdict, means: t(`help.verdict.${review.verdict}.means`) })}</span>
            {review.note && <span>{review.note}</span>}
          </p>
        )}
      </section>
    </div>
  );
}
