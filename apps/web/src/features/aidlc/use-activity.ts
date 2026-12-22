"use client";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { AidlcEventDto } from "@starterkit/shared/contracts/aidlc";
import type { Page } from "@starterkit/shared/contracts/common";
import { api } from "@/lib/client/api";
import { aidlcEvents } from "@/lib/shared/queries";
import { activityView, createSeenStore, type ActivityFilter } from "./activity";
import { useT } from "./i18n/lang";

/**
 * At most this many pages of 100 events are read (1,000 events). A longer run is cut in the middle, and says so: its first
 * page (the request, the path, the agent list) and its latest ones. The API lists events in the order written, so a page
 * already read never changes when new events arrive.
 */
export const ACTIVITY_MAX_PAGES = 10;
const seenStore = () => createSeenStore(typeof window === "undefined" ? null : window.localStorage);
/**
 * The last visit as it was when the run's Activity opened, kept until it closes so the marks stay while the person reads.
 * The server never knows it (it lives in this browser), so the server's page and hydration mark nothing new, and the
 * browser's own value follows right after: the two renders always agree.
 */
const opened = new Map<string, number>();
const seenAtOpenOf = (id: string) => { if (!opened.has(id)) opened.set(id, seenStore().get(id)); return opened.get(id)!; };
const noSubscribe = () => () => {};
const NOTHING_NEW = Number.POSITIVE_INFINITY;

/**
 * The Activity tab (W2.1): every page of the run's events, worded in the viewer's language and filtered as given (the page
 * reads the filter from the URL, `activityFilter`). New since the last visit: the last visit is read once when the tab
 * opens, so the marks stay while the person reads; the latest event is then remembered for the next visit.
 */
export function useAidlcActivity(space: string, id: string, filter: ActivityFilter) {
  const t = useT();
  const { cut, missing, items, error, refetch } = useRunEvents(space, id);
  const seenAtOpen = useSyncExternalStore(noSubscribe, () => seenAtOpenOf(id), () => NOTHING_NEW);
  useEffect(() => () => { opened.delete(id); }, [id]);
  const view = useMemo(() => (items ? activityView(t, items, filter, seenAtOpen) : null), [items, t, filter, seenAtOpen]);
  const lastSeq = view?.lastSeq ?? 0;
  useEffect(() => { if (lastSeq) seenStore().mark(id, lastSeq); }, [id, lastSeq]);
  return {
    view,
    truncated: cut,
    missing,
    isLoading: !items && !error,
    error,
    refetch,
  };
}

/** The pages read after the first: all of them, or the latest ones of a run past the cap. */
export function eventPages(total: number): number[] {
  const pages = Math.ceil(total / 100), from = Math.max(2, pages - ACTIVITY_MAX_PAGES + 2);
  return Array.from({ length: Math.max(0, pages - from + 1) }, (_, i) => from + i);
}

/**
 * The seq from which on every event is here: 0 for a whole log, Infinity while its newest page is not. An older event may
 * have a newer one after it that is not shown.
 */
function wholeFrom(pages: readonly (Page<AidlcEventDto> | undefined)[], numbers: readonly number[]): number {
  let i = pages.length - 1;
  if (!pages[i]) return Infinity;
  while (i > 0 && pages[i - 1] && numbers[i - 1] === numbers[i]! - 1) i--;
  return i === 0 ? 0 : pages[i]!.items[0]?.seq ?? Infinity;
}

/**
 * The pages of a run's events (`eventPages`), shared by the run page, Activity, Files and See the work under the same keys.
 * The first load waits for every page; from then on a page that is not here (a new one still loading, or one that failed)
 * takes nothing away from the others: `missing` says so. Null: nothing to show, not even the first page.
 */
export function useRunEvents(space: string, id: string) {
  const first = useQuery({ queryKey: aidlcEvents(space, id, 1).key, queryFn: () => api<Page<AidlcEventDto>>(aidlcEvents(space, id, 1).url) });
  const total = first.data?.total ?? 0;
  const rest = useQueries({
    queries: eventPages(total).map((page) => {
      const { key, url } = aidlcEvents(space, id, page);
      return { queryKey: key, queryFn: () => api<Page<AidlcEventDto>>(url) };
    }),
  });
  const [shown, setShown] = useState<string | null>(null);
  const settled = first.data != null && rest.every((q) => q.data != null || q.error != null);
  if (settled && shown !== id) setShown(id);
  const here = first.data != null && (settled || shown === id);
  const items = useMemo(() => (here ? [first.data!, ...rest.flatMap((q) => q.data ?? [])].flatMap((p) => p.items) : null), [here, first.data, rest]);
  const gap = rest.filter((q) => q.data == null);
  const missing = !items || !gap.length ? null : gap.some((q) => q.error) ? "failed" as const : "loading" as const;
  return {
    items, missing, wholeFrom: wholeFrom([first.data, ...rest.map((q) => q.data)], [1, ...eventPages(total)]), cut: Math.ceil(total / 100) > ACTIVITY_MAX_PAGES,
    error: first.error ?? rest.find((q) => q.error)?.error ?? null,
    refetch: () => { void first.refetch(); for (const q of rest) void q.refetch(); },
  };
}
