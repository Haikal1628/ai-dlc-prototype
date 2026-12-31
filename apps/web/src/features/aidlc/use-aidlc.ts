"use client";
import { bumpActivity } from "./use-live-activity";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AidlcPartsDto, MatchPartDto, PlacePartDto, SavePartsBody, SuggestPartsDto } from "@starterkit/shared/contracts/aidlc";
import type { AidlcAwayBody, AidlcAwayDto, AidlcMemberPermissionsBody, AidlcMemberPermissionsDto, AidlcDecisionBody, AidlcDecisionPage, AidlcEventDto, AidlcProjectDto, AidlcProjectPlaceDto, AidlcRequestRowDto, AidlcReviewBody, AidlcRunDetailDto, AidlcRunPlaceDto, SubmitAidlcRunBody } from "@starterkit/shared/contracts/aidlc";
import type { SpaceMemberDto } from "@starterkit/shared/contracts/spaces";
import type { Page } from "@starterkit/shared/contracts/common";
import { LIVE_LOOK_MS, liveMoving } from "@starterkit/shared/aidlc/live-check";
import { api, retryUnlessNotFound } from "@/lib/client/api";
import { AIDLC_KEY, aidlcActivityKey, aidlcMemberPermissions, aidlcPartMatch, aidlcParts, aidlcAway, aidlcBoardColumn, aidlcOpenRequests, aidlcEvents, aidlcProject, aidlcProjectPlace, aidlcRun, aidlcRunPlace, aidlcWaitingForMe, spaceMemberFaces } from "@/lib/shared/queries";
import { useT } from "./i18n/lang";
import { connectAidlcRuns } from "./live-runs";
import { errorWords, runWords, type Words } from "./localize";
import { useAidlcHomeData } from "./use-aidlc-home";

/**
 * The AI-DLC data hooks (W1): every single read the pages make (the runs list is a table screen: `useTableQuery` with
 * `AIDLC_RUNS`, beside its saved views and column chooser), under the aidlc module's keys (`lib/shared/queries.ts`), and the
 * two actions. What the page derives from codes comes worded in the viewer's language (content-language ruling (a)).
 */
export { AIDLC_KEY };

/** Home: decisions the caller may take now, the tiles and their projects, across the caller's spaces. */
export function useAidlcHome(projectId?: string, range: "today" | "7d" | "30d" = "today", part?: string | null) {
  return useAidlcHomeData(projectId, range, part);
}

export function useAidlcProject(space: string) {
  const { key, url } = aidlcProject(space);
  return useQuery({ queryKey: key, queryFn: () => api<AidlcProjectDto>(url), enabled: !!space, retry: retryUnlessNotFound, refetchInterval: (x) => { const a = x.state.data?.liveApp; return a ? liveEvery(a.off, a.check) : false; } });
}
/**
 * The live version's state changes without a change of a request, which is all the stream tells of: asked soon after a person
 * turned it off or on, and often while it waits for a deploy key, since the worker starts it seconds after that is filled in.
 */
export const liveEvery = (...at: Parameters<typeof liveMoving>) => (liveMoving(...at) ? LIVE_LOOK_MS / 10 : at[1]?.why === "key" ? LIVE_LOOK_MS / 3 : LIVE_LOOK_MS * 2);

/** Turn the project's live app off, with a reason, or on again (PRD 8.6); every AI-DLC read is then asked again. */
export function useLiveSwitch(space: string) {
  const qc = useQueryClient();
  return useCallback(async (on: boolean, reason = "") => {
    await api<AidlcProjectDto>(`/api/spaces/${encodeURIComponent(space)}/aidlc/project/live`, { method: "POST", body: JSON.stringify(on ? { on } : { on, reason }) });
    await qc.invalidateQueries({ queryKey: AIDLC_KEY });
  }, [qc, space]);
}

/** Where a project lives (its space), for the project page's address (PRD 12.4). A 404 is final. */
export function useAidlcProjectPlace(id: string) {
  const { key, url } = aidlcProjectPlace(id);
  return useQuery({ queryKey: key, queryFn: () => api<AidlcProjectPlaceDto>(url), retry: retryUnlessNotFound, staleTime: Infinity });
}

/** One board column's page of runs (PRD 12.4: the board of a project); paging keeps the cards shown meanwhile. */
export function useAidlcBoardColumn(projectId: string, stages: readonly string[], page: number) {
  const { key, url } = aidlcBoardColumn(projectId, stages, page);
  return useQuery({ queryKey: key, queryFn: () => api<Page<AidlcRequestRowDto>>(url), placeholderData: (prev) => prev });
}

