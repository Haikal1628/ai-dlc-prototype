"use client";

import type { AdminKillHistoryDto } from "@starterkit/shared/contracts/aidlc-admin";
import { Avatar, type Column, ColumnsMenu, DataTable, FilterLayout, FilterSurface, Panel, Toolbar, Truncate } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { LogIcon } from "@starterkit/ui/ui/icons";
import { SavedViewsMenu } from "@/components/saved-views-menu";
import { useTableQuery } from "@/lib/client/use-table-query";
import { ADMIN_KILL_HISTORY } from "@/lib/shared/queries";
import { ClearFilters } from "../components/clear-filters";
import { panelCount } from "../components/count";
import { listError } from "../list-error";
import { StaleNotice } from "../components/stale-notice";
import type { T } from "../i18n";
import { useT } from "../i18n/lang";
import { SettingsFrame } from "./settings-frame";

export function historyColumns(t: T): Column<AdminKillHistoryDto>[] {
  return [
    { key: "at", header: t("admin.history.col.when"), sortable: true, mobile: "meta", className: "w-44", cell: (r) => <span className="whitespace-nowrap text-body-sm text-fg">{t.dateTime(Date.parse(r.at))}</span> },
    { key: "change", header: t("admin.history.col.change"), mobile: "title", hideable: false, className: "w-40", cell: (r) => (
      <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap text-body-sm font-medium", r.on ? "text-down-ink" : "text-fg")}>
        <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", r.on ? "bg-down-mark" : "bg-healthy-mark")} />
        {t(r.on ? "admin.history.stopped" : "admin.history.turnedOn")}
      </span>
    ) },
    { key: "who", header: t("admin.history.col.who"), mobile: "meta", className: "w-56", cell: (r) => (
      <span className="flex items-center gap-2"><Avatar name={r.byName} size={28} /><span className="whitespace-nowrap text-body-sm text-fg">{r.byName}</span></span>
    ) },
    { key: "reason", header: t("admin.history.col.reason"), mobile: "lead", cell: (r) => (r.reason
      ? <Truncate title={r.reason}><span className="text-body-sm text-fg">{r.reason}</span></Truncate>
      : <span className="text-body-sm text-fg-3">{t("admin.history.noReason")}</span>) },
  ];
}

/** Settings / Kill switch history (Q12): every turn of the organisation's switch, who and why, newest first, searchable. */
export function KillHistoryScreen() {
  const t = useT();
  const list = useTableQuery<AdminKillHistoryDto, { q: string }>(ADMIN_KILL_HISTORY);
  const columns = historyColumns(t);
  return (
    <SettingsFrame tab="history">
      <FilterSurface>
        {list.staleError && <StaleNotice q={list.query} />}
        <FilterLayout<{ q: string }> search={{ key: "q", label: t("admin.history.search"), placeholder: t("admin.history.searchPlaceholder"), quietLabel: true }} busy={list.paging.busy}
          values={{ q: list.state.q }} defaults={{ q: "" }} fields={[{ key: "q", label: t("admin.history.searchField") }]}
          onApply={(v, o) => list.set(v, o)} filters={() => null}>
          {({ summary }) => (
            <Panel flush size="roomy" title={t("admin.history.all")} count={panelCount(list.total, list.totalCapped)}
              toolbar={<Toolbar end={<><SavedViewsMenu /><ColumnsMenu columns={columns} hidden={list.hidden} onChange={list.setHidden} /></>}>{null}</Toolbar>}>
              {summary}
              <DataTable label={t("admin.history.all")} columns={columns} hidden={list.hidden} rows={list.rows} rowKey={(r) => r.id} loading={list.loading} {...list.flashNew}
                sort={list.sort} onSortChange={list.onSortChange} paging={list.paging}
                error={list.loadError ? listError(t, list.loadError, t("admin.settings.loadFailed"), () => void list.query.refetch()) : null}
                empty={list.state.q
                  ? { icon: LogIcon, title: t("admin.history.noMatch"), description: t("ui.list.noMatchText"), action: <ClearFilters onClear={() => list.set({ q: "" })} /> }
                  : { icon: LogIcon, title: t("admin.history.none"), description: t("admin.history.noneText") }} />
            </Panel>
          )}
        </FilterLayout>
      </FilterSurface>
    </SettingsFrame>
  );
}
