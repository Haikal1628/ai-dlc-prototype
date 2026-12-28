"use client";

import { useMemo } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { AidlcProjectDto, AidlcRunDetailDto } from "@starterkit/shared/contracts/aidlc";
import { api, retryUnlessNotFound } from "@/lib/client/api";
import { aidlcProject, aidlcRun } from "@/lib/shared/queries";
import { useT } from "./i18n/lang";
import { runWords } from "./localize";
import type { FocusRun } from "./office-focus";

/**
 * The run the sidebar's office shows (PRD §12.12.5), under the run page's own keys. Another run's data stays until the
 * next one's is here (`pending`), so the office keeps its scene instead of being built again.
 */
export function useOfficeRun(at: FocusRun | null) {
  const t = useT();
  const run = aidlcRun(at?.spaceId ?? "", at?.runId ?? ""), project = aidlcProject(at?.spaceId ?? "");
  const q = useQuery({ queryKey: run.key, queryFn: () => api<AidlcRunDetailDto>(run.url), enabled: !!at, retry: retryUnlessNotFound, placeholderData: keepPreviousData });
  const p = useQuery({ queryKey: project.key, queryFn: () => api<AidlcProjectDto>(project.url), enabled: !!at, retry: retryUnlessNotFound });
  const data = at ? q.data ?? null : null;
  const words = useMemo(() => (data ? runWords(t, data) : null), [t, data]);
  return { data, words, project: p.data?.name ?? "", pending: !!at && !q.isError && (!q.data || q.isPlaceholderData), failed: !!at && q.isError && !q.data };
}
