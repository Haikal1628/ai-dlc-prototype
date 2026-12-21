"use client";
import Link from "next/link";
import { panelCount } from "./components/count";
import { useMemo, useState } from "react";
import { plainLine, plainSize, plainSteps } from "@starterkit/shared/aidlc/plain";
import type { RunState } from "@starterkit/shared/aidlc/run";
import type { AidlcRequestPage, AidlcRequestRowDto } from "@starterkit/shared/contracts/aidlc";
import { type Column, ColumnsMenu, DataTable, FilterChecks, FilterLayout, FilterSurface, InteractiveCard, Notice, Panel, RelativeTime, Segmented, Toolbar, Truncate } from "@starterkit/ui/ds";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { Button } from "@starterkit/ui/ui/button";
import { Skeleton } from "@starterkit/ui/ui/skeleton";
import { Icon } from "@starterkit/ui/ui/icon";
import { RefreshIcon, LogIcon } from "@starterkit/ui/ui/icons";
import { SavedViewsMenu } from "@/components/saved-views-menu";
import { errorText } from "@/lib/client/api";
import { useTableQuery } from "@/lib/client/use-table-query";
import { AIDLC_PROJECT_REQUESTS, type AidlcProjectRequestFilters } from "@/lib/shared/queries";
import { withCounts } from "@/lib/shared/table-state";
import { PlainStepper } from "./components/plain-stepper";
import { RequestWhere } from "./components/request-where";
import { useNow } from "./store";
import type { T } from "./i18n";
import { useT } from "./i18n/lang";
import { careWords, plainLineWords, roomWords, sizeWords, waitingNames } from "./plain-words";
import { BOARD, type BoardColumn } from "./project-page";
import { useAidlcBoardColumn } from "./use-aidlc";

const runHref = (id: string) => `/aidlc/requests/${encodeURIComponent(id)}`;
const STATUSES = ["running", "waiting", "parked", "done"] as const;
const DEFAULTS = { q: "", status: "" };

/**
 * The project's Requests table (PRD 0.37, mockup halaman-project): the request with its size and why it needs extra care,
 * where it is now in one plain sentence, the six-step stepper, room used against the caps, age and who it waits on by
 * name. A finished request is quieter (grey ink), never lower than the body text's contrast.
 */
