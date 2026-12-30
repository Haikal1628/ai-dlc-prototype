"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { ChunkBoundary, EmptyState, LazyMount, Panel, StatTile, StatTiles } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { Icon, type IconData } from "@starterkit/ui/ui/icon";
import { ArrowRightIcon, ColumnChartIcon, RefreshIcon, SuccessIcon, TimeIcon, WarningIcon } from "@starterkit/ui/ui/icons";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@starterkit/ui/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@starterkit/ui/ui/tooltip";
import { LoadingShape, type Section } from "@/components/route-skeleton";
import { useT } from "../i18n/lang";
import { StaleNotice } from "../components/stale-notice";
import { InsightsFailed, InsightsFrame, useGoneProject, useInsightsUrl } from "./insights-frame";
import { type GoalState, goalRows, projectRows, type ProofState, proofRows, resultCards, type ResultCard } from "./results-model";
import { useAdminResults } from "./use-admin-insights";

/** /aidlc/admin/metrics: the header, the filters, five question cards and the By project table. */
export const ADMIN_RESULTS_SHAPE: readonly Section[] = [{ kind: "header", h: 70 }, { kind: "bar", h: 36 }, { kind: "kpi", h: 140, count: 5 }, { kind: "panels", panels: [[12, 220]] }];

/** Below the fold, with its own read: loaded once it comes into view, outside the first load (AGENTS §9). */
const NetworkCard = dynamic(() => import("./network-card").then((m) => m.NetworkCard), { ssr: false });

/** Green only for a layer with data in this range; a neutral dot for nothing yet, an outline for not in the app. */
const PROOF_DOT: Record<ProofState, string> = { recorded: "bg-healthy-mark", empty: "bg-fg-4", notRecorded: "border border-fg-4" };
/** The same for a goal: a colour only once it was judged, always beside the word. */
const GOAL_DOT: Record<GoalState, string> = { reached: "bg-healthy-mark", notReached: "bg-degraded-mark", early: "bg-fg-4", notMeasured: "border border-fg-4", notSet: "border border-fg-4" };
const GOAL_INK: Partial<Record<GoalState, string>> = { reached: "text-healthy-ink", notReached: "text-degraded-ink" };
/** The By project table's columns (U5): fixed widths but for the project, the numbers right-aligned. */
export const BY_PROJECT_HEADS = [
  { key: "project", label: "admin.col.project", className: "" },
  { key: "made", label: "admin.col.made", className: "w-28 text-right" },
  { key: "cost", label: "admin.col.cost", className: "w-28 text-right" },
  { key: "wait", label: "admin.col.wait", className: "w-32 text-right" },
  { key: "longest", label: "admin.col.longest", className: "w-72" },
  { key: "view", label: "admin.view", className: "w-24 text-right" },
] as const;
const ICON: Record<ResultCard, IconData> = { vdr: SuccessIcon, cvd: ColumnChartIcon, pass3: RefreshIcon, falsePass: WarningIcon, wait: TimeIcon };

/** One line of the lists under the table: what it is about, its state in a word beside a dot, and one or two sentences. */
export function StateLine({ slot, name, dot, ink = "text-fg-3", word, text }: { slot: string; name: string; dot: string; ink?: string; word: string; text: string }) {
  return (
    <li data-slot={slot} className="grid gap-1 px-5 py-3.5 md:grid-cols-[minmax(0,16rem)_minmax(0,12rem)_minmax(0,1fr)] md:items-baseline md:gap-4">
      <span className="text-body-sm font-semibold text-fg">{name}</span>
      <span className={cn("flex items-center gap-1.5 text-body-sm", ink)}>
        <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", dot)} />
        {word}
      </span>
      <span className="text-body-sm text-fg-2">{text}</span>
    </li>
  );
}

/**
 * Insights / Results (Q9, PRD "Area admin", decision 33 mockup ground-rules-results): is the AI helping, as five questions
 * for one project or all of them, over live and recorded requests (never a simulation, decision 34). Filters live in the
 * URL.
 */
export function AdminResultsScreen() {
  const t = useT();
  const url = useInsightsUrl();
  const q = useAdminResults(url.st);
  const gone = useGoneProject(url, q.error);
  const skeleton = useDelayedFlag(!q.data && !q.error);
  const busy = useDelayedFlag(q.isFetching && q.isPlaceholderData);
  if (q.error && !q.data && !gone) return <InsightsFailed error={q.error} onRetry={() => void q.refetch()} />;
  const d = q.data;
  if (!d || skeleton) return <LoadingShape sections={ADMIN_RESULTS_SHAPE} shown={skeleton} />;
  const cards = resultCards(t, d.total);
  const rows = projectRows(t, d.byProject);
  return (
    <InsightsFrame tab="results" url={url} data={d} busy={busy} stale={q.error && !gone ? <StaleNotice q={q} /> : null}>
      {!d.projects.length ? (
        <Panel size="roomy"><EmptyState icon={ColumnChartIcon} title={t("admin.noProjects.title")} description={t("admin.noProjects.text")} /></Panel>
      ) : !d.total.runs ? (
        <Panel size="roomy"><EmptyState icon={ColumnChartIcon} title={t("admin.empty.title")} description={t("admin.empty.text")} /></Panel>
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
          <Panel size="roomy" title={t("admin.byProject")} count={rows.length} flush>
            <Table>
              <TableHeader>
                <TableRow>
                  {BY_PROJECT_HEADS.map((c) => (
                    <TableHead key={c.key} className={c.className || undefined}>{c.key === "view" ? <span className="sr-only">{t(c.label)}</span> : t(c.label)}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell><span className="grid"><span className="whitespace-nowrap text-body text-fg">{r.name}</span><span className="text-caption text-fg-3">{r.requests}</span></span></TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{r.made}</TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{r.cost}</TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{r.wait}</TableCell>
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
          <Panel size="roomy" title={t("admin.goals.title")} description={t("admin.goals.lead")} flush>
            <ul className="divide-y divide-line">
              {goalRows(t, d.total).map((r) => (
                <StateLine key={r.key} slot={`goal-${r.key}`} name={r.name} dot={GOAL_DOT[r.state]} ink={GOAL_INK[r.state]} word={t(`admin.goals.${r.state}`)} text={r.text} />
              ))}
            </ul>
          </Panel>
          <LazyMount minHeight={560}><ChunkBoundary><NetworkCard st={url.st} /></ChunkBoundary></LazyMount>
          <Panel size="roomy" title={t("admin.proof.title")} description={t("admin.proof.lead")} flush>
            <ul className="divide-y divide-line">
              {proofRows(t, d.livePilot).map((r) => (
                <StateLine key={r.key} slot={`proof-${r.key}`} name={r.name} dot={PROOF_DOT[r.state]} ink={r.state === "recorded" ? "text-healthy-ink" : undefined} word={t(`admin.proof.${r.state}`)} text={r.text} />
              ))}
            </ul>
          </Panel>
        </>
      )}
    </InsightsFrame>
  );
}
