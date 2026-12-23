"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { AidlcActivityDto } from "@starterkit/shared/contracts/aidlc";
import type { Page } from "@starterkit/shared/contracts/common";
import { api } from "@/lib/client/api";
import { aidlcActivityKey, aidlcActivityUrl } from "@/lib/shared/queries";
import { lastSeqOf, LIVE_PAGES_PER_READ, mergeBlocks } from "./live-activity";

/**
 * A run's live activity for the Terminal (design ruling, 23 Dec 2026): the space's run stream says when blocks were added
 * (`activity` frame, `use-aidlc.ts`), and each read asks only for the blocks after the last one kept. Read only while
 * `on` (the work sheet is open on an agent). Empty for a run with none (older than a week, or recorded): the Terminal
 * then shows the run log's commands, as before.
 */
export function useLiveActivity(space: string, id: string, on: boolean) {
  const qc = useQueryClient();
  const key = aidlcActivityKey(space, id);
  const q = useQuery({
    queryKey: key,
    enabled: on,
    queryFn: async () => {
      let kept = qc.getQueryData<AidlcActivityDto[]>(key) ?? [];
      const after = lastSeqOf(kept);
      for (let page = 1; page <= LIVE_PAGES_PER_READ; page++) {
        const got = await api<Page<AidlcActivityDto>>(aidlcActivityUrl(space, id, after, page));
        kept = mergeBlocks(kept, got.items);
        if (page * got.pageSize >= got.total) break;
      }
      return kept;
    },
  });
  return { blocks: q.data ?? [], error: q.error };
}
