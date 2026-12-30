"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { panelCount } from "./components/count";
import { useMemo } from "react";
import { plainSize, plainSteps } from "@starterkit/shared/aidlc/plain";
import type { RunState } from "@starterkit/shared/aidlc/run";
import type { AidlcRequestPage, AidlcRequestRowDto } from "@starterkit/shared/contracts/aidlc";
import { ChunkBoundary, type Column, ColumnsMenu, DataTable, FilterChecks, FilterLayout, FilterSurface, Panel, RelativeTime, Segmented, Toolbar, Truncate } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { LogIcon } from "@starterkit/ui/ui/icons";
import { SavedViewsMenu } from "@/components/saved-views-menu";
import { useTableQuery } from "@/lib/client/use-table-query";
import { AIDLC_PROJECT_REQUESTS, type AidlcProjectRequestFilters } from "@/lib/shared/queries";
import { withCounts } from "@/lib/shared/table-state";
import { PlainStepper } from "./components/plain-stepper";
import type { T } from "./i18n";
import { useT } from "./i18n/lang";
import { careWords, whereWords, roomWords, sizeWords, waitingNames } from "./plain-words";
import { LazyShape } from "./components/lazy-shape";
import { DOT_FILL, rowDot } from "./dot-tone";
import { ProjectLanes } from "./project-lanes";
import { StaleNotice } from "./components/stale-notice";
import { ClearFilters } from "./components/clear-filters";
import { stateArt } from "./components/state-art";
import { listError } from "./lists-model";

// The table is the default view; the board arrives when chosen (bundle budget, lazy-parts.test.ts).
const RunBoard = dynamic(() => import("./project-board").then((m) => m.RunBoard), { ssr: false, loading: () => <LazyShape h={420} /> });

export const runHref = (id: string) => `/aidlc/requests/${encodeURIComponent(id)}`;
const STATUSES = ["running", "waiting", "parked", "done"] as const;
const DEFAULTS = { q: "", status: "" };

/**
 * The project's Requests table (PRD 0.37, mockup halaman-project): the request with its size and why it needs extra care,
 * where it is now in one plain sentence, the six-step stepper, room used (CI rounds and cost), age and who it waits on by
 * name. A finished request is quieter (grey ink), never lower than the body text's contrast.
 */
