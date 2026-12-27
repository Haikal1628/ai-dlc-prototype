"use client";

import dynamic from "next/dynamic";
import { type MouseEvent, type ReactNode, useRef, useState } from "react";
import { BlockedButton, type Column, ColumnsMenu, DataTable, FilterLayout, FilterSurface, type FilterField, type LegendItem, Notice, Panel, RelativeTime, Toolbar } from "@starterkit/ui/ds";
import { APP_TIME_ZONE_LABEL, appDayStart, formatDate, formatNumber } from "@starterkit/ui/lib/format";
import { Button } from "@starterkit/ui/ui/button";
import { Icon, type IconData } from "@starterkit/ui/ui/icon";
import { ExportIcon } from "@starterkit/ui/ui/icons";
import { toast } from "@starterkit/ui/ui/toast";
import { SavedViewsMenu } from "@/components/saved-views-menu";
import { PageHeader } from "@/components/shell/page-header";
import { TimeControls } from "@/components/shell/time-controls";
import { errorText } from "@/lib/client/api";
import { useTableQuery } from "@/lib/client/use-table-query";
import { CSV_MAX_ROWS, RANGE_LABEL } from "@starterkit/shared/audit";
import { timeRange } from "@/lib/shared/time-controls";
import { type AuditFilters, customRange, type TableDef } from "@/lib/shared/queries";
import { useScreenT } from "@/components/screen-words";
import { AUDIT_WORDS } from "@/lib/shared/words/audit-words";
import type { FilterParser, TableState } from "@/lib/shared/table-state";

const EntryDialog = dynamic(() => import("./entry-dialog").then((m) => m.EntryDialog), { ssr: false });

/** Filters that set the time range, not the match: "Clear filters" leaves them. */
const RANGE_KEYS = new Set(["range", "from", "to", "start", "end"]);

/** Time column cell: sans captions keep the absolute time legible without adding a line in narrow columns. */
function TimeCell({ at }: { at: string }) {
  const t = useScreenT(AUDIT_WORDS);
  return <span className="grid"><RelativeTime at={Date.parse(at)} touchDate={false} /><span className="text-caption text-fg-3">{t.dateTimeLong(Date.parse(at))}</span></span>;
}
export const timeCell = (at: string) => <TimeCell at={at} />;

const day = (d: string) => formatDate(appDayStart(d));
const rangeText = (r: { from: string; to: string }) => (r.from === r.to ? day(r.from) : `${day(r.from)} – ${day(r.to)}`);

/**
 * A press anywhere on a row opens its entry, like its View entry button (the keyboard's way in); not on a control, and
 * not when the press ended a text selection.
 */
export function openRow(e: MouseEvent<HTMLElement>) {
  const at = e.target as HTMLElement;
  if (at.closest("a,button,input,select,textarea,summary,label,[role=button],[role=checkbox],[role=switch],[role=menuitem]") || window.getSelection()?.toString()) return;
  at.closest("tbody tr[data-key]")?.querySelector<HTMLButtonElement>("[data-entry-open]")?.click();
}

export type AuditDetail = { title: string; summary?: string; changes?: { action: string; before: unknown; after: unknown }; rows: [string, ReactNode][]; extra?: ReactNode };

/**
 * The page both audit logs share: header with the range picker, user search + the log's own filters, a server-driven
 * table (paging, sort, filters in the URL), CSV export of the same filters, and a read-only detail dialog per row.
 * `table` is a lib/shared/queries constant (ACTIVITY, AUTH_LOG): its filters include the shared audit filters.
 */
