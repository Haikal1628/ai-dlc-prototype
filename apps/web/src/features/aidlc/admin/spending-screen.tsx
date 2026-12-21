"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { SPEND_OUTCOMES, type SpendOutcome } from "@starterkit/shared/aidlc/admin-spending";
import type { AdminSpendRequestDto } from "@starterkit/shared/contracts/aidlc-admin";
import { BarChart, BreakdownCard, ChartLegend, legendItems } from "@starterkit/ui/charts";
import { BlockedButton, type Column, ColumnsMenu, DataTable, EmptyState, FilterChecks, FilterLayout, FilterSurface, Panel, StatTile, StatTiles, Toolbar, Truncate } from "@starterkit/ui/ds";
import { CSV_MAX_ROWS } from "@starterkit/shared/audit";
import { formatDate, formatNumber } from "@starterkit/ui/lib/format";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { toast } from "@starterkit/ui/ui/toast";
import { Icon, type IconData } from "@starterkit/ui/ui/icon";
import { ArrowRightIcon, InfoIcon, ColumnChartIcon, ExportIcon, LogIcon, TimeIcon, WarningIcon } from "@starterkit/ui/ui/icons";
import { Tooltip, TooltipContent, TooltipTrigger } from "@starterkit/ui/ui/tooltip";
import { LoadingShape, type Section } from "@/components/route-skeleton";
import { SavedViewsMenu } from "@/components/saved-views-menu";
import { errorText } from "@/lib/client/api";
import { useTableQuery } from "@/lib/client/use-table-query";
import { ADMIN_SPEND_REQUESTS, type AdminSpendFilters } from "@/lib/shared/queries";
import { panelCount } from "../components/count";
import { StaleNotice } from "../components/stale-notice";
import type { T } from "../i18n";
import { useT } from "../i18n/lang";
import { overCap, usdText } from "../run-page";
import { InsightsFailed, InsightsFrame, useGoneProject, useInsightsUrl } from "./insights-frame";
import { type SpendCard, spendCards, overLine } from "./spending-model";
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

