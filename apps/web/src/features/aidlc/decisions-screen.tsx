"use client";
import Link from "next/link";
import { useMemo } from "react";
import { plainLine } from "@starterkit/shared/aidlc/plain";
import type { RunState } from "@starterkit/shared/aidlc/run";
import type { AidlcDecisionPage, AidlcDecisionRowDto } from "@starterkit/shared/contracts/aidlc";
import { type Column, ColumnsMenu, DataTable, FilterChecks, FilterLayout, FilterSurface, Panel, RelativeTime, Segmented, Toolbar, Truncate } from "@starterkit/ui/ds";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { ArrowRightIcon, FolderIcon, SuccessIcon, TimeIcon, WarningIcon } from "@starterkit/ui/ui/icons";
import { SavedViewsMenu } from "@/components/saved-views-menu";
import { PageHeader } from "@/components/shell/page-header";
import { useTableQuery } from "@/lib/client/use-table-query";
import { AIDLC_DECISIONS, type AidlcDecisionFilters } from "@/lib/shared/queries";
import { withCounts } from "@/lib/shared/table-state";
import type { T } from "./i18n";
import { useT } from "./i18n/lang";
import { plainLineWords } from "./plain-words";
import { stateArt } from "./components/state-art";
import { useAidlcReadAgain } from "./use-aidlc-home";
import { aboutWords, actionWords, choiceWords, dueWords, kindWords, listError, type DecisionKind } from "./lists-model";
import { ClearFilters } from "./components/clear-filters";
import { Deciders } from "./components/deciders";
import { MetaItem } from "./components/meta";
import { useBar } from "./top-bar";
import { decisionHref } from "./top-bar-model";
import { withFrom } from "@/lib/shared/back-list";
import { StaleNotice } from "./components/stale-notice";

export type Tab = "waitingForMe" | "decidedByMe" | "waitingForOthers";
const TABS: readonly Tab[] = ["waitingForMe", "decidedByMe", "waitingForOthers"];
const KINDS: readonly DecisionKind[] = ["g1", "g2", "g3", "answer", "parked"];
const DEFAULTS = { q: "", kind: "" };

