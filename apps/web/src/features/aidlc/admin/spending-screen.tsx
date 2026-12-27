"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { SPEND_OUTCOMES, type SpendOutcome } from "@starterkit/shared/aidlc/spend-outcomes";
import type { AdminSpendRequestDto } from "@starterkit/shared/contracts/aidlc-admin";
import { BarChart, BreakdownCard, type ChartView, ChartViewToggle } from "@starterkit/ui/charts";
import { type Column, ColumnsMenu, DataTable, EmptyState, FilterChecks, FilterLayout, FilterSurface, Panel, StatTile, StatTiles, Toolbar, Truncate } from "@starterkit/ui/ds";
import { CSV_MAX_ROWS } from "@starterkit/shared/audit";
import { formatNumber } from "@starterkit/ui/lib/format";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { Icon, type IconData } from "@starterkit/ui/ui/icon";
import { ArrowRightIcon, ColumnChartIcon, LogIcon, TimeIcon, WarningIcon } from "@starterkit/ui/ui/icons";
import { Tooltip, TooltipContent, TooltipTrigger } from "@starterkit/ui/ui/tooltip";
import { LoadingShape, type Section } from "@/components/route-skeleton";
import { SavedViewsMenu } from "@/components/saved-views-menu";
import { useTableQuery } from "@/lib/client/use-table-query";
import { ADMIN_SPEND_REQUESTS, type AdminSpendFilters } from "@/lib/shared/queries";
import { panelCount } from "../components/count";
import { ClearFilters } from "../components/clear-filters";
import { listError } from "../list-error";
import { StaleNotice } from "../components/stale-notice";
import type { T } from "../i18n";
import { useT } from "../i18n/lang";
import { usdText } from "../usd";
import { ExportCsv } from "./export-csv";
import { InsightsFailed, InsightsFrame, useGoneProject, useInsightsUrl } from "./insights-frame";
import { agentName, agentParts, type SpendCard, spendCards } from "./spending-model";
import { useAdminSpending } from "./use-admin-insights";

/** /aidlc/admin/costs: the header, the filters, four cards, the two charts and the Cost per request table. */
export const ADMIN_SPENDING_SHAPE: readonly Section[] = [
  { kind: "header", h: 70 }, { kind: "bar", h: 36 }, { kind: "kpi", h: 140, count: 4 }, { kind: "panels", panels: [[6, 320], [6, 320]] }, { kind: "table", chrome: 56, rows: 6 },
];

const ICON: Record<SpendCard, IconData> = { today: TimeIcon, period: ColumnChartIcon, cvd: ColumnChartIcon, wasted: WarningIcon };
/** What happened, as coloured text with its words (never colour alone). */
const OUTCOME_INK: Record<SpendOutcome, string> = {
  added: "text-healthy-ink", running: "text-progress-ink", waiting: "text-progress-ink", paused: "text-degraded-ink", rejected: "text-down-ink", stopped: "text-stopped-ink",
};
const DEFAULTS = { q: "", outcome: "" };
const runHref = (id: string) => `/aidlc/requests/${encodeURIComponent(id)}`;

