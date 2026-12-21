"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import type { KillSwitchBody } from "@starterkit/shared/contracts/aidlc";
import { api } from "@/lib/client/api";
import { AIDLC_KEY } from "@/lib/shared/queries";

/**
 * The sidebar's kill switch (PRD 0.84): stop or turn on AI in each listed project's space, one call per project, or with
 * `null` the organisation's switch in one call (Q4, the app's Admins); then every AI-DLC read refreshes. Answers how
 * many calls failed. Its own file: the sidebar renders on every signed-in page, so this must not pull the run hooks and
 * their words (localize.ts) into every route's first load (bun run budget).
 */
export function useAidlcKill() {
  const qc = useQueryClient();
  return useCallback(async (spaces: readonly string[] | null, body: KillSwitchBody) => {
    const out = await Promise.allSettled((spaces ?? [""]).map((space) =>
      api(spaces ? `/api/spaces/${encodeURIComponent(space)}/aidlc/project/kill` : "/api/aidlc/kill", { method: "POST", body: JSON.stringify(body) })));
    await qc.invalidateQueries({ queryKey: AIDLC_KEY });
    return { failed: out.filter((r) => r.status === "rejected").length, first: out.find((r) => r.status === "rejected") as PromiseRejectedResult | undefined };
  }, [qc]);
}
