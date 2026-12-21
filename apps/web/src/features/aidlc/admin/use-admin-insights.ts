"use client";

import { useQuery } from "@tanstack/react-query";
import type { AdminResultsDto, AdminSpendingDto } from "@starterkit/shared/contracts/aidlc-admin";
import { api, retryUnlessNotFound } from "@/lib/client/api";
import type { InsightsState } from "@/lib/shared/admin-insights-state";
import { aidlcAdminResults, aidlcAdminSpending } from "@/lib/shared/queries";

/**
 * The Insights tabs (Q9 Results, Q10 Spending): a new choice keeps the last answer on screen under the busy line
 * (AGENTS §8); a project gone is not retried.
 */
const read = <T,>({ key, url }: { key: readonly unknown[]; url: string }) =>
  ({ queryKey: key, queryFn: () => api<T>(url), retry: retryUnlessNotFound, placeholderData: (prev: T | undefined) => prev });
export const useAdminResults = (st: InsightsState) => useQuery(read<AdminResultsDto>(aidlcAdminResults(st)));
export const useAdminSpending = (st: InsightsState) => useQuery(read<AdminSpendingDto>(aidlcAdminSpending(st)));
