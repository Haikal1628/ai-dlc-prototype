"use client";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { AidlcEventDto } from "@starterkit/shared/contracts/aidlc";
import type { Page } from "@starterkit/shared/contracts/common";
import { api } from "@/lib/client/api";
import { aidlcEvents } from "@/lib/shared/queries";
import { activityView, createSeenStore, type ActivityFilter } from "./activity";
import { useT } from "./i18n/lang";

/** At most this many pages of 100 events are read for the Activity tab (1,000 events); past that the view says it was cut. */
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
  const { first, rest, total, loaded, items } = useRunEvents(space, id);
  const seenAtOpen = useSyncExternalStore(noSubscribe, () => seenAtOpenOf(id), () => NOTHING_NEW);
  useEffect(() => () => { opened.delete(id); }, [id]);
  const view = useMemo(() => (items ? activityView(t, items, filter, seenAtOpen) : null), [items, t, filter, seenAtOpen]);
  const lastSeq = view?.lastSeq ?? 0;
  useEffect(() => { if (lastSeq) seenStore().mark(id, lastSeq); }, [id, lastSeq]);
  return {
    view,
    truncated: Math.ceil(total / 100) > ACTIVITY_MAX_PAGES,
    isLoading: !loaded && !first.error && !rest.some((q) => q.error),
    error: first.error ?? rest.find((q) => q.error)?.error ?? null,
    refetch: () => { void first.refetch(); for (const q of rest) void q.refetch(); },
  };
}

/** Every page of a run's events (at most ACTIVITY_MAX_PAGES), shared by Activity and See the work under the same keys. */
export function useRunEvents(space: string, id: string) {
  const first = useQuery({ queryKey: aidlcEvents(space, id, 1).key, queryFn: () => api<Page<AidlcEventDto>>(aidlcEvents(space, id, 1).url) });
  const total = first.data?.total ?? 0;
  const pages = Math.min(ACTIVITY_MAX_PAGES, Math.ceil(total / 100));
  const rest = useQueries({
    queries: Array.from({ length: Math.max(0, pages - 1) }, (_, i) => {
      const { key, url } = aidlcEvents(space, id, i + 2);
      return { queryKey: key, queryFn: () => api<Page<AidlcEventDto>>(url) };
    }),
  });
  const loaded = first.data != null && rest.every((q) => q.data != null);
  const items = useMemo(() => (loaded ? [first.data!, ...rest.map((q) => q.data!)].flatMap((p) => p.items) : null), [loaded, first.data, rest]);
  return { first, rest, total, loaded, items };
}