export function projectRequestColumns(t: T): Column<AidlcRequestRowDto>[] {
  const run = (r: AidlcRequestRowDto) => r.run as unknown as RunState;
  const ink = (r: AidlcRequestRowDto) => (r.status === "done" || r.status === "rejected" ? "text-fg-3" : "text-fg");
  return [
    // Less text (Alvien): the run number is no default column; it stays in Columns and the search still takes "#12".
    { key: "number", header: "#", sortable: true, defaultHidden: true, mobile: "meta", cell: (r) => <span className="font-mono text-body-sm text-fg-2">#{r.number}</span> },
    { key: "request", header: t("reqs.col.request"), mobile: "title", hideable: false, className: "min-w-56", cell: (r) => {
      const { size, care } = plainSize(run(r));
      return (
        <span className="grid gap-0.5">
          <Truncate title={r.title}><Link href={runHref(r.id)} className={`font-medium ${ink(r)} underline-offset-2 hover:underline`}>{r.title}</Link></Truncate>
          {size && <span className="text-caption text-fg-3">{sizeWords(t, size)}{care && <> · <span className="font-medium text-fg-2">{careWords(t, care)}</span></>}</span>}
        </span>
      );
    } },
    { key: "where", header: t("reqs.col.where"), mobile: "meta", className: "min-w-56", cell: (r) => <span className="text-body-sm text-fg-2">{plainLineWords(t, plainLine(run(r)), r.waitingFor, r.decidedBy)}</span> },
    { key: "step", header: t("reqs.col.step"), mobile: "meta", className: "min-w-40", cell: (r) => <PlainStepper t={t} steps={plainSteps(run(r))} /> },
    { key: "room", header: t("preq.col.room"), mobile: "hidden", cell: (r) => <span className="whitespace-nowrap text-body-sm text-fg-2 tabular-nums">{roomWords(t, r.limits.ci, r.cost)}</span> },
    { key: "age", header: t("preq.col.age"), mobile: "hidden", cell: (r) => <span className="whitespace-nowrap"><RelativeTime at={Date.parse(r.createdAt)} /></span> },
    { key: "waitingOn", header: t("preq.col.waitingOn"), mobile: "meta", cell: (r) => {
      const who = waitingNames(t, r.waitingFor);
      return who ? <span className="text-body-sm text-fg">{who}</span> : <span className="text-body-sm text-fg-3">{t("preq.none")}</span>;
    } },
  ];
}

/** The Requests tab: a server table by default, or the board by step; the choice lives in the URL (`view`). */
export function ProjectRuns({ projectId, view, onView }: { projectId: string; view: "table" | "board"; onView: (v: "table" | "board") => void }) {
  const t = useT();
  const toggle = <Segmented label={t("runs.view")} value={view} onChange={onView} options={[{ value: "table", label: t("runs.table") }, { value: "board", label: t("runs.board") }]} />;
  return view === "board" ? <RunBoard projectId={projectId} toggle={toggle} /> : <RequestTable projectId={projectId} toggle={toggle} />;
}

function RequestTable({ projectId, toggle }: { projectId: string; toggle: React.ReactNode }) {
  const t = useT();
  const def = useMemo(() => AIDLC_PROJECT_REQUESTS(projectId), [projectId]);
  const q = useTableQuery<AidlcRequestRowDto, AidlcProjectRequestFilters>(def);
  const counts = (q.query.data as AidlcRequestPage | undefined)?.counts;
  const columns = projectRequestColumns(t);
  const filtered = !!(q.state.q || q.state.status);
  const statusOptions = STATUSES.map((s) => ({ value: s, label: t(`reqs.status.${s}`) }));
  const fields = [
    { key: "q", label: t("reqs.searchField") },
    { key: "status", label: t("reqs.statusFilter"), multiple: true, format: (v: string) => ((STATUSES as readonly string[]).includes(v) ? t(`reqs.status.${v as (typeof STATUSES)[number]}`) : v) },
  ] as const;
  return (
    <FilterSurface>
      {q.staleError && <Notice tone="warn" live>{t("data.stale")}</Notice>}
      <FilterLayout<typeof DEFAULTS> search={{ key: "q", label: t("reqs.search"), placeholder: t("reqs.searchPlaceholder") }} busy={q.paging.busy}
        values={{ q: q.state.q, status: q.state.status }} defaults={DEFAULTS} fields={fields} onApply={(v, o) => q.set(v, o)}
        filters={(draft, patch) => (
          <FilterChecks label={t("reqs.statusFilter")} value={draft.status} options={withCounts(statusOptions, counts ? { running: counts.running, waiting: counts.waiting, parked: counts.parked, done: counts.done } : undefined)} onChange={(status) => patch({ status })} />
        )}>
        {({ summary }) => (
          <Panel flush icon={LogIcon} title={t("preq.title")} count={panelCount(q.total, q.totalCapped)}
            toolbar={<Toolbar end={<>{toggle}<SavedViewsMenu /><ColumnsMenu columns={columns} hidden={q.hidden} onChange={q.setHidden} /></>}>{null}</Toolbar>}>
            {summary}
            <DataTable label={t("preq.title")} columns={columns} hidden={q.hidden} rows={q.rows} rowKey={(r) => r.id} loading={q.loading}
              sort={q.sort} onSortChange={q.onSortChange} paging={q.paging}
              error={q.loadError ? { title: t("reqs.failed"), cause: errorText(q.loadError), onRetry: () => void q.query.refetch() } : null}
              empty={filtered
                ? { icon: LogIcon, title: t("reqs.noMatch"), description: t("reqs.noMatchText") }
                : { icon: LogIcon, title: t("reqs.empty.all"), description: t("preq.emptyText") }} />
          </Panel>
        )}
      </FilterLayout>
    </FilterSurface>
  );
}

/**
 * The board (PRD 0.37): seven plain columns, each its own paged read (15 a page). The work moves the cards; they open the
 * request and can't be dragged. Finished requests are in the table.
 */
function RunBoard({ projectId, toggle }: { projectId: string; toggle: React.ReactNode }) {
  const t = useT();
  return (
    <Panel icon={LogIcon} title={t("preq.title")} description={t("board.ended")} toolbar={<Toolbar end={toggle}>{null}</Toolbar>}>
      <div className="scroll-quiet overflow-x-auto">
        <ol aria-label={t("runs.board")} className="grid min-w-288 grid-cols-8 gap-2">
          {BOARD.map((c) => <BoardLane key={c.id} projectId={projectId} column={c} />)}
        </ol>
      </div>
    </Panel>
  );
}

function BoardLane({ projectId, column }: { projectId: string; column: BoardColumn }) {
  const t = useT();
  const [page, setPage] = useState(1);
  const q = useAidlcBoardColumn(projectId, column.stages, page);
  const title = t(`board.col.${column.id}`);
  const now = useNow();
  const pages = q.data ? Math.max(1, Math.ceil(q.data.total / q.data.pageSize)) : 1;
  const headingId = `board-${column.id}`;
  const loading = useDelayedFlag(!q.data && !q.error);
  return (
    <li aria-labelledby={headingId} className="grid min-w-0 content-start gap-2 rounded-lg border border-line p-1.5">
      <h3 id={headingId} className="m-0 flex items-baseline justify-between gap-2 px-1 text-label text-fg">
        {title}{q.data && <span className="text-caption text-fg-3 tabular-nums">{q.data.totalCapped ? `${q.data.total}+` : q.data.total}</span>}
      </h3>
      {q.error && !q.data ? (
        <div className="grid justify-items-start gap-2 p-1">
          <p role="alert" className="m-0 text-body-sm text-fg">{t("board.failed")}</p>
          <Button size="sm" variant="secondary" onClick={() => void q.refetch()}><Icon icon={RefreshIcon} />{t("data.retry")}</Button>
        </div>
      ) : !q.data ? (
        loading ? <Skeleton aria-busy="true" className="h-24 rounded-md" /> : <div className="h-24" />
      ) : q.data.items.length === 0 ? (
        <p className="m-0 px-1 py-2 text-body-sm text-fg-3">{t("board.empty")}</p>
      ) : (
        <ul className="grid gap-2" aria-busy={q.isPlaceholderData || undefined}>
          {q.data.items.map((r) => (
            <li key={r.id}>
              <InteractiveCard asChild className="gap-1 p-2.5">
                <Link href={runHref(r.id)}>
                  <span className="line-clamp-3 text-body-sm font-medium text-fg">{r.title}</span>
                  {/* Less text (PRD 0.57): who it waits on and a clock; the column names the step, the sentence is read aloud. */}
                  <RequestWhere sentence={plainLineWords(t, plainLine(r.run as unknown as RunState), r.waitingFor, r.decidedBy)} names={r.waitingFor?.names ?? []} updatedAt={Date.parse(r.updatedAt)} now={now} />
                </Link>
              </InteractiveCard>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <div className="flex items-center justify-between gap-1 px-1">
          <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>{t("board.prev")}</Button>
          <span className="text-caption text-fg-3 tabular-nums">{t("board.page", { page, pages })}</span>
          <Button size="sm" variant="ghost" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>{t("board.next")}</Button>
        </div>
      )}
    </li>
  );
}
