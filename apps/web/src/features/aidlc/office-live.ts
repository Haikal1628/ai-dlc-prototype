"use client";

import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { useQueries, useQuery } from "@tanstack/react-query";
import type { AidlcActivityDto, AidlcRequestRowDto, AidlcRunDetailDto, AidlcRunPlaceDto } from "@starterkit/shared/contracts/aidlc";
import type { Page } from "@starterkit/shared/contracts/common";
import { progressOf } from "@starterkit/shared/aidlc/qa-progress";
import { turnOf } from "@starterkit/shared/aidlc/run";
import { api, retryUnlessNotFound } from "@/lib/client/api";
import { aidlcActivityOf, aidlcActivityUrl, aidlcRun, aidlcRunPlace, aidlcWorkingNow } from "@/lib/shared/queries";
import { useT } from "./i18n/lang";
import { termBlocks } from "./live-activity";
import type { OfficeScene } from "./office-model";
import { atOther, elsewhereMonitors, elsewhereOf, monitorsOf, rackOf, withElsewhere, type AllElsewhere, type OfficeAgent, type Screens } from "./office-monitor";
import { releaseNow } from "./office-story";
import type { RunNetwork } from "./run-network";
import { liveEvery } from "./use-aidlc";
import { useLiveActivity } from "./use-live-activity";

const itemsOf = (all: readonly { data?: Page<AidlcActivityDto> }[]) => all.map((q) => q.data?.items ?? []);

/** Where the run on screen lives. */
export interface RunPlace { space: string; id: string }

const NONE: ReadonlyMap<number, AidlcActivityDto> = new Map();
/** The other runs are read again this often: their projects' streams are not open here. */
const OTHERS_MS = 15_000;
const DESKS: readonly OfficeAgent[] = ["planner", "architect", "designer", "builder", "security", "qa"];

/**
 * What is live in the 3D office (PRD §12.12.7a): the activity of the agent at work on the run on screen, as See the work
 * reads it, and who of the others works on another request now, with what they do there. `place`: the run's space and id;
 * left out on the run's own page, whose address says the id. A recorded run has neither. `release`: once live, how that
 * version is doing now, read as the run page's "In production" reads it.
 */
export function useOfficeScreens(scene: OfficeScene, own: RunNetwork | null, o: { place?: RunPlace; workerOff: boolean; /** No run is on screen: whoever works on another one still shows it. */ resting?: boolean; /** A scene of a replay: nothing of now belongs in it, neither live activity, nor other requests, nor how the live version is doing. */ past?: boolean; fields?: string | null; ciMax: number | null }): {
  scene: OfficeScene; screens: Screens | null; elsewhere: Partial<Record<OfficeAgent, string>>; release: { key: string; text: string } | null;
} {
  const t = useT();
  const id = useParams<{ id?: string }>()?.id ?? "", ask = aidlcRunPlace(id), at = !o.place && !!own && !!id;
  const found = useQuery({ queryKey: ask.key, queryFn: () => api<AidlcRunPlaceDto>(ask.url), enabled: at, retry: retryUnlessNotFound, staleTime: Number.POSITIVE_INFINITY });
  const space = o.place?.space ?? (at ? found.data?.spaceId : undefined) ?? "", run = o.place?.id ?? (at ? id : "");
  const turn = own && !own.recorded && !o.past && !scene.held ? turnOf(own.run) : null;
  const read = useLiveActivity(space, run, turn ?? "", !!turn && !!space && !!run);
  // The browser keeps an agent's newest blocks only; what QA told of a goal stays once seen, as in See the work (adjusted during render).
  const [kept, setKept] = useState<{ run: string; blocks: ReadonlyMap<number, AidlcActivityDto> }>({ run, blocks: NONE });
  const seen = kept.run === run ? kept.blocks : NONE;
  const fresh = turn === "QA" ? read.blocks.filter((b) => !seen.has(b.seq) && progressOf(b.block)) : [];
  if (fresh.length || kept.run !== run) setKept({ run, blocks: new Map([...seen, ...fresh.map((b) => [b.seq, b] as const)]) });

  const detail = aidlcRun(space, run);
  const version = useQuery({ queryKey: detail.key, queryFn: () => api<AidlcRunDetailDto>(detail.url), enabled: scene.release === "live" && !o.past && !!own && !own.recorded && !!space && !!run, retry: retryUnlessNotFound,
    refetchInterval: (x) => { const d = x.state.data; return d?.liveCheck === undefined ? false : liveEvery(d.liveOff, d.liveCheck); } });

  const { workerOff, fields, ciMax } = o;
  const list = aidlcWorkingNow(), known = !o.past && (run !== "" || !!own || !!o.resting);
  const working = useQuery({ queryKey: list.key, queryFn: () => api<Page<AidlcRequestRowDto>>(list.url), enabled: known, placeholderData: (prev) => prev, refetchInterval: OTHERS_MS });
  const others = useMemo((): AllElsewhere => {
    const all = known && !workerOff ? elsewhereOf(working.data?.items ?? [], run || null) : {};
    return Object.fromEntries(Object.entries(all).filter(([w]) => atOther(scene, w as OfficeAgent)));
  }, [known, workerOff, working.data, run, scene]);
  const away = DESKS.flatMap((w) => (others[w] ? [{ who: w, ...others[w] }] : []));
  const told = useQueries({ queries: away.map((e) => ({
    queryKey: [...aidlcActivityOf(e.spaceId, e.runId, e.role), "office"],
    queryFn: () => api<Page<AidlcActivityDto>>(aidlcActivityUrl(e.spaceId, e.runId, e.role, { page: 1, newest: true })),
    refetchInterval: OTHERS_MS,
  })), combine: itemsOf });

  const blocks = useMemo(() => {
    const all = new Map(seen);
    for (const b of read.blocks) all.set(b.seq, b);
    return turn ? termBlocks([...all.values()].sort((a, b) => a.seq - b.seq), turn) : [];
  }, [seen, read.blocks, turn]);
  const screens = useMemo((): Screens | null => (own?.log.length || away.length ? {
    desks: Object.fromEntries(DESKS.map((w) => {
      const e = others[w], items = e ? told[DESKS.filter((x) => others[x]).indexOf(w)] ?? [] : [];
      return [w, e ? elsewhereMonitors(t, w, e, termBlocks([...items].sort((a, b) => a.seq - b.seq), e.role)) : own?.log.length ? monitorsOf(t, w, { run: own.run, log: own.log, blocks, fields, held: !!scene.held }) : null];
    })),
    rack: own?.log.length ? rackOf(t, own.log, scene.ci, ciMax) : null,
  } : null), [t, own, others, away.length, told, blocks, fields, ciMax, scene.ci, scene.held]);
  const live = scene.release === "live" && !o.past ? releaseNow(t, version.data, version.dataUpdatedAt) : null, { lamp, key, text } = live ?? { lamp: scene.release, key: "", text: "" };
  // One object for as long as it says the same: the scene is drawn again only for another one.
  const release = useMemo(() => (key ? { key, text } : null), [key, text]);
  const shown = useMemo(() => withElsewhere(lamp === scene.release ? scene : { ...scene, release: lamp }, others), [scene, others, lamp]);
  return { scene: shown, release, screens, elsewhere: Object.fromEntries(away.map((e) => [e.who, `#${e.number} ${e.title}`])) };
}
