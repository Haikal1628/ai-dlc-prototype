"use client";
import Link from "next/link";
import { useMemo } from "react";
import { plainSteps } from "@starterkit/shared/aidlc/plain";
import type { RunState } from "@starterkit/shared/aidlc/run";
import type { AidlcRequestPage, AidlcRequestRowDto } from "@starterkit/shared/contracts/aidlc";
import { type Column, ColumnsMenu, DataTable, FilterChecks, FilterLayout, FilterSurface, Panel, RelativeTime, Segmented, Toolbar, Truncate } from "@starterkit/ui/ds";
import { LogIcon } from "@starterkit/ui/ui/icons";
import { Tooltip, TooltipContent, TooltipTrigger } from "@starterkit/ui/ui/tooltip";
import { SavedViewsMenu } from "@/components/saved-views-menu";
import { PageHeader } from "@/components/shell/page-header";
import { useTableQuery } from "@/lib/client/use-table-query";
import { AIDLC_REQUESTS, type AidlcRequestFilters } from "@/lib/shared/queries";
import { withCounts } from "@/lib/shared/table-state";
import { RequestWhere } from "./components/request-where";
import type { T } from "./i18n";
import { useT } from "./i18n/lang";
import { whereWords } from "./plain-words";
import { useNow } from "./store";
import { NewRequest, useBar } from "./top-bar";
import { useAidlcReadAgain } from "./use-aidlc-home";
import { StaleNotice } from "./components/stale-notice";
import { ClearFilters } from "./components/clear-filters";
import { stateArt } from "./components/state-art";
import { listError } from "./lists-model";

type Tab = "mine" | "all";
const TABS: readonly Tab[] = ["mine", "all"];
const STATUSES = ["running", "waiting", "parked", "done"] as const;
const DEFAULTS = { q: "", status: "", kind: "change" };
/** A requester the API names by user id; a recorded run keeps the name its log gives. */
const USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const runHref = (id: string) => `/aidlc/requests/${encodeURIComponent(id)}`;

