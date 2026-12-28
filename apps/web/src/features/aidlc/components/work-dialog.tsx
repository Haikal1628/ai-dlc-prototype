"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@starterkit/ui/lib/cn";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { plainSteps } from "@starterkit/shared/aidlc/plain";
import { limits, turnOf, type Agent, type Policy, type RunState } from "@starterkit/shared/aidlc/run";
import { ErrorState } from "@starterkit/ui/ds";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { Skeleton } from "@starterkit/ui/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@starterkit/ui/ui/dialog";
import { useT } from "../i18n/lang";
import { useNow } from "../store";
import { useRunEvents } from "../use-activity";
import { placeKnown, stood } from "../run-place";
import { EventsNote } from "./events-note";
import { useAidlcWorkingNow } from "../use-aidlc";
import { handoff, workingNow, type Handoff, type WorkingItem } from "../working-now";
import { HandoffCard, WorkingNowStrip } from "./working-now";
import { WorkBody } from "./work-view";
import { roleRail } from "../role-rail";
import { railTipShowing } from "./role-rail-view";
import { workTasks } from "../work-model";
import { termBlocks } from "../live-activity";
import { useLiveActivity } from "../use-live-activity";
import { shortPlan } from "@starterkit/shared/aidlc/plan-summary";

/**
 * See the work as a full-screen sheet (PRD 12.11), loaded on demand (next/dynamic, ssr: false) so no route's first load
 * carries it. View only: it reads the run's event pages with the same keys as Activity (aidlc.view, the route's guard).
 */
