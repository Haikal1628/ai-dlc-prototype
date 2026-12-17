"use client";
import Link from "next/link";
import { useMemo } from "react";
import { plainLine, plainSteps } from "@starterkit/shared/aidlc/plain";
import type { RunState } from "@starterkit/shared/aidlc/run";
import type { AidlcRequestPage, AidlcRequestRowDto } from "@starterkit/shared/contracts/aidlc";
import { type Column, ColumnsMenu, DataTable, FilterChecks, FilterLayout, FilterSurface, Notice, Panel, RelativeTime, Segmented, Toolbar, Truncate } from "@starterkit/ui/ds";
import { LogIcon } from "@starterkit/ui/ui/icons";
import { SavedViewsMenu } from "@/components/saved-views-menu";
import { PageHeader } from "@/components/shell/page-header";
import { errorText } from "@/lib/client/api";
import { useTableQuery } from "@/lib/client/use-table-query";
import { AIDLC_REQUESTS, type AidlcRequestFilters } from "@/lib/shared/queries";
import { withCounts } from "@/lib/shared/table-state";
import { PlainStepper } from "./components/plain-stepper";
import type { T } from "./i18n";
import { useT } from "./i18n/lang";
import { plainLineWords } from "./plain-words";
import { useBar } from "./top-bar";

type Tab = "mine" | "all";
const TABS: readonly Tab[] = ["mine", "all"];
const STATUSES = ["running", "waiting", "parked", "done"] as const;
const DEFAULTS = { q: "", status: "" };
/** A requester the API names by user id; a recorded run keeps the name its log gives. */
const USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const runHref = (id: string) => `/aidlc/requests/${encodeURIComponent(id)}`;

/** The Requests table's columns (mockup menu-lima): the request and project, where it is now, the step, who asked, when it moved. */
function requestColumns(t: T): Column<AidlcRequestRowDto>[] {
  return [
    { key: "number", header: "#", sortable: true, mobile: "lead", cell: (r) => <span className="font-mono text-body-sm text-fg-2">#{r.number}</span> },
    { key: "request", header: t("reqs.col.request"), mobile: "title", hideable: false, className: "min-w-56", cell: (r) => (
      <span className="grid gap-0.5">
        <Truncate title={r.title}><Link href={runHref(r.id)} className="font-medium text-fg underline-offset-2 hover:underline">{r.title}</Link></Truncate>
        <span className="text-caption text-fg-3">{r.projectName}</span>
      </span>
    ) },
    { key: "where", header: t("reqs.col.where"), mobile: "meta", className: "min-w-64", cell: (r) => <span className="text-body-sm text-fg-2">{plainLineWords(t, plainLine(r.run as unknown as RunState), r.waitingFor, r.decidedBy)}</span> },
    { key: "step", header: t("reqs.col.step"), mobile: "meta", className: "min-w-40", cell: (r) => <PlainStepper t={t} steps={plainSteps(r.run as unknown as RunState)} /> },
    { key: "by", header: t("reqs.col.by"), mobile: "hidden", cell: (r) => <span className="whitespace-nowrap text-body-sm text-fg">{r.requesterName ?? (USER_ID.test(r.requester) ? t("reqs.unknownPerson") : r.requester)}</span> },
    { key: "updatedAt", header: t("reqs.col.updated"), sortable: true, mobile: "hidden", cell: (r) => <RelativeTime at={Date.parse(r.updatedAt)} /> },
  ];
}

/**
 * Requests (PRD 12.4, decision 0.31, mockup menu-lima): every request the caller may read across their projects, Mine or
 * All, filtered by status; the top bar's project narrows it. Each row opens the run.
 */
export function AidlcRequestsScreen() {
  const t = useT();
  const { selected } = useBar();
  const def = useMemo(() => AIDLC_REQUESTS(selected), [selected]);
  const q = useTableQuery<AidlcRequestRowDto, AidlcRequestFilters>(def);
  const counts = (q.query.data as AidlcRequestPage | undefined)?.counts;
  const tab: Tab = q.state.tab === "all" ? "all" : "mine";
  const columns = requestColumns(t);
  const filtered = !!(q.state.q || q.state.status);
  const statusOptions = STATUSES.map((s) => ({ value: s, label: t(`reqs.status.${s}`) }));
  const fields = [
    { key: "q", label: t("reqs.searchField") },
    { key: "status", label: t("reqs.statusFilter"), multiple: true, format: (v: string) => ((STATUSES as readonly string[]).includes(v) ? t(`reqs.status.${v as (typeof STATUSES)[number]}`) : v) },
  ] as const;
  return (
    <div className="grid gap-section">
      <PageHeader title={t("reqs.title")} description={t("reqs.description")} />
      <Segmented label={t("reqs.tabs")} value={tab} onChange={(v) => q.set({ tab: v })} options={TABS.map((v) => ({ value: v, label: t(`reqs.tab.${v}`), count: counts?.[v] }))} />
      <FilterSurface>
        {q.staleError && <Notice tone="warn" live>{t("data.stale")}</Notice>}
        <FilterLayout<typeof DEFAULTS> search={{ key: "q", label: t("reqs.search"), placeholder: t("reqs.searchPlaceholder") }} busy={q.paging.busy}
          values={{ q: q.state.q, status: q.state.status }} defaults={DEFAULTS} fields={fields} onApply={(v, o) => q.set(v, o)}
          filters={(draft, patch) => (
            <FilterChecks label={t("reqs.statusFilter")} value={draft.status} options={withCounts(statusOptions, counts ? { running: counts.running, waiting: counts.waiting, parked: counts.parked, done: counts.done } : undefined)} onChange={(status) => patch({ status })} />
          )}>
          {({ summary }) => (
            <Panel flush icon={LogIcon} title={t(`reqs.tab.${tab}`)} count={q.count}
              toolbar={<Toolbar end={<><SavedViewsMenu /><ColumnsMenu columns={columns} hidden={q.hidden} onChange={q.setHidden} /></>}>{null}</Toolbar>}>
              {summary}
              <DataTable label={t("reqs.title")} columns={columns} hidden={q.hidden} rows={q.rows} rowKey={(r) => r.id} loading={q.loading}
                sort={q.sort} onSortChange={q.onSortChange} paging={q.paging}
                error={q.loadError ? { title: t("reqs.failed"), cause: errorText(q.loadError), onRetry: () => void q.query.refetch() } : null}
                empty={filtered
                  ? { icon: LogIcon, title: t("reqs.noMatch"), description: t("reqs.noMatchText") }
                  : { icon: LogIcon, title: t(`reqs.empty.${tab}`), description: t(`reqs.emptyText.${tab}`) }} />
            </Panel>
          )}
        </FilterLayout>
      </FilterSurface>
    </div>
  );
}
