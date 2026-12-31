"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";
import { CHECK_STATES } from "@starterkit/shared/aidlc/security-check";
import type { SecurityCheckRowDto } from "@starterkit/shared/contracts/aidlc-security";
import { ChunkBoundary, type Column, ColumnsMenu, DataTable, FilterChecks, FilterLayout, FilterSurface, Panel, RelativeTime, Toolbar, Truncate } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { AddIcon, NavSecurityIcon } from "@starterkit/ui/ui/icons";
import { SavedViewsMenu } from "@/components/saved-views-menu";
import { PageHeader } from "@/components/shell/page-header";
import { useTableQuery } from "@/lib/client/use-table-query";
import { AIDLC_CHECKS, type AidlcCheckFilters } from "@/lib/shared/queries";
import { checkHref, going, outcomeOf, TONE_DOT, whereOf } from "./checks-list";
import { ClearFilters } from "./components/clear-filters";
import { StaleNotice } from "./components/stale-notice";
import { stateArt } from "./components/state-art";
import type { T } from "./i18n";
import { useT } from "./i18n/lang";
import { listError } from "./lists-model";
import { useBar } from "./top-bar";
import { useAidlcReadAgain } from "./use-aidlc-home";

// Opens on a press, so it loads then (AGENTS §9).
const CheckStartDialog = dynamic(() => import("./check-dialogs").then((m) => m.CheckStartDialog), { ssr: false });

const DEFAULTS = { q: "", state: "" };

export function checkColumns(t: T): Column<SecurityCheckRowDto>[] {
  return [
    { key: "name", header: t("checks.col.name"), mobile: "title", hideable: false, className: "min-w-72", cell: (c) => (
      <span className="grid gap-0.5">
        <Truncate title={c.name}><Link href={checkHref(c.id)} className="font-medium text-fg underline-offset-2 hover:underline">{c.name}</Link></Truncate>
        <Truncate title={whereOf(t, c)}><span className="text-body-sm text-fg-2">{whereOf(t, c)}</span></Truncate>
      </span>
    ) },
    { key: "result", header: t("checks.col.result"), mobile: "meta", className: "w-96", cell: (c) => {
      const o = outcomeOf(t, c);
      // No badges (Alvien): a small dot and the words.
      return <span className="flex items-start gap-2 text-body-sm text-fg"><span aria-hidden="true" className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", TONE_DOT[o.tone], o.tone === "busy" && "animate-pulse")} />{o.text}</span>;
    } },
    { key: "by", header: t("checks.col.by"), mobile: "meta", className: "w-44", cell: (c) => <span className="text-body-sm text-fg-2">{c.startedByName ?? t("checks.someone")}</span> },
    { key: "createdAt", header: t("checks.col.at"), sortable: true, mobile: "hidden", className: "w-36", cell: (c) => <RelativeTime at={Date.parse(c.createdAt)} /> },
  ];
}

/**
 * Security (PRD 19.9): the checks of whole repositories, with or without a project. A check only reads; what it found
 * becomes one ordinary request when someone chooses to have it fixed, from the check's own page.
 */
export function AidlcChecksScreen() {
  const t = useT();
  const { projects, selected } = useBar();
  const def = useMemo(() => AIDLC_CHECKS(selected), [selected]);
  const q = useTableQuery<SecurityCheckRowDto, AidlcCheckFilters>(def, true, (rows) => (rows.some(going) ? 5_000 : false));
  useAidlcReadAgain(30);
  const [making, setMaking] = useState(false);
  const columns = checkColumns(t);
  const filtered = !!(q.state.q || q.state.state);
  const states = CHECK_STATES.map((s) => ({ value: s, label: t(`checks.state.${s}`) }));
  const fields = [
    { key: "q", label: t("reqs.searchField") },
    { key: "state", label: t("reqs.statusFilter"), multiple: true, format: (v: string) => states.find((o) => o.value === v)?.label ?? v },
  ] as const;
  return (
    <div className="grid gap-6">
      <PageHeader title={t("checks.title")} description={t("checks.lead")} actions={
        <Button variant="create-solid" size="sm" data-help="check-start" onClick={() => setMaking(true)}><Icon icon={AddIcon} className="size-4" />{t("checks.start")}</Button>} />
      {making && <ChunkBoundary><CheckStartDialog projects={projects} initial={selected} onClose={() => setMaking(false)} /></ChunkBoundary>}
      <FilterSurface>
        {q.staleError && <StaleNotice q={q.query} />}
        <FilterLayout<typeof DEFAULTS> search={{ key: "q", label: t("checks.search"), placeholder: t("checks.search"), quietLabel: true }} busy={q.paging.busy}
          values={{ q: q.state.q, state: q.state.state }} defaults={DEFAULTS} fields={fields} onApply={(v, o) => q.set(v, o)}
          filters={(draft, patch) => <FilterChecks label={t("reqs.statusFilter")} value={draft.state} options={states} onChange={(state) => patch({ state })} />}>
          {({ summary }) => (
            <Panel flush size="roomy" title={t("checks.all")} count={q.count}
              toolbar={<Toolbar end={<><SavedViewsMenu /><ColumnsMenu columns={columns} hidden={q.hidden} onChange={q.setHidden} /></>}>{null}</Toolbar>}>
              {summary}
              <DataTable label={t("checks.title")} columns={columns} hidden={q.hidden} rows={q.rows} rowKey={(c) => c.id} loading={q.loading}
                sort={q.sort} onSortChange={q.onSortChange} paging={q.paging}
                error={q.loadError ? listError(t, q.loadError, t("checks.failed"), () => void q.query.refetch()) : null}
                empty={filtered
                  ? { icon: NavSecurityIcon, art: stateArt("search"), title: t("checks.noMatch"), description: t("ui.list.noMatchText"), action: <ClearFilters onClear={() => q.set(DEFAULTS)} /> }
                  : { icon: NavSecurityIcon, art: stateArt("request"), title: t("checks.empty"), description: t("checks.emptyText") }} />
            </Panel>
          )}
        </FilterLayout>
      </FilterSurface>
    </div>
  );
}
