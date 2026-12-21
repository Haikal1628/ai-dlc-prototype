"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo } from "react";
import { RESULTS_RANGES, type ResultsKind, type ResultsRange } from "@starterkit/shared/aidlc/admin-results";
import { EmptyState, Panel, Progress, Segmented, StatTile, StatTiles } from "@starterkit/ui/ds";
import { formatNumber } from "@starterkit/ui/lib/format";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { Button } from "@starterkit/ui/ui/button";
import { Icon, type IconData } from "@starterkit/ui/ui/icon";
import { ArrowRightIcon, ColumnChartIcon, RefreshIcon, SuccessIcon, TimeIcon, WarningIcon } from "@starterkit/ui/ui/icons";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@starterkit/ui/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@starterkit/ui/ui/tooltip";
import { LoadingShape, type Section } from "@/components/route-skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { ApiError } from "@/lib/client/api";
import { adminResultsState } from "@/lib/shared/admin-results-state";
import { useT } from "../i18n/lang";
import { StaleNotice } from "../components/stale-notice";
import { projectRows, resultCards, type ResultCard } from "./results-model";
import { useAdminResults } from "./use-admin-results";

/** /aidlc/admin/metrics: the header, the filters, five question cards and the By project table. */
export const ADMIN_RESULTS_SHAPE: readonly Section[] = [{ kind: "header", h: 70 }, { kind: "bar", h: 36 }, { kind: "kpi", h: 140, count: 5 }, { kind: "panels", panels: [[12, 220]] }];

/** This page's address with one filter set, or removed with null. */
function withParam(path: string, sp: { toString(): string }, k: string, v: string | null): string {
  const next = new URLSearchParams(sp.toString());
  if (v === null) next.delete(k); else next.set(k, v);
  return `${path}${next.size ? `?${next}` : ""}`;
}

const ICON: Record<ResultCard, IconData> = { vdr: SuccessIcon, cvd: ColumnChartIcon, pass3: RefreshIcon, falsePass: WarningIcon, wait: TimeIcon };

/**
 * Insights / Results (Q9, PRD "Area admin", decision 33 mockup ground-rules-results): is the AI helping, as five questions
 * for one project or all of them. Live and practice requests are never mixed: one segment picks the kind (live by
 * default once a live request exists), and practice numbers say so in orange text. Filters live in the URL.
 */
