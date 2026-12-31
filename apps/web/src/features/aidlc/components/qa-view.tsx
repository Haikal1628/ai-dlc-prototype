"use client";

import { useEffect, useMemo, useState } from "react";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import type { Verdict } from "@starterkit/shared/aidlc/run";
import { cn } from "@starterkit/ui/lib/cn";
import { DUR, usePrefersReducedMotion } from "@starterkit/ui/motion";
import { useT } from "../i18n/lang";
import { qaReview } from "../work-model";
import { qaProgress, qaTurned, type QaProgress } from "../qa-progress-model";
import { progressOf } from "@starterkit/shared/aidlc/qa-progress";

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
 * view opened and reduced motion show whole at once: the view never replays a check as if it ran now.
 *
 * While QA works on an approved plan (pesanan C4c), the plan's goals show QA's progress so far from its own lines (`plan`,
 * `blocks`: QA's live activity), told as progress, never as the verdict; the verdict's findings replace them. A goal QA
 * called met that its final finding calls not met says so. No plan, or QA wrote no such line: the view as before.
 */
export function QaColumns({ events, plan = null, blocks = [], live = false }: {
  events: readonly RunEvent[]; plan?: readonly string[] | null;
  /** QA's live blocks with their seq; `live`: it is QA's turn now. */
  blocks?: readonly { seq: number; block: string }[]; live?: boolean;
}) {
  const t = useT();
  const review = useMemo(() => qaReview(events), [events]);
  const goals = useMemo(() => review?.criteria ?? [], [review]);
  // Progress blocks are kept here once seen: the browser keeps only the newest blocks of a run, and a tick never goes back
  // to "not told yet" because QA went on working (adjusted during render). One opened past that window misses older ticks.
  const [kept, setKept] = useState<ReadonlyMap<number, string>>(() => new Map());
  const fresh = blocks.filter((b) => !kept.has(b.seq) && progressOf(b.block));
  if (fresh.length) { const m = new Map(kept); for (const b of fresh) m.set(b.seq, b.block); setKept(m); }
  const said = useMemo(() => [...kept].sort((a, b) => a[0] - b[0]).map(([, b]) => b), [kept]);
  const progress = useMemo(() => qaProgress(events, said, plan, live), [events, said, plan, live]);
  const turned = useMemo(() => qaTurned(events, said, plan, goals), [events, said, plan, goals]);
  const reduced = usePrefersReducedMotion();
  // How many goals show their state: all, unless this verdict came in while the view was open (adjusted during render).
  const key = review ? JSON.stringify(review) : null;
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
  if (progress) return <QaProgressColumns p={progress} />;
  return (
    <div className="grid min-h-0 grid-cols-[16rem_minmax(0,1fr)] gap-4">
      <aside data-slot="qa-goals" className="scroll-quiet grid min-h-0 grid-cols-[minmax(0,1fr)] content-start overflow-y-auto wrap-anywhere gap-3 rounded-xl bg-card p-4 shadow-xs ring-1 ring-line">
        <h3 className="flex justify-between gap-2 text-caption text-fg-3">
          <span>{t("work.qa.goals")}</span>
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
                    {checked && turned.has(i) && <span data-slot="qa-turned" className="text-caption text-down-ink">{t("work.qa.turned")}</span>}
                  </button>
                </li>
                );
              })}
            </ol>
          )}
        {/* PRD 12.11: "Not checked" under the goals, once the verdict is in. */}
        {review && !revealing && (
          <div data-slot="qa-not-checked" className="grid gap-1.5 border-t border-line pt-3 text-body-sm text-fg-2">
            <h4 className="text-caption text-fg-3">{t("g2.notChecked")}</h4>
            {review.notChecked?.length
              ? <ul className="m-0 grid list-none gap-1 p-0">{review.notChecked.map((n, i) => (
                <li key={i} className="flex items-start gap-2"><span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-degraded-mark" />{n}</li>
              ))}</ul>
              : <p className="m-0">{t(review.notChecked ? "g2.notChecked.none" : "g2.notChecked.untold")}</p>}
          </div>
        )}
      </aside>
      <section className="grid min-h-0 content-start gap-4">
        {goal && (
          <div data-slot="qa-evidence" className="grid gap-2 rounded-xl bg-card p-5 shadow-xs ring-1 ring-line">
            <h3 className="text-caption text-fg-3">{t("work.qa.evidence", { n: open + 1 })}</h3>
            <p className="text-body font-medium text-fg">{goal.criterion}</p>
            {goal.proof && <p data-slot="proof" data-proof={goal.proof} className="text-body-sm text-fg-2">{t(`proof.${goal.proof}`)}</p>}
            <p className="rounded-lg bg-code-panel px-4 py-3 font-mono text-body-sm text-code-ink ring-1 ring-code-sep">{goal.evidence}</p>
          </div>
        )}
        {review && !revealing && (
          <p data-slot="qa-verdict" data-verdict={review.verdict} className={cn("grid gap-1 rounded-xl px-5 py-3 text-body-sm", review.onlyRead && review.verdict === "PASS" ? BAND.INCONCLUSIVE : BAND[review.verdict])}>
            <span className="font-medium">{review.onlyRead && review.verdict === "PASS" ? t("work.qa.onlyRead") : t("work.qa.verdict", { verdict: t(`out.verdict.${review.verdict}`), means: t(`help.verdict.${review.verdict}.means`) })}</span>
            {review.note && <span>{review.note}</span>}
          </p>
        )}
      </section>
    </div>
  );
}