/** The Decisions table's columns (mockup menu-lima): kind, request and project, what it is about, deadline or decision, who, Open. */
export function decisionColumns(t: T, tab: Tab): Column<AidlcDecisionRowDto>[] {
  const decided = tab === "decidedByMe";
  return [
    // Less text (PRD 0.57) and no badges: the kind is a small dot and its word.
    { key: "kind", header: t("dec.col.kind"), mobile: "meta", className: "w-40", cell: (r) => <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-body-sm text-fg"><span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />{kindWords(t, r.kind)}</span> },
    { key: "request", header: t("dec.col.request"), mobile: "title", hideable: false, className: "min-w-56", cell: (r) => (
      <span className="grid gap-0.5">
        <Truncate title={r.title}><Link href={withFrom(decisionHref(r.runId), "decisions")} className="font-medium text-fg underline-offset-2 hover:underline">{r.title}</Link></Truncate>
        <MetaItem icon={FolderIcon} label={t("meta.project", { name: r.projectName })} className="text-caption">{r.projectName}</MetaItem>
      </span>
    ) },
    // Waiting rows say "about" only for a question or a pause (PRD 0.57), so it starts hidden there; it stays in Columns.
    { key: "about", header: t(decided ? "reqs.col.where" : "dec.col.about"), defaultHidden: !decided, mobile: "meta", className: "w-80", cell: (r) => (
      // A decided one says where the run is now; a waiting question or pause what it is about. A plan or final approval
      // says nothing the kind doesn't (Less text, PRD 0.57).
      <span className="text-body-sm text-fg-2">{decided ? plainLineWords(t, plainLine(r.run as unknown as RunState), null, null) : r.kind === "g1" || r.kind === "g2" || r.kind === "g3" ? "" : aboutWords(t, r.kind, r.run as unknown as RunState)}</span>
    ) },
    decided
      ? { key: "decided", header: t("dec.col.decided"), mobile: "meta", className: "w-44", cell: (r) => (
        <span className="grid gap-0.5"><span className="text-body-sm text-fg">{choiceWords(t, r.kind, r.choice ?? "")}</span><span className="text-caption text-fg-3"><RelativeTime at={r.decidedAt ? Date.parse(r.decidedAt) : null} /></span></span>
      ) }
      : { key: "due", header: t("dec.col.due"), mobile: "meta", className: "w-36", cell: (r) => {
        const due = dueWords(t, r.dueAt ? Date.parse(r.dueAt) : null, Date.now());
        // Less text (PRD 0.57): a clock and "3 h"; late, a warning icon and "2 h late", never colour alone.
        if (!due.short) return <span className="whitespace-nowrap text-body-sm text-fg-3">{due.text}</span>;
        return <span suppressHydrationWarning className="whitespace-nowrap"><MetaItem icon={due.late ? WarningIcon : TimeIcon} label={due.text} className={due.late ? "font-medium text-fg" : undefined} iconClassName={due.late ? "text-degraded-ink" : undefined}>{due.short}</MetaItem></span>;
      } },
    ...(decided ? [] : [{ key: "who", header: t("dec.col.who"), mobile: "hidden" as const, className: "w-32", cell: (r: AidlcDecisionRowDto) => (
      // Waiting for me: You first, the others only as who else can (Alvien, 23 Dec 2026); for others, who can, as avatars.
      tab === "waitingForMe" || r.pool.length
        ? <Deciders you={tab === "waitingForMe"} others={r.pool} />
        : <span className="text-body-sm text-fg-3">{t("dec.nobody")}</span>
    ) }]),
    // Only the person who may answer sees Answer; on the other tabs a question row opens like the rest.
    { key: "open", header: t("dec.col.open"), mobile: "hidden", hideable: false, align: "right", className: "w-28", cell: (r) => (
      <Button asChild variant="link" size="sm"><Link href={withFrom(decisionHref(r.runId), "decisions")} aria-label={t(tab === "waitingForMe" && r.kind === "answer" ? "dec.answerLabel" : "dec.openLabel", { n: r.number, title: r.title })}>{actionWords(t, tab === "waitingForMe" ? r.kind : "open")}<Icon icon={ArrowRightIcon} /></Link></Button>
    ) },
  ];
}

/**
 * Decisions (PRD 12.4, decision 0.31, mockup menu-lima): every decision across the caller's projects, in three tabs. The
 * waiting tabs keep one order, blockers first then the nearest deadline; the top bar's project narrows it. Each row opens
 * the Decision card on the run.
 */
export function AidlcDecisionsScreen() {
  const t = useT();
  const { selected } = useBar();
  const def = useMemo(() => AIDLC_DECISIONS(selected), [selected]);
  const q = useTableQuery<AidlcDecisionRowDto, AidlcDecisionFilters>(def);
  useAidlcReadAgain(30);
  const counts = (q.query.data as AidlcDecisionPage | undefined)?.counts;
  const tab = (TABS as readonly string[]).includes(q.state.tab) ? (q.state.tab as Tab) : "waitingForMe";
  const columns = decisionColumns(t, tab);
  const filtered = !!(q.state.q || q.state.kind);
  const kindOptions = KINDS.map((k) => ({ value: k, label: kindWords(t, k) }));
  const fields = [
    { key: "q", label: t("dec.searchField") },
    { key: "kind", label: t("dec.kindFilter"), multiple: true, format: (v: string) => kindWords(t, v) },
  ] as const;
  return (
    // U5 (PRD l.759): the page head with its line, 24 px between stacked cards.
    <div className="grid gap-6">
      <PageHeader title={t("dec.title")} description={t("ui.list.dec.lead")} />
      <FilterSurface>
        {q.staleError && <StaleNotice q={q.query} />}
        <FilterLayout<typeof DEFAULTS> search={{ key: "q", label: t("dec.search"), placeholder: t("dec.searchPlaceholder"), quietLabel: true }} busy={q.paging.busy}
          values={{ q: q.state.q, kind: q.state.kind }} defaults={DEFAULTS} fields={fields} onApply={(v, o) => q.set(v, o)}
          filters={(draft, patch) => (
            <FilterChecks label={t("dec.kindFilter")} value={draft.kind} options={withCounts(kindOptions, counts ? { g1: counts.g1, g2: counts.g2, g3: counts.g3, answer: counts.answer, parked: counts.parked } : undefined)} onChange={(kind) => patch({ kind })} />
          )}>
          {({ summary }) => (
            <Panel flush size="roomy" title={t(`dec.tab.${tab}`)}
              tabs={<Segmented look="tabs" label={t("dec.tabs")} value={tab} onChange={(v) => q.set({ tab: v, kind: "" })}
                options={TABS.map((v) => ({ value: v, label: t(`dec.tab.${v}`), count: counts?.[v] }))} />}
              toolbar={<Toolbar end={<><SavedViewsMenu /><ColumnsMenu columns={columns} hidden={q.hidden} onChange={q.setHidden} /></>}>{null}</Toolbar>}>
              {summary}
              <DataTable label={t(`dec.tab.${tab}`)} columns={columns} hidden={q.hidden} rows={q.rows} rowKey={(r) => `${r.runId}-${r.kind}-${r.decidedAt ?? ""}`} loading={q.loading} {...q.flashNew}
                sort={q.sort} onSortChange={q.onSortChange} paging={q.paging}
                error={q.loadError ? listError(t, q.loadError, t("dec.failed"), () => void q.query.refetch()) : null}
                empty={filtered
                  ? { icon: SuccessIcon, art: stateArt("search"), title: t("ui.list.dec.noMatch"), description: t("ui.list.noMatchText"), action: <ClearFilters onClear={() => q.set(DEFAULTS)} /> }
                  : { icon: SuccessIcon, art: stateArt("waits"), title: t(`dec.empty.${tab}`), description: t(`dec.emptyText.${tab}`) }} />
            </Panel>
          )}
        </FilterLayout>
      </FilterSurface>
    </div>
  );
}