/** "Cost per request" (PRD 1.20, 1.27): the request, what happened, its cost, the tries, the costliest step. */
export function spendColumns(t: T): Column<AdminSpendRequestDto>[] {
  return [
    { key: "number", header: "#", sortable: true, defaultHidden: true, mobile: "meta", align: "right", className: "w-16", cell: (r) => <span className="font-mono text-body-sm text-fg-2">#{r.number}</span> },
    { key: "request", header: t("admin.spend.col.request"), mobile: "title", hideable: false, cell: (r) => (
      <span className="grid gap-0.5">
        <Truncate title={r.title}><span className="text-body text-fg"><span className="font-mono text-body-sm text-fg-3">#{r.number}</span> {r.title}</span></Truncate>
        <span className="text-caption text-fg-3">{r.projectName}</span>
      </span>
    ) },
    { key: "outcome", header: t("admin.spend.col.outcome"), mobile: "meta", className: "w-56", cell: (r) => <span className={`whitespace-nowrap text-body-sm font-medium ${OUTCOME_INK[r.outcome]}`}>{t(`admin.spend.outcome.${r.outcome}`)}</span> },
    { key: "cost", header: t("admin.spend.col.cost"), mobile: "meta", align: "right", className: "w-28", cell: (r) => (
      <span className="whitespace-nowrap tabular-nums text-body-sm text-fg">{r.costLowerBound ? t("admin.spend.atLeast", { usd: usdText(r.costUsd) }) : usdText(r.costUsd)}</span>
    ) },
    { key: "tries", header: t("admin.spend.col.tries"), mobile: "meta", align: "right", className: "w-24", cell: (r) => <span className="whitespace-nowrap tabular-nums text-body-sm text-fg">{r.tries === 1 ? t("admin.spend.tryOne") : t("admin.spend.tries", { n: String(r.tries) })}</span> },
    { key: "most", header: t("admin.spend.col.most"), mobile: "hidden", className: "w-44", cell: (r) => (
      <span className={`whitespace-nowrap text-body-sm ${r.most ? "text-fg" : "text-fg-3"}`}>{r.most ? agentName(t, r.most) : t("admin.spend.mostNone")}</span>
    ) },
    { key: "updatedAt", header: t("admin.spend.col.updated"), sortable: true, defaultHidden: true, mobile: "hidden", className: "w-32", cell: (r) => <span className="whitespace-nowrap text-body-sm text-fg-2">{t.date(Date.parse(r.updatedAt))}</span> },
    { key: "view", header: t("admin.view"), headerCell: <span className="sr-only">{t("admin.view")}</span>, mobile: "hidden", hideable: false, align: "right", className: "w-24", cell: (r) => (
      <Link href={runHref(r.id)} aria-label={t("admin.open", { name: `#${r.number} ${r.title}` })} className="inline-flex items-center gap-1 text-body-sm font-medium text-fg hover:underline">
        {t("admin.view")}<Icon icon={ArrowRightIcon} className="size-4" />
      </Link>
    ) },
  ];
}

/** Spending per day (design's check at 1440): its Chart / Table choice in the card head on the right, not under it. */
export function SpendPerDay({ spent, categories, series, className }: { spent: boolean; categories: string[]; series: { label: string; values: (number | null)[]; tone?: "neutral" }[]; className?: string }) {
  const t = useT();
  const [view, setView] = useState<ChartView>("chart");
  const label = t("admin.spend.perDay");
  return (
    <Panel size="roomy" className={className} title={label} actions={spent ? <ChartViewToggle label={label} value={view} onChange={setView} /> : undefined}>
      {spent ? <BarChart label={label} format={usdText} hideLegend categories={categories} series={series} view={view} onViewChange={setView} />
        : <EmptyState icon={ColumnChartIcon} title={t("admin.spend.noSpend")} description={t("admin.spend.noSpendText")} />}
    </Panel>
  );
}

/**
 * Insights / Spending (Q10, PRD 1.20, mockup insights-spending): what the AI costs and where the money goes, with no limit
 * to set it against (PRD 1.27). The same choices as Results (project, range), in the URL.
 */
export function AdminSpendingScreen() {
  const t = useT();
  const url = useInsightsUrl();
  const q = useAdminSpending(url.st);
  const gone = useGoneProject(url, q.error);
  const def = useMemo(() => ADMIN_SPEND_REQUESTS(url.st), [url.st]);
  const list = useTableQuery<AdminSpendRequestDto, AdminSpendFilters>(def);
  const skeleton = useDelayedFlag(!q.data && !q.error);
  const busy = useDelayedFlag(q.isFetching && q.isPlaceholderData);
  if (q.error && !q.data && !gone) return <InsightsFailed error={q.error} onRetry={() => void q.refetch()} />;
  const d = q.data;
  if (!d || skeleton) return <LoadingShape sections={ADMIN_SPENDING_SHAPE} shown={skeleton} />;
  const spent = d.days.some((x) => x.usd > 0);
  const cards = spendCards(t, d);
  const columns = spendColumns(t);
  const outcomes = SPEND_OUTCOMES.map((o) => ({ value: o, label: t(`admin.spend.outcome.${o}`) }));
  const filtered = !!(list.state.q || list.state.outcome);
  const perDay = [{ label: t("admin.spend.perDay"), values: d.days.map((x) => x.usd), tone: "neutral" as const }];
  return (
    <InsightsFrame tab="spending" url={url} data={d} busy={busy} stale={q.error && !gone ? <StaleNotice q={q} /> : null}>
      {!d.projects.length ? (
        <Panel size="roomy"><EmptyState icon={ColumnChartIcon} title={t("admin.noProjects.title")} description={t("admin.noProjects.text")} /></Panel>
      ) : (
        <>
          <StatTiles className="lg:grid-cols-4 lg:grid-flow-row">
            {cards.map((c) => {
              const tile = <StatTile wrapLabel icon={ICON[c.key]} label={c.label} value={c.value} caption={c.caption} delta={c.delta} />;
              return c.code ? (
                <Tooltip key={c.key}>
                  <TooltipTrigger asChild>
                    <div tabIndex={0} data-slot={`spend-${c.key}`} className="grid rounded-xl outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary">{tile}</div>
                  </TooltipTrigger>
                  <TooltipContent>{c.code}</TooltipContent>
                </Tooltip>
              ) : <div key={c.key} data-slot={`spend-${c.key}`} className="grid">{tile}</div>;
            })}
          </StatTiles>
          <div className="grid gap-4 xl:grid-cols-12">
            <SpendPerDay className="xl:col-span-7" spent={spent} categories={d.days.map((x) => t.date(Date.parse(x.day)))} series={perDay} />
            <BreakdownCard size="roomy" className="xl:col-span-5" title={t("admin.spend.where")} parts={agentParts(t, d)} otherLabel={t("admin.spend.other")} format={usdText}
              empty={{ title: t("admin.spend.whereEmpty"), description: t("admin.spend.whereEmptyText") }}
              footnote={d.costLowerBound ? t("admin.q.cvd.lowerBound") : undefined} />
          </div>
          <FilterSurface>
            {list.staleError && <StaleNotice q={list.query} />}
            <FilterLayout<typeof DEFAULTS> search={{ key: "q", label: t("admin.spend.search"), placeholder: t("admin.spend.searchPlaceholder"), quietLabel: true }} busy={list.paging.busy}
              values={{ q: list.state.q, outcome: list.state.outcome }} defaults={DEFAULTS}
              fields={[
                { key: "q", label: t("admin.spend.searchField") },
                { key: "outcome", label: t("admin.spend.col.outcome"), multiple: true, format: (v: string) => ((SPEND_OUTCOMES as readonly string[]).includes(v) ? t(`admin.spend.outcome.${v as SpendOutcome}`) : v) },
              ]}
              onApply={(v, o) => list.set(v, o)}
              filters={(draft, patch) => <FilterChecks label={t("admin.spend.col.outcome")} value={draft.outcome} options={outcomes} onChange={(outcome) => patch({ outcome })} />}>
              {({ summary }) => (
                <Panel flush size="roomy" title={t("admin.spend.perRequest")} count={panelCount(list.total, list.totalCapped)}
                  toolbar={<Toolbar end={<><SavedViewsMenu /><ColumnsMenu columns={columns} hidden={list.hidden} onChange={list.setHidden} /><ExportCsv path={def.path} filterQuery={list.filterQuery} total={list.total ?? 0} file="cost-per-request.csv"
                    words={{ none: t("admin.spend.exportNone"), failed: t("admin.spend.exportFailed"), note: (n) => t("admin.spend.exportNote", { n }) }} /></>}>{null}</Toolbar>}
                  footnote={t("admin.spend.exportNote", { n: formatNumber(CSV_MAX_ROWS) })}>
                  {summary}
                  <DataTable label={t("admin.spend.perRequest")} columns={columns} hidden={list.hidden} rows={list.rows} rowKey={(r) => r.id} loading={list.loading}
                    sort={list.sort} onSortChange={list.onSortChange} paging={list.paging}
                    error={list.loadError ? listError(t, list.loadError, t("admin.loadFailed"), () => void list.query.refetch()) : null}
                    empty={filtered
                      ? { icon: LogIcon, title: t("admin.spend.noMatch"), description: t("ui.list.noMatchText"), action: <ClearFilters onClear={() => list.set(DEFAULTS)} /> }
                      : { icon: LogIcon, title: t("admin.spend.noRequests"), description: t("admin.spend.noRequestsText") }} />
                </Panel>
              )}
            </FilterLayout>
          </FilterSurface>
        </>
      )}
    </InsightsFrame>
  );
}