/** The project's requests not finished yet, for "Working side by side" (Q53). */
export function useAidlcOpenRequests(projectId: string) {
  const { key, url } = aidlcOpenRequests(projectId);
  return useQuery({ queryKey: key, queryFn: () => api<Page<AidlcRequestRowDto>>(url), placeholderData: (prev) => prev });
}

/** The first 15 members of the project's space by name, with the total: the faces in the project's header. */
export function useAidlcMemberFaces(space: string) {
  const { key, url } = spaceMemberFaces(space);
  // No space yet (New request before a project is picked): nothing to ask.
  return useQuery({ queryKey: key, queryFn: () => api<Page<SpaceMemberDto>>(url), enabled: !!space });
}

/** The project's away periods not over yet, 15 a page (PRD 4.4); paging keeps the rows shown meanwhile. */
export function useAidlcAway(space: string, page: number) {
  const { key, url } = aidlcAway(space, page);
  return useQuery({ queryKey: key, queryFn: () => api<Page<AidlcAwayDto>>(url), placeholderData: (prev) => prev });
}

/** Mark oneself away and end one's own period; each refreshes every AI-DLC read (who may decide changes with it). */
export function useAidlcAwayActions(space: string) {
  const qc = useQueryClient();
  const root = `/api/spaces/${encodeURIComponent(space)}/aidlc/away` as const;
  const mark = useCallback(async (body: AidlcAwayBody) => {
    await api<AidlcAwayDto>(root, { method: "POST", body: JSON.stringify(body) });
    await qc.invalidateQueries({ queryKey: AIDLC_KEY });
  }, [qc, root]);
  const end = useCallback(async (id: string) => {
    await api<AidlcAwayDto>(`/api/spaces/${encodeURIComponent(space)}/aidlc/away/${encodeURIComponent(id)}/end`, { method: "POST" });
    await qc.invalidateQueries({ queryKey: AIDLC_KEY });
  }, [qc, space]);
  return { mark, end };
}

/** A project's Members and their two permissions (PRD 1.18): every project member reads them; the first 100 found. */
export function useAidlcMemberPermissions(space: string, q = "") {
  const { key, url } = aidlcMemberPermissions(space, q);
  return useQuery({ queryKey: key, queryFn: () => api<Page<AidlcMemberPermissionsDto>>(url), enabled: !!space,
    // A new search keeps the rows shown meanwhile (a permission is the person's, whatever the search); another project never.
    placeholderData: (prev, last) => (last?.queryKey[2] === space ? prev : undefined) });
}

/** Change a Member's two permissions (PRD 1.18; a Product Owner or the app Admin); then every AI-DLC read again (Home's canRequest). */
export function useSetMemberPermissions(space: string) {
  const qc = useQueryClient();
  return useCallback(async (userId: string, body: AidlcMemberPermissionsBody) => {
    const out = await api<AidlcMemberPermissionsDto>(`/api/spaces/${encodeURIComponent(space)}/aidlc/member-permissions/${encodeURIComponent(userId)}`, { method: "PATCH", body: JSON.stringify(body) });
    await qc.invalidateQueries({ queryKey: AIDLC_KEY });
    return out;
  }, [qc, space]);
}

/** A project's parts (PRD 0.85): the Parts tab. Every member reads them. */
export function useAidlcParts(space: string) {
  const { key, url } = aidlcParts(space);
  return useQuery({ queryKey: key, queryFn: () => api<AidlcPartsDto>(url), enabled: !!space, retry: retryUnlessNotFound });
}

/** The part read from a request's words, for New request's check step; read only, though the API takes it as a POST. */
/** `part`: the part the requester chose ("Change part"), or "app"; null reads it from the words. The last answer stays while another part is asked. */
export function useAidlcPartMatch(space: string, text: string, part: string | null, enabled: boolean) {
  const { key, url } = aidlcPartMatch(space, text, part);
  return useQuery({ queryKey: key, queryFn: () => api<MatchPartDto>(url, { method: "POST", body: JSON.stringify({ text, ...(part ? { part } : {}) }) }), enabled: enabled && !!space && !!text, staleTime: 5_000, placeholderData: (old, q) => (q?.queryKey.includes(space) ? old : undefined) });
}

