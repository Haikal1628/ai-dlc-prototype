"use client";

import Link from "next/link";
import type { AidlcRequestRowDto } from "@starterkit/shared/contracts/aidlc";
import { InteractiveCard, Notice, Panel } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { DOT_FILL } from "./dot-tone";
import { useT } from "./i18n/lang";
import { turnWords, whereWords } from "./plain-words";
import { runHref } from "./project-runs";
import { useAidlcOpenRequests, useAidlcParts } from "./use-aidlc";

/** The whole app's lane, as the API names it (`WHOLE_APP`, aidlc/parts.ts). */
const WHOLE = "app";
/** A lane's requests: those at work or with a person first, then the ones in line, each oldest first. */
export const laneRuns = (rows: readonly AidlcRequestRowDto[], lane: string) =>
  rows.filter((r) => (r.part?.id ?? WHOLE) === lane).sort((a, b) => Number(!!a.turn) - Number(!!b.turn) || a.number - b.number);

/**
 * "Working side by side" (Q53, PRD 1.08 and 1.10; mockup paralel-per-part, frame 1): one lane per part with the people who
 * usually ask there, and the whole app's lane last. Only a project with parts has it.
 */
export function ProjectLanes({ space, projectId }: { space: string; projectId: string }) {
  const t = useT();
  const parts = useAidlcParts(space).data?.parts ?? [];
  const open = useAidlcOpenRequests(projectId);
  if (!parts.length) return null;
  if (open.error && !open.data) return <Notice tone="warn">{t("lanes.failed")}</Notice>;
  if (!open.data) return null;
  const rows = open.data.items, waiting = rows.filter((r) => r.turn).length, working = rows.filter((r) => r.status === "working" && !r.turn).length;
  const wholeWaits = rows.some((r) => r.turn && r.part?.id === WHOLE);
  const lanes = [...parts.map((p) => ({ id: p.id, name: p.name, note: p.usual.join(", ") })), { id: WHOLE, name: t("lanes.whole"), note: t("lanes.wholeNote") }];
  return (
    <Panel title={t("lanes.title")} description={t("lanes.count", { working, waiting })}>
      <div className="grid gap-3">
        <div className="scroll-quiet overflow-x-auto">
          <ul data-slot="lanes" className="m-0 grid list-none auto-cols-[minmax(14rem,1fr)] grid-flow-col gap-3 p-0">
            {lanes.map((lane) => {
              const runs = laneRuns(rows, lane.id);
              return (
                <li key={lane.id} data-lane={lane.id} className={cn("grid min-w-0 content-start gap-2 rounded-lg p-3", lane.id === WHOLE ? "border border-dashed border-line" : "bg-tray")}>
                  <div className="grid gap-0.5">
                    <h3 className="m-0 truncate text-label text-fg" title={lane.name}>{lane.name}</h3>
                    {lane.note && <p className="m-0 truncate text-caption text-fg-3" title={lane.note}>{lane.note}</p>}
                  </div>
                  {runs.length === 0
                    ? <p className="m-0 text-body-sm text-fg-3">{t("lanes.empty")}</p>
                    : <ul className="m-0 grid list-none gap-2 p-0">{runs.map((r) => <li key={r.id}><LaneRun r={r} /></li>)}</ul>}
                </li>
              );
            })}
          </ul>
        </div>
        <p className="m-0 text-body-sm text-fg-3">{t("lanes.rule")}{wholeWaits && ` ${t("lanes.ruleWhole")}`}</p>
        {open.data.total > rows.length && <p className="m-0 text-body-sm text-fg-3">{t("lanes.cut", { n: rows.length })}</p>}
      </div>
    </Panel>
  );
}

function LaneRun({ r }: { r: AidlcRequestRowDto }) {
  const t = useT();
  const words = !r.turn ? whereWords(t, r)
    : !r.turn.next ? turnWords(t, r.turn, r.part) : r.part?.id === WHOLE ? t("lanes.nextWhole") : t("lanes.next", { run: r.turn.run });
  return (
    <InteractiveCard asChild className={cn("grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5 p-2.5", r.turn && "border border-line bg-transparent shadow-none")}>
      <Link href={runHref(r.id)}>
        <span aria-hidden="true" className={cn("mt-1.5 size-2 rounded-full", DOT_FILL[r.turn ? "queued" : r.status === "working" ? "running" : "paused"])} />
        <span className="line-clamp-2 text-body-sm font-medium text-fg">#{r.number} {r.title}</span>
        <span className="col-start-2 text-caption text-fg-2">{words}</span>
      </Link>
    </InteractiveCard>
  );
}
