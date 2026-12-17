"use client";
import Link from "next/link";
import { useMemo } from "react";
import { plainLine } from "@starterkit/shared/aidlc/plain";
import type { RunState } from "@starterkit/shared/aidlc/run";
import type { AidlcDecisionPage, AidlcDecisionRowDto } from "@starterkit/shared/contracts/aidlc";
import { CategoryChip, type Column, ColumnsMenu, DataTable, FilterChecks, FilterLayout, FilterSurface, Notice, Panel, RelativeTime, Segmented, Toolbar, Truncate } from "@starterkit/ui/ds";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { ArrowRightIcon, SuccessIcon } from "@starterkit/ui/ui/icons";
import { SavedViewsMenu } from "@/components/saved-views-menu";
import { PageHeader } from "@/components/shell/page-header";
import { errorText } from "@/lib/client/api";
import { useTableQuery } from "@/lib/client/use-table-query";
import { AIDLC_DECISIONS, type AidlcDecisionFilters } from "@/lib/shared/queries";
import { categoryChip } from "@/lib/shared/categories";
import { withCounts } from "@/lib/shared/table-state";
import type { T } from "./i18n";
import { useT } from "./i18n/lang";
import { plainLineWords } from "./plain-words";
import { aboutWords, actionWords, choiceWords, dueWords, kindWords, type DecisionKind } from "./lists-model";
import { useBar } from "./top-bar";
import { decisionHref } from "./top-bar-model";

type Tab = "waitingForMe" | "decidedByMe" | "waitingForOthers";
const TABS: readonly Tab[] = ["waitingForMe", "decidedByMe", "waitingForOthers"];
const KINDS: readonly DecisionKind[] = ["g1", "g2", "answer", "parked"];
const DEFAULTS = { q: "", kind: "" };

/** The Decisions table's columns (mockup menu-lima): kind, request and project, what it is about, deadline or decision, who, Open. */
function decisionColumns(t: T, tab: Tab): Column<AidlcDecisionRowDto>[] {
  const decided = tab === "decidedByMe";
  return [
    { key: "kind", header: t("dec.col.kind"), mobile: "meta", cell: (r) => <CategoryChip label={kindWords(t, r.kind)} slot={categoryChip("decisionKind", r.kind)} /> },
    { key: "request", header: t("dec.col.request"), mobile: "title", hideable: false, className: "min-w-56", cell: (r) => (
      <span className="grid gap-0.5">
        <Truncate title={r.title}><Link href={decisionHref(r.runId)} className="font-medium text-fg underline-offset-2 hover:underline">{r.title}</Link></Truncate>
        <span className="text-caption text-fg-3">#{r.number} · {r.projectName}</span>
      </span>
    ) },
    { key: "about", header: t(decided ? "reqs.col.where" : "dec.col.about"), mobile: "meta", className: "min-w-64", cell: (r) => (
      // A decided one says where the run is now; a waiting one what the decision is about.
      <span className="text-body-sm text-fg-2">{decided ? plainLineWords(t, plainLine(r.run as unknown as RunState), null, null) : aboutWords(t, r.kind, r.run as unknown as RunState)}</span>
    ) },
    decided
      ? { key: "decided", header: t("dec.col.decided"), mobile: "meta", cell: (r) => (
        <span className="grid gap-0.5"><span className="text-body-sm text-fg">{choiceWords(t, r.kind, r.choice ?? "")}</span><span className="text-caption text-fg-3"><RelativeTime at={r.decidedAt ? Date.parse(r.decidedAt) : null} /></span></span>
      ) }
      : { key: "due", header: t("dec.col.due"), mobile: "meta", cell: (r) => {
        const due = dueWords(t, r.dueAt ? Date.parse(r.dueAt) : null, Date.now());
        return <span suppressHydrationWarning className={due.late ? "whitespace-nowrap text-body-sm font-medium text-fg" : "whitespace-nowrap text-body-sm text-fg-2"}>{due.text}</span>;
      } },
    ...(decided ? [] : [{ key: "who", header: t("dec.col.who"), mobile: "hidden" as const, cell: (r: AidlcDecisionRowDto) => (
      <span className="text-body-sm text-fg-2">{tab === "waitingForMe"
        ? (r.pool.length ? t("dec.alsoPool", { names: r.pool.join(", ") }) : t("dec.onlyYou"))
        : (r.pool.length ? r.pool.join(", ") : t("dec.nobody"))}</span>
    ) }]),
    // Only the person who may answer sees Answer; on the other tabs a question row opens like the rest.
    { key: "open", header: t("dec.col.open"), mobile: "hidden", hideable: false, cell: (r) => (
      <Button asChild variant="link" size="sm"><Link href={decisionHref(r.runId)} aria-label={t(tab === "waitingForMe" && r.kind === "answer" ? "dec.answerLabel" : "dec.openLabel", { n: r.number, title: r.title })}>{actionWords(t, tab === "waitingForMe" ? r.kind : "open")}<Icon icon={ArrowRightIcon} /></Link></Button>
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
    <div className="grid gap-section">
      <PageHeader title={t("dec.title")} description={t("dec.description")} />
      <Segmented label={t("dec.tabs")} value={tab} onChange={(v) => q.set({ tab: v, kind: "" })}
        options={TABS.map((v) => ({ value: v, label: t(`dec.tab.${v}`), count: counts?.[v] }))} />
      <FilterSurface>
        {q.staleError && <Notice tone="warn" live>{t("data.stale")}</Notice>}
        <FilterLayout<typeof DEFAULTS> search={{ key: "q", label: t("dec.search"), placeholder: t("dec.searchPlaceholder") }} busy={q.paging.busy}
          values={{ q: q.state.q, kind: q.state.kind }} defaults={DEFAULTS} fields={fields} onApply={(v, o) => q.set(v, o)}
          filters={(draft, patch) => (
            <FilterChecks label={t("dec.kindFilter")} value={draft.kind} options={withCounts(kindOptions, counts ? { g1: counts.g1, g2: counts.g2, answer: counts.answer, parked: counts.parked } : undefined)} onChange={(kind) => patch({ kind })} />
          )}>
          {({ summary }) => (
            <Panel flush icon={SuccessIcon} title={t(`dec.tab.${tab}`)} count={q.count}
              toolbar={<Toolbar end={<><SavedViewsMenu /><ColumnsMenu columns={columns} hidden={q.hidden} onChange={q.setHidden} /></>}>{null}</Toolbar>}>
              {summary}
              <DataTable label={t(`dec.tab.${tab}`)} columns={columns} hidden={q.hidden} rows={q.rows} rowKey={(r) => `${r.runId}-${r.kind}-${r.decidedAt ?? ""}`} loading={q.loading}
                sort={q.sort} onSortChange={q.onSortChange} paging={q.paging}
                error={q.loadError ? { title: t("dec.failed"), cause: errorText(q.loadError), onRetry: () => void q.query.refetch() } : null}
                empty={filtered
                  ? { icon: SuccessIcon, title: t("dec.noMatch"), description: t("dec.noMatchText") }
                  : { icon: SuccessIcon, title: t(`dec.empty.${tab}`), description: t(`dec.emptyText.${tab}`) }} />
            </Panel>
          )}
        </FilterLayout>
      </FilterSurface>
    </div>
  );
}
