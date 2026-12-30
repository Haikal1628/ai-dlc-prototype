"use client";

import { useMemo, useState } from "react";
import { keepPreviousData, useQueries, useQuery } from "@tanstack/react-query";
import { designsFirst, type RunState } from "@starterkit/shared/aidlc/run";
import type { AidlcEventDto, AidlcHomeDto, AidlcProjectDto, AidlcRequestRowDto, AidlcRunDesignDto, AidlcRunDetailDto } from "@starterkit/shared/contracts/aidlc";
import type { Page } from "@starterkit/shared/contracts/common";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { api, retryUnlessNotFound } from "@/lib/client/api";
import { aidlcEvents, aidlcHome, aidlcOpenRequests, aidlcProject, aidlcRun, aidlcRunDesign } from "@/lib/shared/queries";
import { useT } from "./i18n/lang";
import { runWords } from "./localize";
import { officeFocus, type FocusRun } from "./office-focus";
import { eventPages } from "./event-pages";

/** The run's events that are here. `missing`: a page of them failed; `failed`: not even the first is here. */
interface OfficeLog { items: readonly RunEvent[]; missing: boolean; failed: boolean; retry: () => void }
/**
 * The run's log, as the run page reads it and under its keys (use-run-events.ts, which is not imported: office-weight.test.ts):
 * the office carries the run's folder by it (office-story.ts). Empty until every page asked for has come or failed, so the
 * story never starts in its middle; from then on a page that is not here takes nothing from the others.
 */
function useOfficeLog(at: FocusRun | null): OfficeLog {
  const page = (n: number) => { const e = aidlcEvents(at?.spaceId ?? "", at?.runId ?? "", n); return { queryKey: e.key, queryFn: () => api<Page<AidlcEventDto>>(e.url), enabled: !!at }; };
  const first = useQuery(page(1)), rest = useQueries({ queries: eventPages(first.data?.total ?? 0).map(page) });
  const [begun, setBegun] = useState<string | null>(null), id = at?.runId ?? null, settled = !!first.data && rest.every((q) => q.data || q.isError);
  if (settled && begun !== id) setBegun(id);
  const here = !!first.data && (settled || begun === id);
  return {
    items: here ? [first.data!, ...rest.flatMap((q) => q.data ?? [])].flatMap((p) => p.items.map((x) => x.event as unknown as RunEvent)) : [],
    missing: here && rest.some((q) => !q.data && q.isError), failed: first.isError && !first.data,
    retry: () => { for (const q of [first, ...rest]) if (!q.data) void q.refetch(); },
  };
}

/** The active runs are read again this often: under the open office the page's own reads wait, and only one space's stream is open. */
const LIST_MS = 15_000;
/**
 * The runs the sidebar's office goes round, most urgent first (`officeFocus`): the decisions waiting for the viewer, as Home
 * reads them, and every request not finished yet, whoever it waits for. Null while they load.
 */
export function useOfficeRuns(project: string | null): { runs: FocusRun[] | null; failed: boolean } {
  const h = aidlcHome(project ?? undefined), o = aidlcOpenRequests(project);
  const home = useQuery({ queryKey: h.key, queryFn: () => api<AidlcHomeDto>(h.url), refetchInterval: LIST_MS });
  const open = useQuery({ queryKey: o.key, queryFn: () => api<Page<AidlcRequestRowDto>>(o.url), refetchInterval: LIST_MS });
  const runs = useMemo(() => (open.data && (home.data || home.isError) ? officeFocus({ cards: home.data?.needsAction.items ?? [], active: open.data.items, project }) : null), [home.data, home.isError, open.data, project]);
  return { runs, failed: open.isError && !open.data };
}

/**
 * The run the sidebar's office shows (PRD §12.12.5), under the run page's own keys. Another run's data stays until the
 * next one's is here (`pending`), so the office keeps its scene instead of being built again.
 */
export function useOfficeRun(at: FocusRun | null) {
  const t = useT();
  const run = aidlcRun(at?.spaceId ?? "", at?.runId ?? ""), project = aidlcProject(at?.spaceId ?? "");
  const q = useQuery({ queryKey: run.key, queryFn: () => api<AidlcRunDetailDto>(run.url), enabled: !!at, retry: retryUnlessNotFound, placeholderData: keepPreviousData });
  const p = useQuery({ queryKey: project.key, queryFn: () => api<AidlcProjectDto>(project.url), enabled: !!at, retry: retryUnlessNotFound });
  const data = at ? q.data ?? null : null;
  // A plan designed before its approval: whether its pictures are still being drawn, as the request page asks it.
  const run1 = data?.run as unknown as RunState | undefined, first = !!run1 && run1.stage === "g1" && designsFirst(run1), design = aidlcRunDesign(at?.spaceId ?? "", at?.runId ?? "");
  const drawn = useQuery({ queryKey: design.key, queryFn: () => api<AidlcRunDesignDto>(design.url), enabled: !!at && first && !q.isPlaceholderData, refetchInterval: (x) => (x.state.data?.plan === "waiting" ? LIST_MS : false) });
  const words = useMemo(() => (data ? runWords(t, data) : null), [t, data]), log = useOfficeLog(at);
  return { data, words, log, drawing: first && drawn.data?.plan === "waiting", project: p.data?.name ?? "", pending: !!at && !q.isError && (!q.data || q.isPlaceholderData), failed: !!at && q.isError && !q.data };
}
