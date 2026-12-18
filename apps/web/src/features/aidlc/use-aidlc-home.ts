"use client";

import { useQuery } from "@tanstack/react-query";
import type { AidlcHomeDto } from "@starterkit/shared/contracts/aidlc";
import { api } from "@/lib/client/api";
import { aidlcHome } from "@/lib/shared/queries";

/**
 * Home's data without its words: the AI-DLC bar (in every signed-in page's first load) reads only the projects and the
 * waiting decisions, so it skips `localize` and the run rules it pulls in (budget fix B, decision 33 step 3d). Same key
 * as `useAidlcHome`, so both share one request and one cache entry.
 */
export function useAidlcHomeData(projectId?: string, range: "today" | "7d" | "30d" = "today", part?: string | null) {
  const { key, url } = aidlcHome(projectId, range, part);
  // A new range keeps the last answer on screen under the busy line (AGENTS §8: no skeleton on a filter change).
  return useQuery({ queryKey: key, queryFn: () => api<AidlcHomeDto>(url), placeholderData: (prev) => prev });
}
