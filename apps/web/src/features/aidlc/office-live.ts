"use client";

import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { useQueries, useQuery } from "@tanstack/react-query";
import type { AidlcActivityDto, AidlcRequestRowDto, AidlcRunPlaceDto } from "@starterkit/shared/contracts/aidlc";
import type { Page } from "@starterkit/shared/contracts/common";
import { progressOf } from "@starterkit/shared/aidlc/qa-progress";
import { turnOf } from "@starterkit/shared/aidlc/run";
import { api, retryUnlessNotFound } from "@/lib/client/api";
import { aidlcActivityOf, aidlcActivityUrl, aidlcRunPlace, aidlcWorkingNow } from "@/lib/shared/queries";
import { useT } from "./i18n/lang";
import { termBlocks } from "./live-activity";
import type { OfficeScene } from "./office-model";
import { atOther, elsewhereMonitors, elsewhereOf, monitorsOf, rackOf, withElsewhere, type AllElsewhere, type OfficeAgent, type Screens } from "./office-monitor";
import type { RunNetwork } from "./run-network";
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
 * left out on the run's own page, whose address says the id. A recorded run has neither.
 */
export function useOfficeScreens(scene: OfficeScene, own: RunNetwork | null, o: { place?: RunPlace; fields?: string | null; ciMax: number | null }): {
  scene: OfficeScene; screens: Screens | null; elsewhere: Partial<Record<OfficeAgent, string>>;
} {
  const t = useT();
  const id = useParams<{ id?: string }>()?.id ?? "", ask = aidlcRunPlace(id), at = !o.place && !!own && !!id;
  const found = useQuery({ queryKey: ask.key, queryFn: () => api<AidlcRunPlaceDto>(ask.url), enabled: at, retry: retryUnlessNotFound, staleTime: Number.POSITIVE_INFINITY });
  const space = o.place?.space ?? (at ? found.data?.spaceId : undefined) ?? "", run = o.place?.id ?? (at ? id : "");
  const turn = own && !own.recorded ? turnOf(own.run) : null;
  const read = useLiveActivity(space, run, turn ?? "", !!turn && !!space && !!run);
  // The browser keeps an agent's newest blocks only; what QA told of a goal stays once seen, as in See the work (adjusted during render).
  const [kept, setKept] = useState<{ run: string; blocks: ReadonlyMap<number, AidlcActivityDto> }>({ run, blocks: NONE });
  const seen = kept.run === run ? kept.blocks : NONE;
  const fresh = turn === "QA" ? read.blocks.filter((b) => !seen.has(b.seq) && progressOf(b.block)) : [];
  if (fresh.length || kept.run !== run) setKept({ run, blocks: new Map([...seen, ...fresh.map((b) => [b.seq, b] as const)]) });

  const list = aidlcWorkingNow(), known = run !== "" || !!own;
  const working = useQuery({ queryKey: list.key, queryFn: () => api<Page<AidlcRequestRowDto>>(list.url), enabled: known, placeholderData: (prev) => prev, refetchInterval: OTHERS_MS });
  const others = useMemo((): AllElsewhere => {
    const all = known ? elsewhereOf(working.data?.items ?? [], run || null) : {};
    return Object.fromEntries(Object.entries(all).filter(([w]) => atOther(scene, w as OfficeAgent)));
  }, [known, working.data, run, scene]);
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
  const { fields, ciMax } = o;
  const screens = useMemo((): Screens | null => (own?.log.length ? {
    desks: Object.fromEntries(DESKS.map((w) => {
      const e = others[w], items = e ? told[DESKS.filter((x) => others[x]).indexOf(w)] ?? [] : [];
      return [w, e ? elsewhereMonitors(t, w, e, termBlocks([...items].sort((a, b) => a.seq - b.seq), e.role)) : monitorsOf(t, w, { run: own.run, log: own.log, blocks, fields })];
    })),
    rack: rackOf(t, own.log, scene.ci, ciMax),
  } : null), [t, own, others, told, blocks, fields, ciMax, scene.ci]);
  const shown = useMemo(() => withElsewhere(scene, others), [scene, others]);
  return { scene: shown, screens, elsewhere: Object.fromEntries(away.map((e) => [e.who, `#${e.number} ${e.title}`])) };
}
