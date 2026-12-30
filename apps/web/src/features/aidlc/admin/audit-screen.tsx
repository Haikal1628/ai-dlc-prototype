"use client";

import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { AUDIT_GATES, type AuditGate, DECISION_DAYS, DECISION_OUTCOMES, type DecisionOutcome, DECISION_WEEKS, type DecisionWeeks, seriesOf } from "@starterkit/shared/aidlc/admin-decisions";
import { CSV_MAX_ROWS } from "@starterkit/shared/audit";
import type { AdminDecisionDto, AdminDecisionsDto } from "@starterkit/shared/contracts/aidlc-admin";
import { BarChart, ChartLegend, legendItems } from "@starterkit/ui/charts";
import { Avatar, type Column, ColumnsMenu, DataTable, EmptyState, ErrorState, FilterChecks, FilterLayout, FilterSurface, InfoTip, Panel, Segmented, StatTile, StatTiles, Toolbar, Truncate } from "@starterkit/ui/ds";
import { formatNumber } from "@starterkit/ui/lib/format";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { Icon, type IconData } from "@starterkit/ui/ui/icon";
import { ArrowRightIcon, ColumnChartIcon, CommentIcon, LogIcon, RankedListIcon, SuccessIcon, SuggestedIcon, TimeIcon } from "@starterkit/ui/ui/icons";
import { LoadingShape, type Section } from "@/components/route-skeleton";
import { SavedViewsMenu } from "@/components/saved-views-menu";
import { AuditTabs } from "@/components/shell/audit-tabs";
import { PageHeader } from "@/components/shell/page-header";
import { useTableQuery } from "@/lib/client/use-table-query";
import { ADMIN_DECISIONS, type AdminDecisionFilters, decisionWeeks } from "@/lib/shared/queries";
import { panelCount } from "../components/count";
import { ClearFilters } from "../components/clear-filters";
import { listError } from "../list-error";
import { agoText } from "../components/status-line";
import { useNow } from "../store";
import { StaleNotice } from "../components/stale-notice";
import type { T } from "../i18n";
import { useT } from "../i18n/lang";
import { deciderName, type AuditCard, auditCards, busiestWeek, gateName, OUTCOME_INK, SERIES_DOT, weekSeries, whoLine } from "./audit-model";
import { ExportCsv } from "./export-csv";
import { useAdminDecisions } from "./use-admin-insights";

// The panel and its dialog (focus scope) load when a row opens it, outside the page's first load (DEC-040, as KillDialog).
const DecisionPanel = dynamic(() => import("./decision-panel").then((m) => m.DecisionPanel), { ssr: false });

/** /aidlc/admin/audit: the header, the tabs, four cards, the chart and Who decided most, then All decisions. */
const ADMIN_AUDIT_SHAPE: readonly Section[] = [
  { kind: "header", h: 70 }, { kind: "bar", h: 36 }, { kind: "kpi", h: 120, count: 4 }, { kind: "panels", panels: [[6, 300], [6, 300]] }, { kind: "table", chrome: 56, rows: 6 },
];

const ICON: Record<AuditCard, IconData> = { taken: SuccessIcon, noComment: CommentIcon, against: SuggestedIcon, escalated: TimeIcon };
const DEFAULTS = { q: "", kind: "", outcome: "", personId: "" };
/** A kind's dot in its chart series' colour (the legend's order), so the table reads with the chart. */
const runHref = (id: string) => `/aidlc/requests/${encodeURIComponent(id)}`;
/** The open decision lives in the URL (`?decision=<id>`), so a link opens the same panel. */
const DECISION_PARAM = "decision";

