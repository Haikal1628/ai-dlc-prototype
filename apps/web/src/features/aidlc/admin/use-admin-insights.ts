"use client";

import { useQuery } from "@tanstack/react-query";
import type { DecisionWeeks } from "@starterkit/shared/aidlc/admin-decisions";
import type { AdminAgentsDto, AdminDecisionDetailDto, AdminDecisionsDto, AdminNetworkDto, AdminPolicyDto, AdminResultsDto, AdminSpendingDto } from "@starterkit/shared/contracts/aidlc-admin";
import { api, retryUnlessNotFound } from "@/lib/client/api";
import type { InsightsState } from "@/lib/shared/admin-insights-state";
import { aidlcAdminAgents, aidlcAdminDecision, aidlcAdminDecisions, aidlcAdminNetwork, aidlcAdminPolicy, aidlcAdminResults, aidlcAdminSpending } from "@/lib/shared/queries";

/**
 * The Insights tabs (Q9 Results, Q10 Spending): a new choice keeps the last answer on screen under the busy line
 * (AGENTS §8); a project gone is not retried.
 */
const read = <T,>({ key, url }: { key: readonly unknown[]; url: string }) =>
  ({ queryKey: key, queryFn: () => api<T>(url), retry: retryUnlessNotFound, placeholderData: (prev: T | undefined) => prev });
export const useAdminResults = (st: InsightsState) => useQuery(read<AdminResultsDto>(aidlcAdminResults(st)));
export const useAdminNetwork = (st: InsightsState) => useQuery(read<AdminNetworkDto>(aidlcAdminNetwork(st)));
export const useAdminSpending = (st: InsightsState) => useQuery(read<AdminSpendingDto>(aidlcAdminSpending(st)));
/** Audit / Run decisions (Q11): the cards, the weeks and who decided most; one decision for the side panel. */
export const useAdminDecisions = (weeks: DecisionWeeks) => useQuery(read<AdminDecisionsDto>(aidlcAdminDecisions(weeks)));
export const useAdminDecision = (id: string) => {
  const { key, url } = aidlcAdminDecision(id);
  return useQuery({ queryKey: key, queryFn: () => api<AdminDecisionDetailDto>(url), retry: retryUnlessNotFound });
};
/** Settings (Q12, Q35, Q36): the organisation's ground rules now, and its AI helpers. */
export const useAdminPolicy = () => useQuery(read<AdminPolicyDto>(aidlcAdminPolicy()));
export const useAdminAgents = () => useQuery(read<AdminAgentsDto>(aidlcAdminAgents()));
