"use client";

import { useQuery } from "@tanstack/react-query";
import type { AdminResultsDto } from "@starterkit/shared/contracts/aidlc-admin";
import { api, retryUnlessNotFound } from "@/lib/client/api";
import type { AdminResultsState } from "@/lib/shared/admin-results-state";
import { aidlcAdminResults } from "@/lib/shared/queries";

/** Insights / Results (Q9): a new filter keeps the last answer on screen under the busy line (AGENTS §8); a project gone is not retried. */
export function useAdminResults(st: AdminResultsState) {
  const { key, url } = aidlcAdminResults(st);
  return useQuery({ queryKey: key, queryFn: () => api<AdminResultsDto>(url), retry: retryUnlessNotFound, placeholderData: (prev) => prev });
}
