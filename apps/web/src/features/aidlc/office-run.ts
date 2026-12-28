"use client";

import { useMemo, useState } from "react";
import { keepPreviousData, useQueries, useQuery } from "@tanstack/react-query";
import type { AidlcEventDto, AidlcProjectDto, AidlcRunDetailDto } from "@starterkit/shared/contracts/aidlc";
import type { Page } from "@starterkit/shared/contracts/common";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { api, retryUnlessNotFound } from "@/lib/client/api";
import { aidlcEvents, aidlcProject, aidlcRun } from "@/lib/shared/queries";
import { useT } from "./i18n/lang";
import { runWords } from "./localize";
import type { FocusRun } from "./office-focus";
import { eventPages } from "./use-run-events";

/**
 * The run's log, as the run page reads it and under its keys (use-run-events.ts): the office carries the run's folder by it
 * (office-story.ts). Empty until every page asked for is here, so the story never starts in its middle; from then on a new
 * page on its way takes nothing from the others.
 */
function useOfficeLog(at: FocusRun | null): readonly RunEvent[] {
  const page = (n: number) => { const e = aidlcEvents(at?.spaceId ?? "", at?.runId ?? "", n); return { queryKey: e.key, queryFn: () => api<Page<AidlcEventDto>>(e.url), enabled: !!at }; };
  const first = useQuery(page(1)), rest = useQueries({ queries: eventPages(first.data?.total ?? 0).map(page) });
  const [begun, setBegun] = useState<string | null>(null), id = at?.runId ?? null, whole = !!first.data && rest.every((q) => q.data);
  if (whole && begun !== id) setBegun(id);
  return first.data && (whole || begun === id) ? [first.data, ...rest.flatMap((q) => q.data ?? [])].flatMap((p) => p.items.map((x) => x.event as unknown as RunEvent)) : [];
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
  const words = useMemo(() => (data ? runWords(t, data) : null), [t, data]), log = useOfficeLog(at);
  return { data, words, log, project: p.data?.name ?? "", pending: !!at && !q.isError && (!q.data || q.isPlaceholderData), failed: !!at && q.isError && !q.data };
}
