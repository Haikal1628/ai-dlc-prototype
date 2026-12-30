"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { AidlcRequestPage, AidlcRequestRowDto } from "@starterkit/shared/contracts/aidlc";
import { BlockedButton, ChunkBoundary, type Column, ColumnsMenu, DataTable, FilterChecks, FilterLayout, FilterSurface, Panel, RelativeTime, Toolbar, Truncate } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { Icon } from "@starterkit/ui/ui/icon";
import { AddIcon, NavPlansIcon } from "@starterkit/ui/ui/icons";
import { SavedViewsMenu } from "@/components/saved-views-menu";
import { PageHeader } from "@/components/shell/page-header";
import { useTableQuery } from "@/lib/client/use-table-query";
import { AIDLC_PLANS, type AidlcPlanFilters } from "@/lib/shared/queries";
import { withCounts } from "@/lib/shared/table-state";
import { ClearFilters } from "./components/clear-filters";
import { StaleNotice } from "./components/stale-notice";
import { stateArt } from "./components/state-art";
import type { T } from "./i18n";
import { useT } from "./i18n/lang";
import { listError } from "./lists-model";
import { planAbout, planHref, planStatus, type PlanTone } from "./plan-model";
import { useBar, useNewRequest } from "./top-bar";
import { requestable } from "./top-bar-model";
import { useAidlcReadAgain } from "./use-aidlc-home";

// Opens on a press, so it loads then (AGENTS §9).
const NewPlanDialog = dynamic(() => import("./new-plan-dialog").then((m) => m.NewPlanDialog), { ssr: false });

const STATUSES = ["running", "waiting", "parked", "done"] as const;
const DEFAULTS = { q: "", status: "" };
const DOT: Record<PlanTone, string> = { done: "bg-healthy-mark", waiting: "bg-degraded-mark", working: "bg-progress-mark", ended: "bg-fg-3" };

export function planColumns(t: T): Column<AidlcRequestRowDto>[] {
  return [
    { key: "project", header: t("projects.col.project"), mobile: "title", hideable: false, className: "min-w-72", cell: (r) => (
      <span className="grid gap-0.5">
        <Truncate title={r.projectName}><Link href={planHref(r)} className="font-medium text-fg underline-offset-2 hover:underline">{r.projectName}</Link></Truncate>
        <Truncate title={planAbout(t, r)}><span className="text-body-sm text-fg-2">{planAbout(t, r)}</span></Truncate>
      </span>
    ) },
    { key: "status", header: t("plans.col.status"), mobile: "meta", className: "w-96", cell: (r) => {
      const s = planStatus(t, r);
      // No badges (Alvien): a small dot and the words.
      return <span className="flex items-start gap-2 text-body-sm text-fg"><span aria-hidden="true" className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", DOT[s.tone])} />{s.text}</span>;
    } },
    { key: "updatedAt", header: t("reqs.col.updated"), sortable: true, mobile: "hidden", className: "w-32", cell: (r) => <RelativeTime at={Date.parse(r.updatedAt)} /> },
  ];
}

/**
 * Planning (PRD 1.53, mockup tiga-menu): the plan of each app, its product, its screens and the order of its requests.
 * A plan is read and approved on its own page; an approved one opens the project, where its requests are sent one by one.
 * A new app's plan starts with the project (New project); "New plan" is for a project that is already there.
 */
export function AidlcPlansScreen() {
  const t = useT();
  const { projects, selected } = useBar();
  const def = useMemo(() => AIDLC_PLANS(selected), [selected]);
  const q = useTableQuery<AidlcRequestRowDto, AidlcPlanFilters>(def);
  useAidlcReadAgain(30);
  const [making, setMaking] = useState(false);
  const { reason } = useNewRequest();
  const counts = (q.query.data as AidlcRequestPage | undefined)?.counts;
  const columns = planColumns(t);
  const filtered = !!(q.state.q || q.state.status);
  const statusOptions = STATUSES.map((s) => ({ value: s, label: t(`reqs.status.${s}`) }));
  const fields = [
    { key: "q", label: t("reqs.searchField") },
    { key: "status", label: t("reqs.statusFilter"), multiple: true, format: (v: string) => statusOptions.find((o) => o.value === v)?.label ?? v },
  ] as const;
  return (
    <div className="grid gap-6">
      <PageHeader title={t("plans.title")} description={t("plans.lead")} actions={
        <BlockedButton variant="create-solid" size="sm" reason={reason} caption={false} onClick={() => setMaking(true)}><Icon icon={AddIcon} className="size-4" />{t("plans.new")}</BlockedButton>} />
      {making && <ChunkBoundary><NewPlanDialog projects={requestable(projects)} initial={selected} onClose={() => setMaking(false)} /></ChunkBoundary>}
      <FilterSurface>
        {q.staleError && <StaleNotice q={q.query} />}
        <FilterLayout<typeof DEFAULTS> search={{ key: "q", label: t("plans.search"), placeholder: t("plans.search"), quietLabel: true }} busy={q.paging.busy}
          values={{ q: q.state.q, status: q.state.status }} defaults={DEFAULTS} fields={fields} onApply={(v, o) => q.set(v, o)}
          filters={(draft, patch) => (
            <FilterChecks label={t("reqs.statusFilter")} value={draft.status} options={withCounts(statusOptions, counts ? { running: counts.running, waiting: counts.waiting, parked: counts.parked, done: counts.done } : undefined)} onChange={(status) => patch({ status })} />
          )}>
          {({ summary }) => (
            <Panel flush size="roomy" title={t("plans.all")} count={q.count}
              toolbar={<Toolbar end={<><SavedViewsMenu /><ColumnsMenu columns={columns} hidden={q.hidden} onChange={q.setHidden} /></>}>{null}</Toolbar>}>
              {summary}
              <DataTable label={t("plans.title")} columns={columns} hidden={q.hidden} rows={q.rows} rowKey={(r) => r.id} loading={q.loading}
                sort={q.sort} onSortChange={q.onSortChange} paging={q.paging}
                error={q.loadError ? listError(t, q.loadError, t("plans.failed"), () => void q.query.refetch()) : null}
                empty={filtered
                  ? { icon: NavPlansIcon, art: stateArt("search"), title: t("plans.noMatch"), description: t("ui.list.noMatchText"), action: <ClearFilters onClear={() => q.set(DEFAULTS)} /> }
                  : { icon: NavPlansIcon, art: stateArt("request"), title: t("plans.empty"), description: t("plans.emptyText") }} />
            </Panel>
          )}
        </FilterLayout>
      </FilterSurface>
    </div>
  );
}