export function AdminResultsScreen() {
  const t = useT();
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const st = useMemo(() => adminResultsState(new URLSearchParams(sp.toString())), [sp]);
  const q = useAdminResults(st);
  const skeleton = useDelayedFlag(!q.data && !q.error);
  const busy = useDelayedFlag(q.isFetching && q.isPlaceholderData);
  const set = (k: "project" | "range" | "kind", v: string | null) => router.replace(withParam(path, sp, k, v), { scroll: false });
  // A project in the URL that no longer exists (deleted, or a stale link): show every project instead of an error.
  const gone = !!st.projectId && q.error instanceof ApiError && q.error.code === "not_found";
  useEffect(() => {
    if (gone) router.replace(withParam(path, sp, "project", null), { scroll: false });
  }, [gone, sp, router, path]);
  const header = <PageHeader title={t("admin.insights.title")} />;
  if (q.error && !q.data && !gone) {
    return (
      <div className="grid gap-section">
        {header}
        <Panel>
          <div className="grid justify-items-start gap-3">
            <p role="alert" className="m-0 text-body text-fg">{t("admin.loadFailed")}</p>
            <Button variant="secondary" onClick={() => void q.refetch()}><Icon icon={RefreshIcon} />{t("data.retry")}</Button>
          </div>
        </Panel>
      </div>
    );
  }
  const d = q.data;
  if (!d || skeleton) return <LoadingShape sections={ADMIN_RESULTS_SHAPE} shown={skeleton} />;
  const practice = d.kind === "practice" && d.total.runs > 0;
  const cards = resultCards(t, d.total);
  const rows = projectRows(t, d.byProject);
  return (
    <div className="grid gap-section" aria-busy={busy || undefined}>
      {header}
      {q.error && !gone && <StaleNotice q={q} />}
      <div className="grid gap-4">
        <p className="m-0 text-body text-fg-2">
          {t("admin.insights.lead")}
          {practice && <> <span data-slot="practice-data" className="text-degraded-ink">{t("admin.practice")}</span></>}
        </p>
        <nav aria-label={t("admin.tabs")} className="flex gap-6 border-b border-line">
          <Link href="/aidlc/admin/metrics" aria-current="page" className="-mb-px border-b-2 border-fg pb-2 text-body font-medium text-fg">{t("admin.tab.results")}</Link>
        </nav>
        <div className="flex flex-wrap items-center gap-3">
          <Segmented<ResultsKind> label={t("admin.kind.label")} value={d.kind} onChange={(v) => set("kind", v)}
            options={[{ value: "live", label: t("admin.kind.live"), count: d.kinds.live }, { value: "practice", label: t("admin.kind.practice"), count: d.kinds.practice }]} />
          {d.projects.length > 1 && (
            <Segmented<string> label={t("admin.project.label")} value={st.projectId ?? ""} onChange={(v) => set("project", v || null)}
              options={[{ value: "", label: t("admin.project.all") }, ...d.projects.map((p) => ({ value: p.id, label: p.name }))]} />
          )}
          <span className="ml-auto">
            <Segmented<ResultsRange> label={t("admin.range.label")} value={d.range} onChange={(v) => set("range", v === "30d" ? null : v)}
              options={RESULTS_RANGES.map((r) => ({ value: r, label: t(`admin.range.${r}`) }))} />
          </span>
        </div>
        {busy && <div className="relative h-0"><Progress label={t("admin.loading")} hideLabel size="sm" className="absolute inset-x-0 top-0" /></div>}
        {d.capped && <p role="status" className="m-0 text-body-sm text-fg-2">{t("admin.capped", { n: formatNumber(d.cap) })}</p>}
      </div>
      {!d.projects.length ? (
        <Panel><EmptyState icon={ColumnChartIcon} title={t("admin.noProjects.title")} description={t("admin.noProjects.text")} /></Panel>
      ) : !d.total.runs ? (
        <Panel><EmptyState icon={ColumnChartIcon} title={t("admin.empty.title")} description={t("admin.empty.text")} /></Panel>
      ) : (
        <>
          <StatTiles className="lg:grid-cols-5 lg:grid-flow-row">
            {cards.map((c) => (
              <Tooltip key={c.key}>
                <TooltipTrigger asChild>
                  <div tabIndex={0} data-slot={`result-${c.key}`} className="grid rounded-xl outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary">
                    <StatTile wrapLabel icon={ICON[c.key]} label={c.question} value={c.value ?? t("admin.dash")} caption={c.caption} />
                  </div>
                </TooltipTrigger>
                <TooltipContent>{c.code}</TooltipContent>
              </Tooltip>
            ))}
          </StatTiles>
          <Panel title={t("admin.byProject")} count={rows.length} flush>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("admin.col.project")}</TableHead>
                  <TableHead>{t("admin.col.made")}</TableHead>
                  <TableHead>{t("admin.col.cost")}</TableHead>
                  <TableHead>{t("admin.col.wait")}</TableHead>
                  <TableHead>{t("admin.col.longest")}</TableHead>
                  <TableHead><span className="sr-only">{t("admin.view")}</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell><span className="grid"><span className="whitespace-nowrap text-body text-fg">{r.name}</span><span className="text-caption text-fg-3">{r.requests}</span></span></TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums">{r.made}</TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums">{r.cost}</TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums">{r.wait}</TableCell>
                    <TableCell>
                      {r.longest ? (
                        <span className="flex items-center gap-3" title={r.longest.shareText}>
                          <span aria-hidden="true" className="h-1.5 w-28 shrink-0 overflow-hidden rounded-full bg-tray">
                            <span className={"striped block h-full rounded-full bg-fg-3"} style={{ width: `${Math.round(r.longest.share * 100)}%` }} />
                          </span>
                          <span className="text-body-sm text-fg-2">{r.longest.label}<span className="sr-only">, {r.longest.shareText}</span></span>
                        </span>
                      ) : <span className="text-body-sm text-fg-3">{t("admin.dash")}</span>}
                    </TableCell>
                    <TableCell className="text-right">
                      <Link href={`/aidlc/projects/${encodeURIComponent(r.id)}`} aria-label={t("admin.open", { name: r.name })}
                        className="inline-flex items-center gap-1 text-body-sm font-medium text-fg hover:underline">
                        {t("admin.view")}<Icon icon={ArrowRightIcon} className="size-4" />
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Panel>
        </>
      )}
    </div>
  );
}