export function AuditTable<T extends { id: string; at: string }, F extends AuditFilters>({
  title, label, description, tabs, noun, icon, table, columns, rowLabel, filters, filterFields, legend, emptyHint, detail, onEntry, entryNotice, pendingEntry, exactFilters, app,
}: {
  /**
   * App activity's words (starter modules hidden, mockup app-activity): the table's heading and search, and the range
   * picker with Export CSV in the page header, since the product's frame has no top bar to hold the range.
   */
  app?: { heading: string; search: string; hint: string };
  title: string; description: string;
  /** The log's own name, for its table (the page title may be the Audit page's). */
  label: string;
  /** Tabs under the header, to the page's sibling pages (Audit: Run decisions | App activity). */
  tabs?: ReactNode;
  /** Plural, lower case: "activity entries". */
  noun: string;
  icon: IconData;
  table: TableDef<F>;
  columns: Column<T>[];
  /** Names the row for its "View entry" button. */
  rowLabel: (r: T) => string;
  /** The log's own filter controls. */
  /** `facets`: the list's filter counts (FacetsDto), for its check filters (withCounts). */
  filters: (f: F, set: (patch: Partial<F>) => void, facets?: Record<string, Record<string, number>>) => ReactNode;
  filterFields: readonly FilterField<keyof F & string>[];
  /** Statuses the table shows: the info button in its card header. */
  legend?: readonly LegendItem[];
  /** Empty state with no filters: when entries appear. */
  emptyHint: string;
  detail?: (r: T) => AuditDetail;
  onEntry?: (row: T, trigger: HTMLButtonElement) => void;
  entryNotice?: ReactNode;
  pendingEntry?: string;
  exactFilters?: { values: Record<string, string>; fields: readonly FilterField[]; valid: boolean; clearPatch: (next: Record<string, string>, previous: Record<string, string>) => Partial<F> };
}) {
  const { path, spec } = table;
  const t = useTableQuery<T, F>(table);
  const f = t.state;
  const [open, setOpen] = useState<T | null>(null);
  const entryTrigger = useRef<HTMLButtonElement | null>(null);
  const [exporting, setExporting] = useState(false);
  const set = t.set;
  const w = useScreenT(AUDIT_WORDS);

  const narrowed = Object.entries(spec.filters).filter(([k, parse]) => !RANGE_KEYS.has(k) && (f as Record<string, unknown>)[k] !== (parse as FilterParser<string>)(null));
  const matchKeys = Object.entries(spec.filters).filter(([k]) => !RANGE_KEYS.has(k) && !table.rawFilters?.includes(k));
  const values = { ...Object.fromEntries(matchKeys.map(([k]) => [k, String(f[k as keyof F])])), ...exactFilters?.values };
  const defaults = { ...Object.fromEntries(matchKeys.map(([k, parse]) => [k, (parse as FilterParser<string>)(null)])), ...Object.fromEntries(Object.keys(exactFilters?.values ?? {}).map(key => [key, ""])) };
  const exportBlocked = exactFilters && !exactFilters.valid ? w("audit.exportInvalid") : t.total === 0 ? w("audit.exportNone", { noun }) : null;

  async function exportCsv() {
    if (exportBlocked) return;
    setExporting(true);
    try {
      const name = await (await import("@/lib/client/download")).download(`${path}?${t.filterQuery}&format=csv`, "audit.csv");
      toast(w("audit.saved", { name }), { description: w("audit.savedText", { n: formatNumber(CSV_MAX_ROWS) }) });
    } catch (e) {
      toast.error(w("audit.exportFailed", { noun }), { description: errorText(e) });
    } finally {
      setExporting(false);
    }
  }

  const shown = open && detail?.(open);
  const custom = customRange(f);
  const timeLabel = f.start && f.end ? timeRange(new URLSearchParams(f), 7).label : null;
  const exportButton = (
    <BlockedButton variant="secondary" reason={exportBlocked}
      aria-disabled={exporting || undefined} onClick={() => { if (!exporting) void exportCsv(); }}>
      <Icon icon={ExportIcon} />{exporting ? w("audit.exporting") : w("audit.export")}
    </BlockedButton>
  );
  return (
    <div className="grid gap-section">
      <PageHeader title={title} description={description} actions={app && <div className="flex min-w-0 flex-wrap items-center gap-2">{/* Phones get the range in the list's toolbar (ListToolbarProvider), so here only from 768 px. */}<div className="flex max-md:hidden"><TimeControls /></div>{exportButton}</div>} />
      {tabs}
      <FilterSurface>
      {entryNotice}
      {t.staleError && <Notice tone="warn" live>{w("audit.stale", { noun })} {errorText(t.staleError)}</Notice>}
      {t.viewNotRemembered && <Notice>{w("audit.tooLong")}</Notice>}
      <FilterLayout<Record<string, string>> search={{ key: "user", label: app?.search ?? w("audit.searchUser"), placeholder: app?.hint ?? w("audit.userHint"), maxLength: 64, quietLabel: !!app }} busy={t.paging.busy} values={values} defaults={defaults} fields={[{ key: "user", label: w("audit.user") }, ...filterFields, ...exactFilters?.fields ?? []]}
        onApply={(next, options) => {
          const patch = Object.fromEntries(matchKeys.filter(([key]) => next[key] !== values[key]).map(([key]) => [key, next[key]]));
          if (exactFilters) Object.assign(patch, exactFilters.clearPatch(next, values));
          set(patch as Partial<TableState<F>>, options);
        }}
        filters={(draft, patch) => <>
          {filters({ ...f, ...draft }, next => patch(Object.fromEntries(Object.entries(next).map(([k, v]) => [k, String(v ?? "")]))), t.facets)}
        </>}>
      {({ summary, flush }) => <Panel toolbar={<Toolbar end={<><SavedViewsMenu /><ColumnsMenu columns={columns} hidden={t.hidden} onChange={t.setHidden} />
          {!app && exportButton}
        </>}>{null}</Toolbar>}
        flush icon={icon} title={app?.heading ?? w("audit.allEntries")} legend={legend} count={t.count}
        description={app ? w("audit.timesIn", { zone: APP_TIME_ZONE_LABEL }) : `${timeLabel ?? (custom ? rangeText(custom) : RANGE_LABEL[f.range])} · times in ${APP_TIME_ZONE_LABEL}`}
        footnote={w("audit.footnote", { n: formatNumber(CSV_MAX_ROWS) })}>
        {exactFilters ? <div className="[&_[data-slot=filter-chip]]:h-auto [&_[data-slot=filter-chip]]:min-h-6 [&_[data-slot=filter-chip]>span]:overflow-visible [&_[data-slot=filter-chip]>span]:whitespace-pre-wrap [&_[data-slot=filter-chip]>span]:wrap-anywhere">{summary}</div> : summary}
        <div onClick={openRow} className="[&_tbody_tr[data-key]]:cursor-pointer"><DataTable label={label} rowHeight="identity" columns={columns} hidden={t.hidden} rows={t.rows} rowKey={(r) => r.id} loading={t.loading}
          sort={t.sort} onSortChange={t.onSortChange} paging={t.paging}
          error={t.loadError ? { title: w("audit.loadFailed", { noun }), cause: errorText(t.loadError), onRetry: () => void t.query.refetch() } : null}
          empty={narrowed.length > 0
            ? { icon, title: w("audit.noMatch", { noun }), description: w("audit.noMatchText") }
            : { icon, title: w("audit.noneInRange", { noun }), description: w("audit.noneInRangeText", { hint: emptyHint }) }}
          rowActions={(r) => <Button size="sm" variant="ghost" data-entry-open aria-label={`${app ? w("audit.view") : w("audit.viewEntry")}: ${rowLabel(r)}`} aria-busy={pendingEntry?.toLowerCase() === r.id.toLowerCase() || undefined} onClick={event => { if (pendingEntry?.toLowerCase() === r.id.toLowerCase()) return; flush(); if (onEntry) onEntry(r, event.currentTarget); else { entryTrigger.current = event.currentTarget; setOpen(r); } }}>{pendingEntry?.toLowerCase() === r.id.toLowerCase() ? w("audit.opening") : app ? w("audit.view") : w("audit.viewEntry")}</Button>} /></div>
      </Panel>}
      </FilterLayout>
      </FilterSurface>
      {shown && <EntryDialog title={shown.title} summary={shown.summary} changes={shown.changes} rows={shown.rows} returnFocus={() => { if (entryTrigger.current?.isConnected) entryTrigger.current.focus(); }} onClose={() => setOpen(null)}>{shown.extra}</EntryDialog>}
    </div>
  );
}
