"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import type { AidlcProjectDto, KillSwitchBody } from "@starterkit/shared/contracts/aidlc";
import { api } from "@/lib/client/api";
import { AIDLC_KEY } from "@/lib/shared/queries";

/**
 * The sidebar's kill switch (PRD 0.84): stop or turn on AI in each listed project's space, one call per project (the
 * organisation switch does not exist yet, decision 30), then every AI-DLC read refreshes. Answers how many failed.
 * Its own file: the sidebar renders on every signed-in page, so this must not pull the run hooks and their words
 * (localize.ts) into every route's first load (bun run budget).
 */
export function useAidlcKill() {
  const qc = useQueryClient();
  return useCallback(async (spaces: readonly string[], body: KillSwitchBody) => {
    const out = await Promise.allSettled(spaces.map((space) =>
      api<AidlcProjectDto>(`/api/spaces/${encodeURIComponent(space)}/aidlc/project/kill`, { method: "POST", body: JSON.stringify(body) })));
    await qc.invalidateQueries({ queryKey: AIDLC_KEY });
    return { failed: out.filter((r) => r.status === "rejected").length, first: out.find((r) => r.status === "rejected") as PromiseRejectedResult | undefined };
  }, [qc]);
}
