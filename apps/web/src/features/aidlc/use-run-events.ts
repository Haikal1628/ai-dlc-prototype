"use client";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import type { AidlcEventDto } from "@starterkit/shared/contracts/aidlc";
import type { Page } from "@starterkit/shared/contracts/common";
import { api } from "@/lib/client/api";
import { aidlcEvents } from "@/lib/shared/queries";

/**
 * At most this many pages of 100 events are read (1,000 events). A longer run is cut in the middle, and says so: its first
 * page (the request, the path, the agent list) and its latest ones. The API lists events in the order written, so a page
 * already read never changes when new events arrive.
 */
export const ACTIVITY_MAX_PAGES = 10;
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
