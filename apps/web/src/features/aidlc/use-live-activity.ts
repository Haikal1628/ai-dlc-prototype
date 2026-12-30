"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { AidlcActivityDto } from "@starterkit/shared/contracts/aidlc";
import type { Page } from "@starterkit/shared/contracts/common";
import { api } from "@/lib/client/api";
import { aidlcActivityOf, aidlcActivityUrl } from "@/lib/shared/queries";
import { readActivity, readUntilQuiet } from "./live-activity";

/** Frames per space while the page is open: a read the stream overtook reads again (`readUntilQuiet`). */
const ticks = new Map<string, number>();
export const bumpActivity = (space: string) => { ticks.set(space, (ticks.get(space) ?? 0) + 1); };

/**
 * One agent's live activity for the Terminal (design ruling, 23 Dec 2026; review fixes the same day): the space's run
 * stream says when blocks were added (`activity` frame, `use-aidlc.ts`, which refreshes without cancelling a read under
 * way), the first read takes the newest blocks, later ones only what came after. Read only while `on` (the work sheet
 * is open on an agent). Empty for a run with none (older than a week, or recorded): the Terminal then shows the run
 * log's commands, as before.
 */
export function useLiveActivity(space: string, id: string, actor: string, on: boolean) {
  const qc = useQueryClient();
  const key = aidlcActivityOf(space, id, actor);
  const q = useQuery({
    queryKey: key,
    enabled: on,
    queryFn: ({ signal }) => readUntilQuiet(
      () => readActivity(qc.getQueryData<AidlcActivityDto[]>(key) ?? [], (ask) => api<Page<AidlcActivityDto>>(aidlcActivityUrl(space, id, actor, ask), { signal })),
      () => ticks.get(space) ?? 0,
    ),
  });
  return { blocks: q.data ?? [], /** The first read is in: what it held was there before. */ read: q.data !== undefined, error: q.error, retry: () => { void q.refetch(); } };
}