/** The Requests table's columns (mockup menu-lima): the request and project, where it is now, the step, who asked, when it moved. */
export function requestColumns(t: T, now: number): Column<AidlcRequestRowDto>[] {
  return [
    // Less text (Alvien): the run number is no default column; it stays in Columns and the search still takes "#12".
    { key: "number", header: "#", sortable: true, defaultHidden: true, mobile: "meta", align: "right", className: "w-16", cell: (r) => <span className="font-mono text-body-sm text-fg-2">#{r.number}</span> },
    { key: "request", header: t("reqs.col.request"), mobile: "title", hideable: false, className: "min-w-56", cell: (r) => (
      <span className="grid gap-0.5">
        <Truncate title={r.title}><Link href={runHref(r.id)} className="font-medium text-fg underline-offset-2 hover:underline">{r.title}</Link></Truncate>
        <span className="text-caption text-fg-3">{r.projectName}</span>
      </span>
    ) },
    // Less text (PRD 0.57): the stepper with its step word, who it waits on as avatars and a clock; the plain sentence,
    // pause cause included, is the tooltip and the screen reader text.
    { key: "where", header: t("reqs.col.where"), mobile: "meta", className: "w-96", cell: (r) => {
      const sentence = whereWords(t, r);
      return (
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="inline-flex"><RequestWhere sentence={sentence} steps={plainSteps(r.run as unknown as RunState)} you={r.waitingFor?.you ?? false} names={r.waitingFor?.names ?? []} updatedAt={Date.parse(r.updatedAt)} now={now} /></span>
          </TooltipTrigger>
          <TooltipContent side="bottom" className="max-w-72">{sentence}</TooltipContent>
        </Tooltip>
      );
    } },
    { key: "by", header: t("reqs.col.by"), mobile: "hidden", className: "w-40", cell: (r) => <span className="whitespace-nowrap text-body-sm text-fg">{r.requesterName ?? (USER_ID.test(r.requester) ? t("reqs.unknownPerson") : r.requester)}</span> },
    // The clock in "Where it is now" says it (PRD 0.57); the column stays in Columns for sorting by its header.
    { key: "updatedAt", header: t("reqs.col.updated"), sortable: true, defaultHidden: true, mobile: "hidden", className: "w-32", cell: (r) => <RelativeTime at={Date.parse(r.updatedAt)} /> },
  ];
}

/**
 * Requests (PRD 12.4, decision 0.31, mockup menu-lima; 1.53, tiga-menu): every request for a change the caller may read across their projects, Mine or
 * All (a product's plan is on Planning, and here only through the sidebar's Now links), filtered by status; the top bar's project narrows it. Each row opens the run.
 */
export function AidlcRequestsScreen() {
  const t = useT();
  const { selected } = useBar();
  const def = useMemo(() => AIDLC_REQUESTS(selected), [selected]);
  const q = useTableQuery<AidlcRequestRowDto, AidlcRequestFilters>(def);
  useAidlcReadAgain(30);
  const counts = (q.query.data as AidlcRequestPage | undefined)?.counts;
  const tab: Tab = q.state.tab === "all" ? "all" : "mine";
  const now = useNow();
  const columns = requestColumns(t, now);
  const filtered = !!(q.state.q || q.state.status || q.state.kind === "all");
  const statusOptions = STATUSES.map((s) => ({ value: s, label: t(`reqs.status.${s}`) }));
  const fields = [
    { key: "q", label: t("reqs.searchField") },
    { key: "status", label: t("reqs.statusFilter"), multiple: true, format: (v: string) => ((STATUSES as readonly string[]).includes(v) ? t(`reqs.status.${v as (typeof STATUSES)[number]}`) : v) },
    { key: "kind", label: t("reqs.kind"), format: () => t("reqs.kindAll") },
  ] as const;
  return (
    // U5 (PRD l.759): the page head with its line, 24 px between stacked cards, Mine and All as the card's head.
    <div className="grid gap-6">
      <PageHeader title={t("reqs.title")} description={t("ui.list.reqs.lead")} actions={<NewRequest />} />
      <FilterSurface>
        {q.staleError && <StaleNotice q={q.query} />}
        <FilterLayout<typeof DEFAULTS> search={{ key: "q", label: t("reqs.search"), placeholder: t("reqs.searchPlaceholder"), quietLabel: true }} busy={q.paging.busy}
          values={{ q: q.state.q, status: q.state.status, kind: q.state.kind }} defaults={DEFAULTS} fields={fields} onApply={(v, o) => q.set(v, o)}
          filters={(draft, patch) => (
            <FilterChecks label={t("reqs.statusFilter")} value={draft.status} options={withCounts(statusOptions, counts ? { running: counts.running, waiting: counts.waiting, parked: counts.parked, done: counts.done } : undefined)} onChange={(status) => patch({ status })} />
          )}>
          {({ summary }) => (
            <Panel flush size="roomy" title={t(`reqs.tab.${tab}`)}
              tabs={<Segmented look="tabs" label={t("reqs.tabs")} value={tab} onChange={(v) => q.set({ tab: v })} options={TABS.map((v) => ({ value: v, label: t(`reqs.tab.${v}`), count: counts?.[v] }))} />}
              toolbar={<Toolbar end={<><SavedViewsMenu /><ColumnsMenu columns={columns} hidden={q.hidden} onChange={q.setHidden} /></>}>{null}</Toolbar>}>
              {summary}
              <DataTable label={t("reqs.title")} columns={columns} hidden={q.hidden} rows={q.rows} rowKey={(r) => r.id} loading={q.loading}
                sort={q.sort} onSortChange={q.onSortChange} paging={q.paging}
                error={q.loadError ? listError(t, q.loadError, t("reqs.failed"), () => void q.query.refetch()) : null}
                empty={filtered
                  ? { icon: LogIcon, art: stateArt("search"), title: t("ui.list.reqs.noMatch"), description: t("ui.list.noMatchText"), action: <ClearFilters onClear={() => q.set(DEFAULTS)} /> }
                  : { icon: LogIcon, art: stateArt("request"), title: t(`reqs.empty.${tab}`), description: t(`reqs.emptyText.${tab}`) }} />
            </Panel>
          )}
        </FilterLayout>
      </FilterSurface>
    </div>
  );
}
