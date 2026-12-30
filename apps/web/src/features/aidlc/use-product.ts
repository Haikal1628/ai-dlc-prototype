import { useQuery } from "@tanstack/react-query";
import type { AidlcProductDto, AidlcRunProductDto } from "@starterkit/shared/contracts/aidlc";
import { api } from "@/lib/client/api";
import { aidlcProduct, aidlcRunProduct } from "@/lib/shared/queries";

/** How often it is read again while a plan is being made, and while a request of its list is under way. */
const PLAN_MS = 10_000, SENT_MS = 30_000;
/** Where a project's product plan stands, and its approved list of requests. */
export function useProduct(space: string, enabled = true) {
  const { key, url } = aidlcProduct(space);
  return useQuery({ queryKey: key, queryFn: () => api<AidlcProductDto>(url), enabled: enabled && !!space,
    refetchInterval: (x) => { const d = x.state.data; return d?.plan && !d.plan.approved ? PLAN_MS : d?.requests?.some((r) => r.sent && !r.sent.done) ? SENT_MS : false; } });
}
/** The words of a plan's documents, read when one is opened. */
export function useRunProduct(space: string, id: string, enabled: boolean) {
  const { key, url } = aidlcRunProduct(space, id);
  return useQuery({ queryKey: key, queryFn: () => api<AidlcRunProductDto>(url), enabled });
}