/** "Cost per request" (PRD 1.20): the request, what happened, its cost against its limit, the tries, the costliest step. */
export function spendColumns(t: T): Column<AdminSpendRequestDto>[] {
  return [
    { key: "number", header: "#", sortable: true, defaultHidden: true, mobile: "meta", cell: (r) => <span className="font-mono text-body-sm text-fg-2">#{r.number}</span> },
    { key: "request", header: t("admin.spend.col.request"), mobile: "title", hideable: false, className: "min-w-56", cell: (r) => (
      <span className="grid gap-0.5">
        <Truncate title={r.title}><span className="text-body text-fg"><span className="font-mono text-body-sm text-fg-3">#{r.number}</span> {r.title}</span></Truncate>
        <span className="text-caption text-fg-3">{r.projectName}</span>
      </span>
    ) },
    { key: "outcome", header: t("admin.spend.col.outcome"), mobile: "meta", cell: (r) => <span className={`whitespace-nowrap text-body-sm font-medium ${OUTCOME_INK[r.outcome]}`}>{t(`admin.spend.outcome.${r.outcome}`)}</span> },
    { key: "cost", header: t("admin.spend.col.cost"), mobile: "meta", cell: (r) => {
      const over = overCap(r.costUsd, r.capUsd);
      const share = r.capUsd > 0 ? Math.min(1, r.costUsd / r.capUsd) : 0;
      return (
        <span className="flex items-center gap-3 whitespace-nowrap">
          <span className="w-16 tabular-nums text-body-sm text-fg">{r.costLowerBound ? t("admin.spend.atLeast", { usd: usdText(r.costUsd) }) : usdText(r.costUsd)}</span>
          <span aria-hidden="true" className="h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-tray">
            <span className={`striped block h-full rounded-full ${over ? "bg-degraded-mark" : "bg-fg"}`} style={{ width: `${Math.round(share * 100)}%` }} />
          </span>
          <span className="sr-only">{t("admin.spend.ofCap", { usd: usdText(r.capUsd) })}</span>
        </span>
      );
    } },
    { key: "tries", header: t("admin.spend.col.tries"), mobile: "meta", cell: (r) => <span className="whitespace-nowrap tabular-nums text-body-sm text-fg">{r.tries === 1 ? t("admin.spend.tryOne") : t("admin.spend.tries", { n: String(r.tries) })}</span> },
    // Engine gap H6: the cost of each step is not reported yet, so the costliest step can't be named.
    { key: "most", header: t("admin.spend.col.most"), mobile: "hidden", cell: () => <span className="whitespace-nowrap text-body-sm text-fg-3">{t("admin.dash")}</span> },
    { key: "updatedAt", header: t("admin.spend.col.updated"), sortable: true, defaultHidden: true, mobile: "hidden", cell: (r) => <span className="whitespace-nowrap text-body-sm text-fg-2">{formatDate(Date.parse(r.updatedAt))}</span> },
    { key: "view", header: t("admin.view"), headerCell: <span className="sr-only">{t("admin.view")}</span>, mobile: "hidden", hideable: false, align: "right", cell: (r) => (
      <Link href={runHref(r.id)} aria-label={t("admin.open", { name: `#${r.number} ${r.title}` })} className="inline-flex items-center gap-1 text-body-sm font-medium text-fg hover:underline">
        {t("admin.view")}<Icon icon={ArrowRightIcon} className="size-4" />
      </Link>
    ) },
  ];
}

/** Export CSV (the audit pages' pattern): the table's filters as a file, pending on its button, the result as a toast. */
function ExportCsv({ path, filterQuery, total }: { path: string; filterQuery: string; total: number }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const blocked = total === 0 ? t("admin.spend.exportNone") : null;
  async function run() {
    setBusy(true);
    try {
      const name = await (await import("@/lib/client/download")).download(`${path}?${filterQuery}&format=csv`, "cost-per-request.csv");
      toast(t("admin.spend.exported", { name }), { description: t("admin.spend.exportNote", { n: formatNumber(CSV_MAX_ROWS) }) });
    } catch (e) {
      toast.error(t("admin.spend.exportFailed"), { description: errorText(e) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <BlockedButton variant="secondary" reason={blocked} aria-disabled={busy || undefined} onClick={() => { if (!busy && !blocked) void run(); }}>
      <Icon icon={ExportIcon} />{busy ? t("admin.spend.exporting") : t("admin.spend.export")}
    </BlockedButton>
  );
}

/**
 * Insights / Spending (Q10, PRD 1.20, mockup insights-spending): what the AI costs, where the money goes and how close it
 * is to the day limit, a status only. The same choices as Results (kind, project, range), in the URL.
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
  if (q.error && !q.data && !gone) return <InsightsFailed onRetry={() => void q.refetch()} />;
  const d = q.data;
  if (!d || skeleton) return <LoadingShape sections={ADMIN_SPENDING_SHAPE} shown={skeleton} />;
  const spent = d.days.some((x) => x.usd > 0);
  const cards = spendCards(t, d, !!url.st.projectId || d.projects.length === 1);
  const columns = spendColumns(t);
  const outcomes = SPEND_OUTCOMES.map((o) => ({ value: o, label: t(`admin.spend.outcome.${o}`) }));
  const filtered = !!(list.state.q || list.state.outcome);
  const limit = usdText(d.limitUsd);
  const perDay = [
    { label: t("admin.spend.within"), values: d.days.map((x) => (x.over ? null : x.usd)), tone: "neutral" as const },
    { label: t("admin.spend.past"), values: d.days.map((x) => (x.over ? x.usd : null)), tone: "degraded" as const },
  ];
  return (
    <InsightsFrame tab="spending" url={url} data={d} practice={d.kind === "practice" && spent} busy={busy} stale={q.error && !gone ? <StaleNotice q={q} /> : null}>
      {!d.projects.length ? (
        <Panel><EmptyState icon={ColumnChartIcon} title={t("admin.noProjects.title")} description={t("admin.noProjects.text")} /></Panel>
      ) : (
        <>
          <StatTiles className="lg:grid-cols-4 lg:grid-flow-row">
            {cards.map((c) => {
              const tile = <StatTile wrapLabel icon={ICON[c.key]} label={c.label} value={c.value} unit={c.unit} caption={c.caption} delta={c.delta} progress={c.progress} />;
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
            <Panel className="xl:col-span-7" icon={ColumnChartIcon} title={t("admin.spend.perDay")} description={t("admin.spend.perDayNote", { usd: limit })}
              actions={spent ? <ChartLegend items={legendItems(perDay)} /> : undefined}>
              {spent ? (
                <div className="grid gap-3">
                  <BarChart label={t("admin.spend.perDay")} format={usdText} hideLegend stacked categories={d.days.map((x) => formatDate(Date.parse(x.day)))}
                    series={perDay} thresholds={[{ value: d.limitUsd, label: t("admin.spend.limitLine", { usd: limit }), tone: "degraded" }]} />
                  <p className="m-0 text-body-sm text-fg-2">{overLine(t, d, (day) => formatDate(Date.parse(day)))}</p>
                </div>
              ) : <EmptyState icon={ColumnChartIcon} title={t("admin.spend.noSpend")} description={t("admin.spend.noSpendText")} />}
            </Panel>
            <BreakdownCard className="xl:col-span-5" title={t("admin.spend.where")} parts={[]} otherLabel={t("admin.spend.other")} state="empty" format={usdText}
              icon={InfoIcon} empty={{ title: t("admin.spend.whereEmpty"), description: t("admin.spend.whereEmptyText") }} />
          </div>
          <FilterSurface>
            {list.staleError && <StaleNotice q={list.query} />}
            <FilterLayout<typeof DEFAULTS> search={{ key: "q", label: t("admin.spend.search"), placeholder: t("admin.spend.searchPlaceholder") }} busy={list.paging.busy}
              values={{ q: list.state.q, outcome: list.state.outcome }} defaults={DEFAULTS}
              fields={[
                { key: "q", label: t("admin.spend.searchField") },
                { key: "outcome", label: t("admin.spend.col.outcome"), multiple: true, format: (v: string) => ((SPEND_OUTCOMES as readonly string[]).includes(v) ? t(`admin.spend.outcome.${v as SpendOutcome}`) : v) },
              ]}
              onApply={(v, o) => list.set(v, o)}
              filters={(draft, patch) => <FilterChecks label={t("admin.spend.col.outcome")} value={draft.outcome} options={outcomes} onChange={(outcome) => patch({ outcome })} />}>
              {({ summary }) => (
                <Panel flush icon={LogIcon} title={t("admin.spend.perRequest")} count={panelCount(list.total, list.totalCapped)}
                  toolbar={<Toolbar end={<><SavedViewsMenu /><ColumnsMenu columns={columns} hidden={list.hidden} onChange={list.setHidden} /><ExportCsv path={def.path} filterQuery={list.filterQuery} total={list.total ?? 0} /></>}>{null}</Toolbar>}
                  footnote={t("admin.spend.exportNote", { n: formatNumber(CSV_MAX_ROWS) })}>
                  {summary}
                  <DataTable label={t("admin.spend.perRequest")} columns={columns} hidden={list.hidden} rows={list.rows} rowKey={(r) => r.id} loading={list.loading}
                    sort={list.sort} onSortChange={list.onSortChange} paging={list.paging}
                    error={list.loadError ? { title: t("admin.loadFailed"), cause: errorText(list.loadError), onRetry: () => void list.query.refetch() } : null}
                    empty={filtered
                      ? { icon: LogIcon, title: t("admin.spend.noMatch"), description: t("admin.spend.noMatchText") }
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