export default function WorkDialog({ space, id, run, policy, recorded = false, working, actor, summary, onSummary, onClose, returnFocus, waitingFor, requester, onFollow, onWatch }: {
  /** An agent, or CI for its full terminal (PRD 12.11). */
  space: string; id: string; run: RunState; /** The run's own rules (`ruledBy`): its limits read against them. */ policy: Policy; /** Only its log was kept: it stands where that ends. */ recorded?: boolean; /** Whether AI works on it now (not a sample, not queued). */ working: boolean; actor: Agent | "CI"; summary: boolean; onSummary: (on: boolean) => void; onClose: () => void;
  /** Who decides now (the run header's names), for the handoff card when the work goes to a person. */
  waitingFor: readonly string[];
  /** The requester's display name (the document view's "Reading"); null when the account is gone. */
  requester: string | null;
  /** The handoff's countdown ended: watch the next agent on this request. */
  onFollow: (to: Agent) => void;
  /** A Working now item was picked: watch that request's agent (it never touches the agent). */
  onWatch: (item: WorkingItem) => void;
  /** What opened the sheet, if it is still on the page: focus returns there on close. */
  returnFocus?: () => HTMLElement | null;
}) {
  const t = useT();
  const now = useNow();
  const q = useRunEvents(space, id);
  const events = useMemo(() => (q.items ?? []).map((x) => x.event as unknown as RunEvent).sort((a, b) => a.seq - b.seq), [q.items]);
  const live = working && (actor === "CI" ? run.stage === "ci" : turnOf(run) === actor);
  const loading = useDelayedFlag(!q.items && !q.error);
  const others = useAidlcWorkingNow();
  // Live activity (design ruling, 23 Dec 2026): the watched agent's blocks; CI keeps its own terminal.
  const liveBlocks = useLiveActivity(space, id, actor, actor !== "CI");
  const activity = useMemo(() => termBlocks(liveBlocks.blocks, actor), [liveBlocks.blocks, actor]);
  const items = useMemo(() => workingNow(others.data?.items ?? []), [others.data]);
  // The role rail (PRD 0.66, 0.69): every role's state from the run, the one at work with its task count.
  const rail = useMemo(() => { const tk = workTasks(events); return !placeKnown(run, recorded) ? [] : roleRail(stood(run, recorded), tk ? { done: tk.done, total: tk.items.length } : null); }, [run, recorded, events]);
  const gate = run.stage === "g1" ? "g1" : run.stage === "verified" ? "g2" : null;
  // The handoff (PRD 12.11): the watched agent's turn ended between two reads of this run.
  const [ho, setHo] = useState<Handoff | null>(null);
  const prev = useRef<{ run: RunState; actor: Agent | "CI" } | null>(null);
  useEffect(() => {
    const was = prev.current;
    prev.current = { run, actor };
    if (was && was.actor !== actor) { setHo(null); return; }
    // CI hands nothing over by turn: its result moves the run, and the rail and the run page say where.
    const next = actor === "CI" ? null : handoff(was?.run ?? null, run, actor);
    if (next) setHo(next);
  }, [run, actor]);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      {/* Summary only is short and looks short: the sheet keeps its top and takes its content's height (design). First
          focus goes to the heading (who is working), not a control; closing returns it to the trigger (Radix). */}
      <DialogContent closeLabel={t("dialog.close")}
        // Escape on a rail circle whose name shows closes the name, not the sheet (Radix hears Escape first, in capture).
        onEscapeKeyDown={(e) => { if (railTipShowing(e.target)) e.preventDefault(); }}
        onCloseAutoFocus={(e) => { const back = returnFocus?.(); if (back) { e.preventDefault(); back.focus(); } }}
        onOpenAutoFocus={(e) => { e.preventDefault(); const el = e.currentTarget as HTMLElement; (el.querySelector<HTMLElement>("[data-slot=work-heading]") ?? el).focus(); }}
        className={cn("w-auto max-w-none translate-x-0 translate-y-0 bg-sheet px-5 pt-3.5 pb-4 md:max-h-none md:grid-rows-[minmax(0,1fr)]", summary ? "top-4 right-4 bottom-auto left-4 h-auto" : "inset-4 h-auto")}>
        <DialogTitle className="sr-only">{t("net.panel.seeWork")}: {t.actor(actor)}</DialogTitle>
        <DialogDescription className="sr-only">{run.title}</DialogDescription>
        <div className="flex min-h-0 flex-col gap-4">
        {/* With one run at work the strip only repeated the title (design, 23 Dec 2026): shown from two, the room goes to the work. */}
        {items.length > 1 && <WorkingNowStrip items={items} watched={id} onWatch={onWatch} />}
        <EventsNote cut={q.cut} missing={q.missing} onRetry={q.refetch} />
        <div className="relative grid min-h-0 flex-1">
        {q.error && !q.items ? <ErrorState title={t("work.error")} cause={t("work.errorWhy")} onRetry={q.refetch} />
          : !q.items ? (loading && (
            // The view's own shape while its events load: header, rail, then the files beside the change.
            <div aria-busy="true" className="grid content-start gap-4">
              <Skeleton className="h-12 w-96" /><Skeleton className="h-4 w-full" />
              <div className="grid grid-cols-[16rem_minmax(0,1fr)] gap-4"><Skeleton className="h-96" /><Skeleton className="h-96" /></div>
            </div>
          ))
            : <div className={cn("grid min-h-0 transition-opacity duration-(--dur-fast)", ho && "opacity-55")}><WorkBody actor={actor} events={events} steps={plainSteps(stood(run, recorded))} rail={rail} gate={gate} still={!working} limits={limits(run, policy)} live={live} now={now} summary={summary} onSummary={onSummary} plan={shortPlan(run.planSummary, run.baselineVersion)?.criteria ?? null} activity={activity} onActivityRetry={liveBlocks.error ? liveBlocks.retry : undefined}
              reading={{ title: run.title, requester, question: run.question, waitingFor }} /></div>}
        {ho && (
          // The card sits over the work it ends, which dims behind it (mockup see-the-work).
          <div className="absolute inset-x-0 top-24 z-10 flex justify-center">
            <div className="w-full max-w-2xl"><HandoffCard h={ho} waitingFor={waitingFor} onStay={() => setHo(null)} onFollow={(to) => { setHo(null); onFollow(to); }} /></div>
          </div>
        )}
        </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