export function projectRequestColumns(t: T, parts = false): Column<AidlcRequestRowDto>[] {
  const run = (r: AidlcRequestRowDto) => r.run as unknown as RunState;
  const ink = (r: AidlcRequestRowDto) => (r.status === "done" || r.status === "rejected" ? "text-fg-3" : "text-fg");
  return [
    // Less text (Alvien): the run number is no default column; it stays in Columns and the search still takes "#12".
    { key: "number", header: "#", sortable: true, defaultHidden: true, mobile: "meta", align: "right", className: "w-16", cell: (r) => <span className="font-mono text-body-sm text-fg-2">#{r.number}</span> },
    { key: "request", header: t("reqs.col.request"), mobile: "title", hideable: false, className: "min-w-56", cell: (r) => {
      const { size, care } = plainSize(run(r));
      return (
        <span className="grid gap-0.5">
          <Truncate title={r.title}><Link href={runHref(r.id)} className={`font-medium ${ink(r)} underline-offset-2 hover:underline`}>{r.title}</Link></Truncate>
          {size && <span className="text-caption text-fg-3">{sizeWords(t, size)}{care && <> · <span className="font-medium text-fg-2">{careWords(t, care)}</span></>}</span>}
        </span>
      );
    } },
    ...(parts ? [{ key: "part", header: t("lanes.col.part"), mobile: "meta", className: "w-32", cell: (r) => <span className="text-body-sm text-fg-2">{r.part?.name ?? t("lanes.whole")}</span> } satisfies Column<AidlcRequestRowDto>] : []),
    { key: "where", header: t("reqs.col.where"), mobile: "meta", className: "w-80 min-w-56", cell: (r) => (
      <span className="flex items-start gap-2 text-body-sm text-fg-2"><span aria-hidden="true" className={cn("mt-1.5 size-2 shrink-0 rounded-full", DOT_FILL[rowDot(r)])} />{whereWords(t, r)}</span>
    ) },
    { key: "step", header: t("reqs.col.step"), mobile: "meta", className: "w-44", cell: (r) => <PlainStepper t={t} steps={plainSteps(run(r))} /> },
    { key: "room", header: t("preq.col.room"), mobile: "hidden", align: "right", className: "w-36", cell: (r) => <span className="whitespace-nowrap text-body-sm text-fg-2 tabular-nums">{roomWords(t, r.limits.ci, r.cost)}</span> },
    { key: "age", header: t("preq.col.age"), mobile: "hidden", className: "w-24", cell: (r) => <span className="whitespace-nowrap"><RelativeTime at={Date.parse(r.createdAt)} /></span> },
    // Hidden by default (PRD 1.33): "Where it is now" already names who the request waits for.
    { key: "waitingOn", header: t("preq.col.waitingOn"), defaultHidden: true, mobile: "meta", className: "w-36", cell: (r) => {
      const who = waitingNames(t, r.waitingFor, 3);
      return who ? <span className="text-body-sm text-fg" title={waitingNames(t, r.waitingFor)}>{who}</span> : <span className="text-body-sm text-fg-3">{t("preq.none")}</span>;
    } },
  ];
}

/** The Requests tab: a server table by default, or the board by step; the choice lives in the URL (`view`). */
export function ProjectRuns({ space, projectId, view, onView }: { space: string; projectId: string; view: "table" | "board"; onView: (v: "table" | "board") => void }) {
  const t = useT();
  const toggle = <Segmented label={t("runs.view")} value={view} onChange={onView} options={[{ value: "table", label: t("runs.table") }, { value: "board", label: t("runs.board") }]} />;
  return view === "board" ? <ChunkBoundary><RunBoard space={space} projectId={projectId} toggle={toggle} /></ChunkBoundary> : <><ProjectLanes space={space} projectId={projectId} /><RequestTable projectId={projectId} toggle={toggle} /></>;
}

function RequestTable({ projectId, toggle }: { projectId: string; toggle: React.ReactNode }) {
  const t = useT();
  const def = useMemo(() => AIDLC_PROJECT_REQUESTS(projectId), [projectId]);
  const q = useTableQuery<AidlcRequestRowDto, AidlcProjectRequestFilters>(def);
  const counts = (q.query.data as AidlcRequestPage | undefined)?.counts;
  const columns = projectRequestColumns(t, q.rows.some((r) => r.part));
  const filtered = !!(q.state.q || q.state.status);
  const statusOptions = STATUSES.map((s) => ({ value: s, label: t(`reqs.status.${s}`) }));
  const fields = [
    { key: "q", label: t("reqs.searchField") },
    { key: "status", label: t("reqs.statusFilter"), multiple: true, format: (v: string) => ((STATUSES as readonly string[]).includes(v) ? t(`reqs.status.${v as (typeof STATUSES)[number]}`) : v) },
  ] as const;
  return (
    <FilterSurface>
      {q.staleError && <StaleNotice q={q.query} />}
      <FilterLayout<typeof DEFAULTS> search={{ key: "q", label: t("reqs.search"), placeholder: t("reqs.searchPlaceholder"), quietLabel: true }} busy={q.paging.busy}
        values={{ q: q.state.q, status: q.state.status }} defaults={DEFAULTS} fields={fields} onApply={(v, o) => q.set(v, o)}
        filters={(draft, patch) => (
          <FilterChecks label={t("reqs.statusFilter")} value={draft.status} options={withCounts(statusOptions, counts ? { running: counts.running, waiting: counts.waiting, parked: counts.parked, done: counts.done } : undefined)} onChange={(status) => patch({ status })} />
        )}>
        {({ summary }) => (
          <Panel flush size="roomy" title={t("preq.title")} count={panelCount(q.total, q.totalCapped)}
            toolbar={<Toolbar end={<>{toggle}<SavedViewsMenu /><ColumnsMenu columns={columns} hidden={q.hidden} onChange={q.setHidden} /></>}>{null}</Toolbar>}>
            {summary}
            <DataTable label={t("preq.title")} columns={columns} hidden={q.hidden} rows={q.rows} rowKey={(r) => r.id} loading={q.loading}
              sort={q.sort} onSortChange={q.onSortChange} paging={q.paging}
              error={q.loadError ? listError(t, q.loadError, t("reqs.failed"), () => void q.query.refetch()) : null}
              empty={filtered
                ? { icon: LogIcon, art: stateArt("search"), title: t("ui.list.reqs.noMatch"), description: t("ui.list.noMatchText"), action: <ClearFilters onClear={() => q.set(DEFAULTS)} /> }
                : { icon: LogIcon, art: stateArt("request"), title: t("reqs.empty.all"), description: t("preq.emptyText") }} />
          </Panel>
        )}
      </FilterLayout>
    </FilterSurface>
  );
}
