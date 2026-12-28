"use client";

import { useQuery } from "@tanstack/react-query";
import type { AidlcWorkerDto } from "@starterkit/shared/contracts/aidlc";
import { api } from "@/lib/client/api";
import { aidlcWorker } from "@/lib/shared/queries";

/** While the worker is off the question comes back sooner, so the line goes soon after somebody starts it. */
export const workerEvery = (w: AidlcWorkerDto | undefined): number => (w && !w.on ? 10_000 : 30_000);

/**
 * Whether the worker runs. `ask`: keep asking (the line on top of every page does); anyone else reads the same answer. No
 * answer yet, or none to be had, is not "off".
 */
export function useWorker(ask = false) {
  const { key, url } = aidlcWorker();
  const w = useQuery({ queryKey: key, queryFn: () => api<AidlcWorkerDto>(url), refetchInterval: ask ? (q) => workerEvery(q.state.data) : false }).data;
  return { off: w?.on === false, at: w?.at ? Date.parse(w.at) : null };
}
