"use client";
import Link from "next/link";
import { useState } from "react";
import { STAGES, type Path, type Risk } from "@starterkit/shared/aidlc/run";
import type { AidlcRunRowDto } from "@starterkit/shared/contracts/aidlc";
import { type Column, ColumnsMenu, DataTable, EmptyState, FilterLayout, FilterSurface, InteractiveCard, Notice, Panel, RelativeTime, Segmented, Toolbar, Truncate } from "@starterkit/ui/ds";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { Button } from "@starterkit/ui/ui/button";
import { Skeleton } from "@starterkit/ui/ui/skeleton";
import { Icon } from "@starterkit/ui/ui/icon";
import { RefreshIcon, LogIcon } from "@starterkit/ui/ui/icons";
import { Choice } from "@/components/editor-fields";
import { SavedViewsMenu } from "@/components/saved-views-menu";
import { errorText } from "@/lib/client/api";
import { useTableQuery } from "@/lib/client/use-table-query";
import { AIDLC_RUNS } from "@/lib/shared/queries";
import { PathBadge, RiskBadge, RunStatusChip, runStatusLegend } from "./components/status";
import type { T } from "./i18n";
import { useT } from "./i18n/lang";
import { BOARD, type BoardColumn } from "./project-page";
import { useAidlcBoardColumn } from "./use-aidlc";

const runHref = (id: string) => `/aidlc/requests/${encodeURIComponent(id)}`;
const used = (l: { used: number; max: number }) => `${l.used}/${l.max}`;