/** The parts actions (PRD 0.85): suggest, place a new part, save the list, try the repository write again. */
export function useAidlcPartsActions(space: string) {
  const qc = useQueryClient();
  const root = `/api/spaces/${encodeURIComponent(space)}/aidlc/parts`;
  const post = <T>(url: string, body?: unknown) => api<T>(url, { method: "POST", ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const done = useCallback(async (dto: AidlcPartsDto) => {
    qc.setQueryData(aidlcParts(space).key, dto);
    await qc.invalidateQueries({ queryKey: AIDLC_KEY });
    return dto;
  }, [qc, space]);
  return useMemo(() => ({
    suggest: (description: string, again: boolean) => post<SuggestPartsDto>(`${root}/suggest`, { description, again }),
    place: (sentence: string) => post<PlacePartDto>(`${root}/place`, { sentence }),
    save: async (parts: SavePartsBody["parts"]) => done(await api<AidlcPartsDto>(root, { method: "PUT", body: JSON.stringify({ parts }) })),
    retry: async () => done(await post<AidlcPartsDto>(`${root}/write`)),
  }), [root, done]);
}

/** Where a run lives (its space), for the run page's address (PRD 12.4). A 404 is final: unknown, or not the caller's to see. */
export function useAidlcRunPlace(id: string) {
  const { key, url } = aidlcRunPlace(id);
  return useQuery({ queryKey: key, queryFn: () => api<AidlcRunPlaceDto>(url), retry: retryUnlessNotFound, staleTime: Infinity });
}

/** One run, with its L1 line, failure card and each gate's block in the viewer's language. A 404 is final. */
/** Q21: the decisions waiting for the viewer, soonest due first (prefetched with the run page). */
export function useAidlcWaitingForMe() {
  const { key, url } = aidlcWaitingForMe();
  return useQuery({ queryKey: key, queryFn: () => api<AidlcDecisionPage>(url) });
}

/** While a push is under way its outcome is asked for too, so the page never stays behind when its live updates are cut off. */
const PUSH_LOOK_MS = 3_000;
export function useAidlcRun(space: string, id: string) {
  const t = useT();
  const { key, url } = aidlcRun(space, id);
  const q = useQuery({ queryKey: key, queryFn: () => api<AidlcRunDetailDto>(url), retry: retryUnlessNotFound, refetchInterval: (x) => { const d = x.state.data; return d?.pushing ? PUSH_LOOK_MS : d?.liveCheck === undefined ? false : liveEvery(d.liveOff, d.liveCheck); } });
  const words = useMemo(() => (q.data ? runWords(t, q.data) : null), [t, q.data]);
  return { ...q, words };
}

/**
 * Follows one space's runs while the page is open (PRD 12.11: See the work updates on its own): each changed run the
 * stream names refreshes the AI-DLC reads on screen, through their normal permission-checked GETs.
 */
export function useAidlcLive(space: string) {
  const qc = useQueryClient();
  // Q5: while the stream is broken, when it tries again ("Live updates paused" with a countdown); null while live.
  const [retryAt, setRetryAt] = useState<number | null>(null);
  // Live activity refreshes without cancelling a read under way (review, 23 Dec 2026): frames come about twice a second
  // per working run, and a read cancelled on each would never finish; a frame that overtook a read is read again.
  useEffect(() => {
    const activity = (queryKey: readonly unknown[]) => { bumpActivity(space); void qc.invalidateQueries({ queryKey }, { cancelRefetch: false }); };
    return connectAidlcRuns(space, () => {
      void qc.invalidateQueries({ queryKey: AIDLC_KEY, predicate: (x) => x.queryKey[1] !== "activity" });
      activity([...AIDLC_KEY, "activity", space]);
    }, setRetryAt, (id) => activity(aidlcActivityKey(space, id)));
  }, [qc, space]);
  return retryAt;
}

/** A run's events in log order, 100 a page. */
export function useAidlcEvents(space: string, id: string, page = 1) {
  const { key, url } = aidlcEvents(space, id, page);
  return useQuery({ queryKey: key, queryFn: () => api<Page<AidlcEventDto>>(url) });
}

/**
 * Decide on a run and submit a request. A second press while one runs is ignored. Success keeps the answer as the run and
 * refreshes every AI-DLC read (Home's tiles and lists included); a refusal is worded in the viewer's language with the
 * server's English kept, and the run is read again, so its `viewer.blocked` says exactly why.
 */
export function useAidlcActions(space: string) {
  const t = useT();
  const qc = useQueryClient();
  const running = useRef(false);
  const [busy, setBusy] = useState<"decide" | "submit" | "path" | "stop" | "reopen" | "releaseAgain" | "tryAgain" | "review" | null>(null);
  const [problem, setProblem] = useState<Words | null>(null);
  const run = useCallback(async <R,>(kind: "decide" | "submit" | "path" | "stop" | "reopen" | "releaseAgain" | "tryAgain" | "review", call: () => Promise<R>, after: (r: R) => void, onFail: () => Promise<void>): Promise<R | false> => {
    if (running.current) return false;
    running.current = true;
    setBusy(kind); setProblem(null);
    try {
      const r = await call();
      after(r);
      await qc.invalidateQueries({ queryKey: AIDLC_KEY });
      return r;
    } catch (e) {
      setProblem(errorWords(t, e));
      await onFail();
      return false;
    } finally { running.current = false; setBusy(null); }
  }, [qc, t]);

  const decide = useCallback((id: string, body: AidlcDecisionBody) => {
    const { key } = aidlcRun(space, id);
    const url = `/api/spaces/${encodeURIComponent(space)}/aidlc/runs/${encodeURIComponent(id)}/decisions` as const;
    return run("decide", () => api<AidlcRunDetailDto>(url, { method: "POST", body: JSON.stringify(body) }),
      (r) => qc.setQueryData(key, r), () => qc.invalidateQueries({ queryKey: key }));
  }, [qc, run, space]);
  // Q20: an Owner moves a light run up to the full path (Planner, then G1); the route checks the rule again.
  const moveFull = useCallback((id: string, reason: string) => {
    const { key } = aidlcRun(space, id);
    const url = `/api/spaces/${encodeURIComponent(space)}/aidlc/runs/${encodeURIComponent(id)}/path` as const;
    return run("path", () => api<AidlcRunDetailDto>(url, { method: "POST", body: JSON.stringify({ to: "full", reason }) }),
      (r) => qc.setQueryData(key, r), () => qc.invalidateQueries({ queryKey: key }));
  }, [qc, run, space]);
  // PRD 1.34: stops this one request, paused where it is; the route checks who may again.
  const stop = useCallback((id: string, reason: string) => {
    const { key } = aidlcRun(space, id);
    const url = `/api/spaces/${encodeURIComponent(space)}/aidlc/runs/${encodeURIComponent(id)}/stop` as const;
    return run("stop", () => api<AidlcRunDetailDto>(url, { method: "POST", body: JSON.stringify({ reason }) }),
      (r) => qc.setQueryData(key, r), () => qc.invalidateQueries({ queryKey: key }));
  }, [qc, run, space]);
  // PRD 1.38: opens a closed request again, paused where it was closed; the route checks who may again.
  const reopen = useCallback((id: string, reason: string) => {
    const { key } = aidlcRun(space, id);
    const url = `/api/spaces/${encodeURIComponent(space)}/aidlc/runs/${encodeURIComponent(id)}/reopen` as const;
    return run("reopen", () => api<AidlcRunDetailDto>(url, { method: "POST", body: JSON.stringify({ reason }) }),
      (r) => qc.setQueryData(key, r), () => qc.invalidateQueries({ queryKey: key }));
  }, [qc, run, space]);
  // PRD 19.6 R-3: the version in main goes to the test server and waits for the release approval again; the route checks who may again.
  const releaseAgain = useCallback((id: string, reason: string) => {
    const { key } = aidlcRun(space, id);
    const url = `/api/spaces/${encodeURIComponent(space)}/aidlc/runs/${encodeURIComponent(id)}/release-again` as const;
    return run("releaseAgain", () => api<AidlcRunDetailDto>(url, { method: "POST", body: JSON.stringify({ reason }) }),
      (r) => qc.setQueryData(key, r), () => qc.invalidateQueries({ queryKey: key }));
  }, [qc, run, space]);
  // The automatic checks once more on an app nobody had built or tried; the route checks who may again.
  const tryAgain = useCallback((id: string, reason: string) => {
    const { key } = aidlcRun(space, id);
    const url = `/api/spaces/${encodeURIComponent(space)}/aidlc/runs/${encodeURIComponent(id)}/try-again` as const;
    return run("tryAgain", () => api<AidlcRunDetailDto>(url, { method: "POST", body: JSON.stringify({ reason }) }),
      (r) => qc.setQueryData(key, r), () => qc.invalidateQueries({ queryKey: key }));
  }, [qc, run, space]);
  // PRD 11.1: a person's check of QA's result; the route checks the seat and the verdict again.
  const review = useCallback((id: string, body: AidlcReviewBody) => {
    const { key } = aidlcRun(space, id);
    const url = `/api/spaces/${encodeURIComponent(space)}/aidlc/runs/${encodeURIComponent(id)}/review` as const;
    return run("review", () => api<AidlcRunDetailDto>(url, { method: "POST", body: JSON.stringify(body) }),
      (r) => qc.setQueryData(key, r), () => qc.invalidateQueries({ queryKey: key }));
  }, [qc, run, space]);
  const submit = useCallback((body: SubmitAidlcRunBody) =>
    run("submit", () => api<AidlcRunDetailDto>(`/api/spaces/${encodeURIComponent(space)}/aidlc/runs`, { method: "POST", body: JSON.stringify(body) }),
      (r) => qc.setQueryData(aidlcRun(space, r.id).key, r), async () => {}), [qc, run, space]);
  return { decide, moveFull, stop, reopen, releaseAgain, tryAgain, review, submit, busy, problem, clearProblem: () => setProblem(null) };
}
