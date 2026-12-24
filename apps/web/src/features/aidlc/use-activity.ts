"use client";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { activityView, createSeenStore, type ActivityFilter } from "./activity";
import { useT } from "./i18n/lang";
import { useRunEvents } from "./use-run-events";

export { ACTIVITY_MAX_PAGES, eventPages, useRunEvents } from "./use-run-events";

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