/** "All decisions" (Q11): when, the request, the kind, what it did, who, their words and whether it followed the AI. */
export function decisionColumns(t: T, open: (r: AdminDecisionDto) => void, live: (r: AdminDecisionDto) => string | null): Column<AdminDecisionDto>[] {
  return [
    { key: "decidedAt", header: t("admin.audit.col.when"), sortable: true, mobile: "meta", className: "w-36", cell: (r) => {
      const ago = live(r);
      return ago
        ? <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-body-sm font-medium text-primary"><span aria-hidden="true" className="size-1.5 rounded-full bg-primary motion-safe:animate-pulse" />{ago}</span>
        : <span className="whitespace-nowrap text-body-sm text-fg">{t.dateTime(Date.parse(r.decidedAt))}</span>;
    } },
    { key: "request", header: t("admin.audit.col.request"), mobile: "title", hideable: false, className: "min-w-56", cell: (r) => (
      <span className="grid gap-0.5">
        <Truncate title={r.title}><span className="text-body text-fg"><span className="font-mono text-body-sm text-fg-3">#{r.number}</span> {r.title}</span></Truncate>
        <span className="text-caption text-fg-3">{r.projectName}</span>
      </span>
    ) },
    { key: "gate", header: t("admin.audit.col.decision"), mobile: "meta", className: "w-36", cell: (r) => (
      <span className="inline-flex items-baseline gap-1.5 text-body-sm text-fg"><span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${SERIES_DOT[seriesOf(r.gate)]}`} />{gateName(t, r.gate)}</span>
    ) },
    { key: "outcome", header: t("admin.audit.col.outcome"), mobile: "meta", className: "w-28", cell: (r) => (r.outcome
      ? <span className={`whitespace-nowrap text-body-sm font-medium ${OUTCOME_INK[r.outcome]}`}>{t(`admin.audit.outcome.${r.outcome}`)}</span>
      : <span className="text-body-sm text-fg-3">{t("admin.dash")}</span>) },
    { key: "who", header: t("admin.audit.col.who"), headerCell: <span className="inline-flex items-center gap-1">{t("admin.audit.col.who")}<RoleNow /></span>, mobile: "meta", className: "w-44", cell: (r) => (
      <span className="flex items-center gap-2">
        <Avatar name={deciderName(t, r.personName)} seed={r.personId} size={28} />
        <span className="grid min-w-0">
          <span className="whitespace-nowrap text-body-sm text-fg">{deciderName(t, r.personName)}</span>
          <span className="text-caption text-fg-3">{whoLine(t, r)}</span>
        </span>
      </span>
    ) },
    { key: "reason", header: t("admin.audit.col.reason"), mobile: "hidden", className: "w-52 min-w-40", cell: (r) => <ReasonText t={t} r={r} /> },
    { key: "suggestion", header: t("admin.audit.col.suggestion"), mobile: "hidden", className: "w-32", cell: (r) => (
      <span className={`whitespace-nowrap text-body-sm ${r.suggestion === "none" ? "text-fg-3" : "text-fg"}`}>{t(`admin.audit.suggestion.${r.suggestion}`)}</span>
    ) },
    { key: "view", header: t("admin.view"), headerCell: <span className="sr-only">{t("admin.view")}</span>, mobile: "hidden", hideable: false, align: "right", className: "w-20", cell: (r) => (
      <button type="button" data-slot="decision-view" onClick={() => open(r)} aria-label={t("admin.audit.openOne", { n: String(r.number) })}
        className="inline-flex cursor-pointer items-center gap-1 text-body-sm font-medium text-fg hover:underline">
        {t("admin.view")}<Icon icon={ArrowRightIcon} className="size-4" />
      </button>
    ) },
  ];
}

/** The option picked for the AI's question; else the person's words in quotes; none, said so, and for an approval also that it went through quickly. */
function ReasonText({ t, r }: { t: T; r: Pick<AdminDecisionDto, "reason" | "gate" | "outcome" | "answer"> }) {
  // Three lines at most, so one long reason never stretches its row; View shows it whole.
  const words = r.answer !== null ? t("admin.audit.answered", { text: r.answer }) : r.reason ? t("admin.audit.quoted", { text: r.reason }) : null;
  if (words) return <span className="line-clamp-3 text-body-sm text-fg" title={words}>{words}</span>;
  const approval = (r.gate === "g1" || r.gate === "g2") && r.outcome === "approved";
  return (
    <span className="grid">
      <span className="text-body-sm italic text-fg-3">{t("admin.audit.noReason")}</span>
      {approval && <span className="text-caption text-fg-3">{t("admin.audit.quick")}</span>}
    </span>
  );
}

/** "Who decided most": at most five people, their role and a bar against the first. */
function TopDeciders({ d }: { d: AdminDecisionsDto }) {
  const t = useT();
  const max = Math.max(1, ...d.topDeciders.map((x) => x.count));
  return (
    <Panel size="roomy" className="xl:col-span-5" title={t("admin.audit.who")} actions={<span className="inline-flex items-center gap-1 text-body-sm text-fg-3">{t("admin.audit.lastDays", { n: String(DECISION_DAYS) })}<RoleNow /></span>}>
      {d.topDeciders.length ? (
        <ol className="m-0 grid list-none gap-3 p-0">
          {d.topDeciders.map((x) => (
            <li key={x.personId} className="grid grid-cols-[auto_minmax(0,9rem)_minmax(0,1fr)_auto] items-center gap-3">
              <Avatar name={deciderName(t, x.name)} seed={x.personId} size={28} />
              <span className="grid min-w-0">
                <span className="text-body-sm text-fg"><Truncate title={deciderName(t, x.name)}>{deciderName(t, x.name)}</Truncate></span>
                <span className="text-caption text-fg-3">{whoLine(t, { role: x.role, roleNow: x.roleNow, viaEscalation: false, slaHours: 0 })}</span>
              </span>
              <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-tray">
                <span className="striped block h-full rounded-full bg-fg" style={{ width: `${Math.round((x.count / max) * 100)}%` }} />
              </span>
              <span className="text-body-sm tabular-nums text-fg">{formatNumber(x.count)}</span>
            </li>
          ))}
        </ol>
      ) : <EmptyState icon={RankedListIcon} title={t("admin.audit.whoEmpty", { n: String(DECISION_DAYS) })} description={t("admin.audit.whoEmptyText")} />}
    </Panel>
  );
}

/** The role beside each name is what the person decided as; a decision from before that was kept says it is their role now. */
function RoleNow() {
  const t = useT();
  return <InfoTip label={t("admin.audit.roleNow.title")}>{t("admin.audit.roleNow")}</InfoTip>;
}

/** "Decisions per week", stacked by kind, the busiest week named under it; Last 5 or 12 weeks in the URL. */
function PerWeek({ d, onWeeks }: { d: AdminDecisionsDto; onWeeks: (w: DecisionWeeks) => void }) {
  const t = useT();
  const series = weekSeries(t, d);
  const top = busiestWeek(d);
  return (
    <Panel size="roomy" className="xl:col-span-7" title={t("admin.audit.perWeek")}
      actions={<Segmented<DecisionWeeks> label={t("admin.audit.weeks.label")} value={d.weeks} onChange={onWeeks} options={DECISION_WEEKS.map((w) => ({ value: w, label: t(`admin.audit.weeks.${w}`) }))} />}>
      {top ? (
        <div className="grid gap-3">
          <BarChart label={t("admin.audit.perWeek")} format={(v) => formatNumber(v)} hideLegend stacked categories={d.perWeek.map((w) => t.date(Date.parse(`${w.start}T00:00:00+07:00`)))} series={series} />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="m-0 text-body-sm text-fg-2">{t(top.total === 1 ? "admin.audit.busiestOne" : "admin.audit.busiest", { day: t.date(Date.parse(`${top.start}T00:00:00+07:00`)), n: formatNumber(top.total) })}</p>
            <ChartLegend items={legendItems(series)} />
          </div>
        </div>
      ) : <EmptyState icon={ColumnChartIcon} title={t("admin.audit.noWeeks")} description={t("admin.audit.noWeeksText")} />}
    </Panel>
  );
}

/**
 * Audit / Run decisions (Q11, PRD "Area admin", mockup audit-run-decisions): every decision a person took on the AI's
 * work, read only. Four cards over the last 30 days, the decisions per week, who decided most, and All decisions with
 * its filters, Export CSV and a side panel with what was in front of the person.
 */
export function AdminAuditScreen() {
  const t = useT();
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const weeks = decisionWeeks(sp.get("weeks"));
  const q = useAdminDecisions(weeks);
  const list = useTableQuery<AdminDecisionDto, AdminDecisionFilters>(ADMIN_DECISIONS);
  const skeleton = useDelayedFlag(!q.data && !q.error);
  const busy = useDelayedFlag(q.isFetching && q.isPlaceholderData);
  const openId = sp.get(DECISION_PARAM);
  const setParam = (k: string, v: string | null) => {
    const next = new URLSearchParams(sp.toString());
    if (v === null) next.delete(k); else next.set(k, v);
    router.replace(`${path}${next.size ? `?${next}` : ""}`, { scroll: false });
  };
  // A decision taken since the page opened reads "less than a minute ago" with a dot (mockup "Just now"); a reload clears it.
  // Its own clock reading: the shared clock keeps its last value while nothing on screen uses it.
  const now = useNow();
  const [opened] = useState(() => Date.now());
  const columns = decisionColumns(t, (r) => setParam(DECISION_PARAM, r.id), (r) => (opened && Date.parse(r.decidedAt) > opened ? agoText(t, Math.max(0, now - Date.parse(r.decidedAt))) : null));
  const header = <PageHeader title={t("admin.audit.title")} description={t("admin.audit.lead")} actions={q.data && <ExportCsv path={ADMIN_DECISIONS.path} filterQuery={list.filterQuery} total={list.total ?? 0} file="run-decisions.csv"
    words={{ none: t("admin.audit.exportNone"), failed: t("admin.audit.exportFailed"), note: (n) => t("admin.audit.exportNote", { n }) }} />} />;
  if (q.error && !q.data) {
    return (
      // U14: the centred error with the list's words and Try again.
      <div className="grid gap-6">
        {header}
        <Panel size="roomy"><ErrorState {...listError(t, q.error, t("admin.loadFailed"), () => void q.refetch())} /></Panel>
      </div>
    );
  }
  const d = q.data;
  if (!d || skeleton) return <LoadingShape sections={ADMIN_AUDIT_SHAPE} shown={skeleton} />;
  const filtered = !!(list.state.q || list.state.kind || list.state.outcome || list.state.personId);
  const kinds = AUDIT_GATES.map((g) => ({ value: g, label: gateName(t, g) }));
  const outcomes = DECISION_OUTCOMES.map((o) => ({ value: o, label: t(`admin.audit.outcome.${o}`) }));
  const people = d.people.map((p) => ({ value: p.id, label: deciderName(t, p.name) }));
  const word = <V extends string>(all: readonly V[], name: (v: V) => string) => (v: string) => ((all as readonly string[]).includes(v) ? name(v as V) : v);
  return (
    // U5: the lead line is the page head's description; 24 px between parts.
    <div className="grid gap-6" aria-busy={busy || undefined}>
      {header}
      {q.error && <StaleNotice q={q} />}
      <AuditTabs current="decisions" words={{ label: t("admin.audit.tabs"), decisions: t("admin.audit.tab.decisions"), activity: t("admin.audit.tab.activity") }} />
      <StatTiles className="lg:grid-cols-4 lg:grid-flow-row">
        {auditCards(t, d).map((c) => (
          <div key={c.key} data-slot={`audit-${c.key}`} className="grid">
            <StatTile wrapLabel icon={ICON[c.key]} label={c.label} value={c.value} lead={c.lead} caption={c.caption} delta={c.delta} />
          </div>
        ))}
      </StatTiles>
      <div className="grid gap-4 xl:grid-cols-12">
        <PerWeek d={d} onWeeks={(w) => setParam("weeks", w === "5w" ? null : w)} />
        <TopDeciders d={d} />
      </div>
      <FilterSurface>
        {list.staleError && <StaleNotice q={list.query} />}
        <FilterLayout<typeof DEFAULTS> search={{ key: "q", label: t("admin.audit.search"), placeholder: t("admin.audit.searchPlaceholder"), quietLabel: true }} busy={list.paging.busy}
          values={{ q: list.state.q, kind: list.state.kind, outcome: list.state.outcome, personId: list.state.personId }} defaults={DEFAULTS}
          fields={[
            { key: "q", label: t("admin.audit.searchField") },
            { key: "kind", label: t("admin.audit.col.decision"), multiple: true, format: word<AuditGate>(AUDIT_GATES, (g) => gateName(t, g)) },
            { key: "outcome", label: t("admin.audit.col.outcome"), multiple: true, format: word<DecisionOutcome>(DECISION_OUTCOMES, (o) => t(`admin.audit.outcome.${o}`)) },
            { key: "personId", label: t("admin.audit.col.who"), multiple: true, format: (v: string) => people.find((p) => p.value === v)?.label ?? v },
          ]}
          onApply={(v, o) => list.set(v, o)}
          filters={(draft, patch) => (
            <>
              <FilterChecks label={t("admin.audit.col.decision")} value={draft.kind} options={kinds} onChange={(kind) => patch({ kind })} />
              <FilterChecks label={t("admin.audit.col.outcome")} value={draft.outcome} options={outcomes} onChange={(outcome) => patch({ outcome })} />
              <FilterChecks label={t("admin.audit.col.who")} value={draft.personId} options={people} onChange={(personId) => patch({ personId })} />
            </>
          )}>
          {({ summary }) => (
            <Panel flush size="roomy" title={t("admin.audit.all")} count={panelCount(list.total, list.totalCapped)}
              toolbar={<Toolbar end={<><SavedViewsMenu /><ColumnsMenu columns={columns} hidden={list.hidden} onChange={list.setHidden} /></>}>{null}</Toolbar>}
              footnote={t("admin.audit.exportNote", { n: formatNumber(CSV_MAX_ROWS) })}>
              {summary}
              <DataTable label={t("admin.audit.all")} columns={columns} hidden={list.hidden} rows={list.rows} rowKey={(r) => r.id} loading={list.loading} {...list.flashNew}
                isSelected={(r) => r.id === openId} sort={list.sort} onSortChange={list.onSortChange} paging={list.paging}
                error={list.loadError ? listError(t, list.loadError, t("admin.loadFailed"), () => void list.query.refetch()) : null}
                empty={filtered
                  ? { icon: LogIcon, title: t("admin.audit.noMatch"), description: t("ui.list.noMatchText"), action: <ClearFilters onClear={() => list.set(DEFAULTS)} /> }
                  : { icon: LogIcon, title: t("admin.audit.none"), description: t("admin.audit.noneText") }} />
            </Panel>
          )}
        </FilterLayout>
      </FilterSurface>
      {openId && <DecisionPanel id={openId} onClose={() => setParam(DECISION_PARAM, null)} returnFocus={() => document.querySelector<HTMLElement>(`[data-key="${CSS.escape(openId)}"] [data-slot=decision-view]`)} runHref={runHref} />}
    </div>
  );
}