/** QA's progress so far: each goal of the plan with QA's latest word on it, or not told yet; ticks there on opening don't pop. */
function QaProgressColumns({ p }: { p: QaProgress }) {
  const t = useT();
  const key = (i: number, tick: boolean) => `${p.attempt}:${i}:${tick}`;
  const [seen] = useState(() => new Set(p.goals.flatMap((g, i) => (g.tick === null ? [] : [key(i, g.tick)]))));
  return (
    <div className="grid min-h-0 grid-cols-[16rem_minmax(0,1fr)] gap-4">
      <aside data-slot="qa-goals" data-progress="true" className="scroll-quiet grid min-h-0 grid-cols-[minmax(0,1fr)] content-start overflow-y-auto wrap-anywhere gap-3 rounded-xl bg-card p-4 shadow-xs ring-1 ring-line">
        <h3 className="flex justify-between gap-2 text-caption text-fg-3">
          <span>{t("work.qa.goals")}</span>
          <span className="tabular" aria-live="polite">{t("work.qa.told", { n: p.told, m: p.goals.length })}</span>
        </h3>
        <p data-slot="qa-progress" className="text-caption text-fg-2">{t("work.qa.progress")}</p>
        <ol className={cn("m-0 grid list-none gap-2 p-0", p.goals.length <= 20 && "stagger-children")}>
          {p.goals.map((g, i) => (
            <li key={i} data-slot="qa-goal" data-tick={g.tick === null ? "untold" : String(g.tick)} className="grid gap-1 rounded-lg p-3">
              <span className="flex items-center justify-between gap-2 text-caption text-fg-3">
                <span>{t("work.qa.goal", { n: i + 1 })}</span>
                <span className={cn("inline-flex items-center gap-1.5", g.tick === null ? "text-fg-3" : g.tick ? "text-healthy-ink" : "text-down-ink",
                  g.tick !== null && !seen.has(key(i, g.tick)) && "animate-pop")}>
                  <span aria-hidden="true" className={cn("size-1.5 rounded-full", g.tick === null ? "bg-fg-3" : g.tick ? "bg-healthy-mark" : "bg-down-mark")} />
                  {g.tick === null ? t("work.qa.notTold") : g.tick ? t("work.qa.soFarMet") : t("work.qa.soFarNotMet")}
                </span>
              </span>
              <span className="text-body-sm text-fg">{g.criterion}</span>
            </li>
          ))}
        </ol>
      </aside>
      <section className="grid min-h-0 content-start gap-4">
        <p data-slot="qa-progress-note" className="rounded-xl bg-card p-5 text-body-sm text-fg-2 shadow-xs ring-1 ring-line">{t("work.qa.progressNote")}</p>
      </section>
    </div>
  );
}