/** The run table's columns (PRD 12.4 Project, Run tab): ID, title, path, risk, status, limits used, age, waiting on. */
export function runColumns(t: T): Column<AidlcRunRowDto>[] {
  return [
    { key: "number", header: t("runs.col.number"), sortable: true, mobile: "lead", cell: (r) => <span className="font-mono text-body-sm text-fg-2">#{r.number}</span> },
    { key: "title", header: t("runs.col.title"), mobile: "title", hideable: false, className: "min-w-56", cell: (r) => (
      <Truncate title={r.title}><Link href={runHref(r.id)} className="font-medium text-fg underline-offset-2 hover:underline">{r.title}</Link></Truncate>
    ) },
    { key: "path", header: t("runs.col.path"), mobile: "meta", cell: (r) => (r.path ? <PathBadge path={r.path as Path} /> : <span className="text-fg-3">{t("runs.notTriaged")}</span>) },
    { key: "risk", header: t("runs.col.risk"), mobile: "meta", cell: (r) => (r.risk ? <RiskBadge risk={r.risk as Risk} /> : <span className="text-fg-3">–</span>) },
    { key: "status", header: t("runs.col.status"), mobile: "meta", cell: (r) => <RunStatusChip kind={r.status} /> },
    { key: "limits", header: t("runs.col.limits"), mobile: "hidden", cell: (r) => (
      <span className="text-body-sm text-fg-2 tabular-nums">{t("runs.limits", { ci: used(r.limits.ci), rework: used(r.limits.rework), replan: used(r.limits.replan) })}</span>
    ) },
    { key: "age", header: t("runs.col.age"), mobile: "hidden", cell: (r) => <RelativeTime at={Date.parse(r.createdAt)} /> },
    { key: "waitingOn", header: t("runs.col.waitingOn"), mobile: "meta", cell: (r) => (r.waitingOn ? <span className="text-body-sm text-fg">{t.actor(r.waitingOn as "Owner")}</span> : <span className="text-fg-3">{t("runs.nobody")}</span>) },
  ];
}

/** The Run tab: a server table by default, or the board by step; the choice lives in the URL (`view`). */
export function ProjectRuns({ space, view, onView }: { space: string; view: "table" | "board"; onView: (v: "table" | "board") => void }) {
  const t = useT();
  const toggle = <Segmented label={t("runs.view")} value={view} onChange={onView} options={[{ value: "table", label: t("runs.table") }, { value: "board", label: t("runs.board") }]} />;
  return view === "board" ? <RunBoard space={space} toggle={toggle} /> : <RunTable space={space} toggle={toggle} />;
}

function RunTable({ space, toggle }: { space: string; toggle: React.ReactNode }) {
  const t = useT();
  const q = useTableQuery<AidlcRunRowDto, { stage: string; q: string }>(AIDLC_RUNS(space));
  const columns = runColumns(t);
  const filtered = !!(q.state.q || q.state.stage);
  return (
    <FilterSurface>
      {q.staleError && <Notice tone="warn" live>{t("data.stale")}</Notice>}
      <FilterLayout search={{ key: "q", label: t("runs.search"), placeholder: t("runs.searchPlaceholder") }} busy={q.paging.busy}
        values={{ q: q.state.q, stage: q.state.stage }} defaults={{ q: "", stage: "" }} fields={[{ key: "q", label: t("runs.searchField") }, { key: "stage", label: t("runs.stage") }]}
        onApply={(v, o) => q.set(v, o)}
        filters={(draft, patch) => (
          <Choice label={t("runs.stage")} value={draft.stage} options={[["", t("runs.anyStage")], ...STAGES.map((s) => [s, t(`stage.${s}`)] as const)]} onChange={(stage) => patch({ stage })} />
        )}>
        {({ summary }) => (
          <Panel flush icon={LogIcon} title={t("runs.title")} count={q.count} legend={runStatusLegend(t)}
            toolbar={<Toolbar end={<>{toggle}<SavedViewsMenu /><ColumnsMenu columns={columns} hidden={q.hidden} onChange={q.setHidden} /></>}>{null}</Toolbar>}>
            {summary}
            <DataTable label={t("runs.title")} columns={columns} hidden={q.hidden} rows={q.rows} rowKey={(r) => r.id} loading={q.loading}
              sort={q.sort} onSortChange={q.onSortChange} paging={q.paging}
              error={q.loadError ? { title: t("runs.failed"), cause: errorText(q.loadError), onRetry: () => void q.query.refetch() } : null}
              empty={filtered
                ? { icon: LogIcon, title: t("runs.noMatch"), description: t("runs.noMatchText") }
                : { icon: LogIcon, title: t("runs.empty"), description: t("runs.emptyText") }} />
          </Panel>
        )}
      </FilterLayout>
    </FilterSurface>
  );
}

/** The board: one column per step, each its own paged read (15 a page); cards open the run and can't be dragged. */
function RunBoard({ space, toggle }: { space: string; toggle: React.ReactNode }) {
  const t = useT();
  return (
    <Panel icon={LogIcon} title={t("runs.title")} legend={runStatusLegend(t)} description={t("board.ended")} toolbar={<Toolbar end={toggle}>{null}</Toolbar>}>
      <div className="scroll-quiet overflow-x-auto">
        <ol aria-label={t("runs.board")} className="flex w-max gap-3">
          {BOARD.map((c) => <BoardLane key={c.id} space={space} column={c} />)}
        </ol>
      </div>
    </Panel>
  );
}

function BoardLane({ space, column }: { space: string; column: BoardColumn }) {
  const t = useT();
  const [page, setPage] = useState(1);
  const q = useAidlcBoardColumn(space, column.stages, page);
  const title = t(`board.col.${column.id}`);
  const pages = q.data ? Math.max(1, Math.ceil(q.data.total / q.data.pageSize)) : 1;
  const headingId = `board-${column.id}`;
  const loading = useDelayedFlag(!q.data && !q.error);
  return (
    <li aria-labelledby={headingId} className="grid w-60 shrink-0 content-start gap-2 rounded-lg border border-line p-2">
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
        <EmptyState icon={LogIcon} title={title} description={t("board.empty")} />
      ) : (
        <ul className="grid gap-2" aria-busy={q.isPlaceholderData || undefined}>
          {q.data.items.map((r) => (
            <li key={r.id}>
              <InteractiveCard asChild>
                <Link href={runHref(r.id)} className="grid gap-1.5 p-3">
                  <span className="flex items-baseline gap-2"><span className="font-mono text-caption text-fg-3">#{r.number}</span><span className="line-clamp-2 text-body-sm text-fg">{r.title}</span></span>
                  <span className="flex flex-wrap items-center gap-1.5"><RunStatusChip kind={r.status} />{r.path && <PathBadge path={r.path as Path} />}{r.risk && <RiskBadge risk={r.risk as Risk} />}</span>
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
