"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import type { SecurityActivityDto, SecurityCheckDto } from "@starterkit/shared/contracts/aidlc-security";
import type { Page } from "@starterkit/shared/contracts/common";
import { api, retryUnlessNotFound } from "@/lib/client/api";
import { aidlcCheck, aidlcCheckActivity, aidlcCheckActivityUrl, AIDLC_KEY } from "@/lib/shared/queries";
import { going } from "./checks-model";

/** A check has no stream of its own: while it goes its page asks for what is new this often, and less while it waits. */
const GOING_MS = 1_500, WAITING_MS = 10_000;
/** One read asks for at most this many pages; the next read goes on after them. */
const PAGES = 10;

export function useCheck(id: string) {
  const { key, url } = aidlcCheck(id);
  return useQuery({
    queryKey: key, queryFn: () => api<SecurityCheckDto>(url), retry: retryUnlessNotFound,
    refetchInterval: (q) => { const s = q.state.data?.state; return s === "running" ? GOING_MS : s === "pending" ? WAITING_MS : false; },
  });
}

/** What happened in the check, in order: the first read takes all there is, the later ones what came after. */
export function useCheckLog(id: string, state: SecurityCheckDto["state"] | undefined) {
  const qc = useQueryClient(), key = aidlcCheckActivity(id);
  const q = useQuery({
    queryKey: key, enabled: !!state && state !== "pending",
    refetchInterval: state === "running" ? GOING_MS : false,
    queryFn: async ({ signal }) => {
      const out = [...(qc.getQueryData<SecurityActivityDto[]>(key) ?? [])];
      for (let n = 0; n < PAGES; n++) {
        const got = await api<Page<SecurityActivityDto>>(aidlcCheckActivityUrl(id, out.at(-1)?.seq ?? 0), { signal });
        out.push(...got.items);
        if (got.total <= got.items.length) break;
      }
      return out;
    },
  });
  // The last lines are written just before the check ends: once it has, they are read one more time, and the lists with them.
  const was = useRef(state);
  useEffect(() => {
    if (was.current && state && was.current !== state && !going({ state })) void qc.invalidateQueries({ queryKey: AIDLC_KEY });
    was.current = state;
  }, [state, qc]);
  return { events: q.data ?? NONE, read: q.data !== undefined, failed: !!q.error && !q.data, retry: () => void q.refetch() };
}
const NONE: SecurityActivityDto[] = [];
