"use client";

import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { AidlcHomeDto } from "@starterkit/shared/contracts/aidlc";
import { api } from "@/lib/client/api";
import { AIDLC_KEY, aidlcHome } from "@/lib/shared/queries";

/**
 * Home's data: the AI-DLC bar (in every signed-in page's first load) reads only the projects and the waiting decisions,
 * so it imports this file alone and skips `use-aidlc.ts`, `localize` and the run rules they pull in (budget fix B,
 * decision 33 step 3d). `useAidlcHome` is the same read, so both share one request and one cache entry.
 */
export function useAidlcHomeData(projectId?: string, range: "today" | "7d" | "30d" = "today", part?: string | null) {
  const { key, url } = aidlcHome(projectId, range, part);
  // A new range keeps the last answer on screen under the busy line (AGENTS §8: no skeleton on a filter change).
  return useQuery({ queryKey: key, queryFn: () => api<AidlcHomeDto>(url), placeholderData: (prev) => prev });
}

/** Each read keeps the session alive: a page nobody has touched for this long asks no more, so the idle sign-out still comes. */
const UNTOUCHED_MS = 30 * 60_000;
const TOUCH = ["pointerdown", "pointermove", "wheel", "keydown"] as const;
/**
 * A page whose rows come from many spaces (Home, Decisions, Requests, Projects) has no one stream to follow: its reads, the
 * sidebar's counts with them, are asked again every `seconds` while the page is in view, and at once for someone who comes
 * back to the tab or to a page left untouched. Never offline or under an open dialog or menu (the shell's own refresh rule),
 * so nothing moves there; a panel beside the page, such as Help, is neither.
 */
export function useAidlcReadAgain(seconds: number) {
  const qc = useQueryClient();
  useEffect(() => {
    let last = Date.now(), touched = last;
    const again = () => {
      // Half the time is enough to pass a regular turn, and going back and forth between tabs asks nothing twice.
      if (document.hidden || !navigator.onLine || Date.now() - last < seconds * 500 || Date.now() - touched > UNTOUCHED_MS) return;
      if (document.querySelector('[role="dialog"]:not([aria-modal="false"]), [data-state="open"][role="menu"]')) return;
      last = Date.now();
      void qc.invalidateQueries({ queryKey: AIDLC_KEY }, { cancelRefetch: false });
    };
    const touch = () => { const left = Date.now() - touched > UNTOUCHED_MS; touched = Date.now(); if (left) again(); };
    const back = () => { if (!document.hidden) touched = Date.now(); again(); };
    const id = setInterval(again, seconds * 1000);
    document.addEventListener("visibilitychange", back);
    for (const e of TOUCH) document.addEventListener(e, touch, { passive: true });
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", back); for (const e of TOUCH) document.removeEventListener(e, touch); };
  }, [qc, seconds]);
}
