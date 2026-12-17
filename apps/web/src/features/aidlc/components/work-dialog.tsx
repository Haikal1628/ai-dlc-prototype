"use client";

import { useMemo } from "react";
import { cn } from "@starterkit/ui/lib/cn";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { plainSteps } from "@starterkit/shared/aidlc/plain";
import { limits, type Actor, type RunState } from "@starterkit/shared/aidlc/run";
import { ErrorState } from "@starterkit/ui/ds";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { Skeleton } from "@starterkit/ui/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@starterkit/ui/ui/dialog";
import { useT } from "../i18n/lang";
import { useNow } from "../store";
import { useRunEvents } from "../use-activity";
import { WorkBody } from "./work-view";

/**
 * See the work as a full-screen sheet (PRD 12.11), loaded on demand (next/dynamic, ssr: false) so no route's first load
 * carries it. View only: it reads the run's event pages with the same keys as Activity (aidlc.view, the route's guard).
 */
export default function WorkDialog({ space, id, run, actor, practice, summary, onSummary, onClose, returnFocus }: {
  space: string; id: string; run: RunState; actor: Actor; practice: boolean; summary: boolean; onSummary: (on: boolean) => void; onClose: () => void;
  /** What opened the sheet, if it is still on the page: focus returns there on close. */
  returnFocus?: () => HTMLElement | null;
}) {
  const t = useT();
  const now = useNow();
  const q = useRunEvents(space, id);
  const events = useMemo(() => (q.items ?? []).map((x) => x.event as unknown as RunEvent).sort((a, b) => a.seq - b.seq), [q.items]);
  const live = run.turn === actor || (actor === "Builder" && run.stage === "building");
  const error = q.first.error ?? q.rest.find((x) => x.error)?.error;
  const loading = useDelayedFlag(!q.loaded && !error);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      {/* Summary only is short and looks short: the sheet keeps its top and takes its content's height (design). First
          focus goes to the heading (who is working), not a control; closing returns it to the trigger (Radix). */}
      <DialogContent onCloseAutoFocus={(e) => { const back = returnFocus?.(); if (back) { e.preventDefault(); back.focus(); } }}
        onOpenAutoFocus={(e) => { e.preventDefault(); const el = e.currentTarget as HTMLElement; (el.querySelector<HTMLElement>("[data-slot=work-heading]") ?? el).focus(); }}
        className={cn("w-auto max-w-none translate-x-0 translate-y-0 bg-sheet p-6 md:max-h-none md:grid-rows-[minmax(0,1fr)]", summary ? "top-4 right-4 bottom-auto left-4 h-auto" : "inset-4 h-auto")}>
        <DialogTitle className="sr-only">{t("net.panel.seeWork")}: {t.actor(actor)}</DialogTitle>
        <DialogDescription className="sr-only">{run.title}</DialogDescription>
        {error ? <ErrorState title={t("work.error")} cause={t("work.errorWhy")} onRetry={() => { void q.first.refetch(); for (const x of q.rest) void x.refetch(); }} />
          : !q.loaded ? (loading && (
            // The view's own shape while its events load: header, rail, then the files beside the change.
            <div aria-busy="true" className="grid content-start gap-4">
              <Skeleton className="h-12 w-96" /><Skeleton className="h-4 w-full" />
              <div className="grid grid-cols-[16rem_minmax(0,1fr)] gap-4"><Skeleton className="h-96" /><Skeleton className="h-96" /></div>
            </div>
          ))
            : <WorkBody actor={actor} events={events} steps={plainSteps(run)} limits={limits(run)} practice={practice} live={live} now={now} summary={summary} onSummary={onSummary} />}
      </DialogContent>
    </Dialog>
  );
}
