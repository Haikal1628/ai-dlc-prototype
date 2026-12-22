"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import type { AidlcHomeDto, KillSwitchBody } from "@starterkit/shared/contracts/aidlc";
import { ApiError, api } from "@/lib/client/api";
import { AIDLC_KEY, aidlcHome } from "@/lib/shared/queries";

/**
 * A call that did not do its work: its space ("" for the organisation's switch), the server's reason when it gave one,
 * and whether that is certain (refused, or Home read afterwards still shows the old state) or only a lost answer.
 */
export interface KillMiss { space: string; reason: string | null; sure: boolean }

/**
 * The sidebar's kill switch (PRD 0.84): stop or turn on AI in each listed project's space, one call per project, or with
 * `null` the organisation's switch in one call (Q4, the app's Admins); then every AI-DLC read refreshes. A failed call may
 * still have worked (a timeout, a dropped connection), so after any failure Home is read again and only what it shows
 * unchanged is answered as missed. Its own file: the sidebar renders on every signed-in page, so this must not pull the
 * run hooks and their words (localize.ts) into every route's first load (bun run budget).
 */
export function useAidlcKill() {
  const qc = useQueryClient();
  return useCallback(async (spaces: readonly string[] | null, body: KillSwitchBody): Promise<KillMiss[]> => {
    const targets = spaces ?? [""];
    const out = await Promise.allSettled(targets.map((space) =>
      api(spaces ? `/api/spaces/${encodeURIComponent(space)}/aidlc/project/kill` : "/api/aidlc/kill", { method: "POST", body: JSON.stringify(body) })));
    await qc.invalidateQueries({ queryKey: AIDLC_KEY });
    const failed = targets.flatMap((space, i) => { const r = out[i]!; return r.status === "rejected" ? [{ space, error: r.reason as unknown }] : []; });
    if (!failed.length) return [];
    const { key, url } = aidlcHome();
    const home = await qc.fetchQuery({ queryKey: key, queryFn: () => api<AidlcHomeDto>(url), staleTime: 0 }).catch(() => null);
    const isOn = (space: string) => (spaces ? !!home?.projects.find((p) => p.spaceId === space)?.kill : !!home?.orgKill.on);
    return failed.filter((f) => !home || isOn(f.space) !== body.on).map(({ space, error }) => {
      const answered = error instanceof ApiError;
      return { space, reason: answered && error.code !== "error" ? error.message : null, sure: !!home || (answered && error.status < 500) };
    });
  }, [qc]);
}
