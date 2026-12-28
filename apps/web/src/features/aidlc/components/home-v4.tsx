"use client";

import { riskText } from "../home-v4-model";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { AidlcHomeDto } from "@starterkit/shared/contracts/aidlc";
import { EmptyState, Panel, Segmented } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { APP_TIME_ZONE, formatTime } from "@starterkit/ui/lib/format";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { AlertsIcon, ArrowRightIcon, ColumnChartIcon, FolderIcon, SuccessIcon } from "@starterkit/ui/ui/icons";
import { withFrom } from "@/lib/shared/back-list";
import { DOT_FILL, DOT_STATES } from "../dot-tone";
import { barState, cardKind, chartColumns, countsOf, deltaOf, nowOf, projectRows, VIEWS, type View } from "../home-v4-model";
import { useLang, useT } from "../i18n/lang";
import { usdText } from "../run-page";
import { decisionHref } from "../top-bar-model";
import { Count } from "./count";
import { useNow } from "../store";
import { ageWords, durText } from "./dur-text";
import { emptyNeedsAction } from "../help";
import type { ProjectRole } from "@starterkit/shared/aidlc/members";

type Home = AidlcHomeDto;
const runHref = (runId: string) => `/aidlc/requests/${encodeURIComponent(runId)}`;
const dayWord = (ms: number, locale: string) => new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", timeZone: APP_TIME_ZONE }).format(ms);

/** The chart's legend: a dot and a word per state (a chart legend, not the status legend of a table). */
function Legend() {
  const t = useT();
  return (
    <div data-slot="chart-legend" className="flex flex-wrap items-center justify-end gap-x-5 gap-y-1 border-t border-line pt-3 text-caption text-fg-3">
      {DOT_STATES.map((s) => <span key={s} className="inline-flex items-center gap-1.5"><span aria-hidden="true" className={cn("size-2 rounded-full", DOT_FILL[s])} />{t(`home4.legend.${s}`)}</span>)}
    </div>
  );
}

/** A bar's fill; a queued part is a ring on the tray, as in the Projects card. */
const barFill = (s: keyof typeof DOT_FILL) => (s === "queued" ? "bg-tray inset-ring-1 inset-ring-fg-2" : DOT_FILL[s]);
/** "2 In the app, 1 Running": what a stacked bar holds, in words. */
const countWords = (t: ReturnType<typeof useT>, dots: Home["runs"]["dots"]) => countsOf(dots).map((x) => `${x.n} ${t(`home4.legend.${x.state}`)}`).join(", ");

/**
 * One dot per run at the hour (or day) it started, filled bottom up; empty dots keep the grid; the line is now. As bars:
 * the same columns, each one stacked bar by state, as tall as its dots would be.
 */
function RunsChart({ runs, now, bars }: { runs: Home["runs"]; now: number; bars: boolean }) {
  const t = useT();
  const lang = useLang();
  const c = chartColumns({ range: runs.range, from: runs.from, now, dots: runs.dots });
  const today = runs.range === "today";
  // A day column is the 24 hours ending at its edge (the last one ends now), so it is named by the day it ends on.
  const end = (k: number) => Math.min(now, c.columns[k]!.at + c.step - 1);
  const label = (k: number) => (today ? c.columns[k]!.label : (k === c.columns.length - 1 || c.columns.length === 7 || (c.columns.length - 1 - k) % 5 === 0) ? dayWord(end(k), lang) : "");
  // The busiest column's words stay clear of the Now line: before it when they would run into it, after it at the left edge.
  const n = c.columns.length, peak = (c.peak?.column ?? 0) / n, nearNow = today && c.nowAt > peak && c.nowAt < peak + 0.3;
  const peakRight = peak > 0.6 || (nearNow && c.nowAt > 0.3);
  const peakEnd = nearNow ? Math.min(peak + 1 / n, c.nowAt - 0.01) : peak + 1 / n;
  const peakStart = nearNow ? c.nowAt + 0.01 : peak;
  return (
    <div data-slot={bars ? "bar-chart" : "dot-chart"} className="grid min-w-0 content-end gap-2">
      <div className={cn("relative", today && "pt-6")}>
        {today && (
          // The Now line (PRD 0.83): a thin rule at the current time, its time on top.
          // Near an edge the label leans inward so it stays inside the card.
          <span data-slot="now-line" aria-hidden="true" className={cn("pointer-events-none absolute top-0 bottom-0 z-10 flex flex-col", c.nowAt > 0.85 ? "items-end" : c.nowAt < 0.15 ? "items-start" : "items-center")}
            style={{ left: `${c.nowAt * 100}%`, transform: `translateX(${c.nowAt > 0.85 ? "-100%" : c.nowAt < 0.15 ? "0" : "-50%"})` }}>
            <span className="rounded-xs bg-card px-1 text-caption font-medium whitespace-nowrap text-fg tabular">{t("home4.nowLine", { time: formatTime(now) })}</span>
            <span className="w-px flex-1 bg-fg" />
          </span>
        )}
        {c.peak && c.peak.count > 1 && (
          <p className={cn("m-0 mb-2 text-caption whitespace-nowrap text-fg-3", peakRight && "text-right")} style={peakRight ? { paddingRight: `${(1 - peakEnd) * 100}%` } : { paddingLeft: `${peakStart * 100}%` }}>
            {today ? t("home4.peak", { time: `${String(c.peak.column).padStart(2, "0")}:00`, n: c.peak.count }) : t("home4.peakDay", { day: dayWord(end(c.peak.column), lang), n: c.peak.count })}
          </p>
        )}
        <div className="grid items-end gap-1" style={{ gridTemplateColumns: `repeat(${c.columns.length}, minmax(0, 1fr))` }}>
          {c.columns.map((col, k) => (
            bars ? <Bar key={k} dots={col.dots} rows={c.rows} time={today ? `${String(k).padStart(2, "0")}:00` : dayWord(end(k), lang)} /> :
            <div key={k} className="relative flex flex-col-reverse items-center gap-1 py-0.5">
              {Array.from({ length: c.rows }, (_, r) => {
                const d = col.dots[r];
                if (!d) return <span key={r} aria-hidden="true" className="size-2.5 rounded-full inset-ring-1 inset-ring-line" />;
                const name = t("home4.dot", { n: d.number, state: t(`home4.legend.${d.state}`), time: formatTime(d.at) });
                return (
                  <Link key={d.runId} href={withFrom(runHref(d.runId), "home")} aria-label={name} title={name} data-state={d.state}
                    className={cn("size-2.5 rounded-full outline-none transition-transform duration-(--dur-fast) hover:scale-150 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary motion-safe:animate-reveal-in",
                      DOT_FILL[d.state], d.state === "running" && "motion-safe:animate-pulse")} />
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <div className="grid gap-1 border-t border-line pt-1.5 text-caption text-fg-3 tabular" style={{ gridTemplateColumns: `repeat(${c.columns.length}, minmax(0, 1fr))` }}>
        {c.columns.map((_, k) => (
          <span key={k} className={cn("whitespace-nowrap", k === c.columns.length - 1 ? "justify-self-end text-right" : "text-center", !today && k === c.now && "font-medium text-fg")}>
            {label(k)}
          </span>
        ))}
      </div>
    </div>
  );
}

/** One hour's (or day's) runs as one bar, on a tray as tall as the chart. Its height per run is a dot and its gap (`h-3.5`). */
function Bar({ dots, rows, time }: { dots: Home["runs"]["dots"]; rows: number; time: string }) {
  const t = useT();
  const name = dots.length ? `${time}: ${countWords(t, dots)}` : t("home4.barEmpty", { time });
  return (
    <div role="img" aria-label={name} title={name} className="relative w-full overflow-hidden rounded-xs bg-tray">
      {Array.from({ length: rows }, (_, k) => <span key={k} aria-hidden="true" className="block h-3.5" />)}
      <span aria-hidden="true" className="absolute inset-x-0 bottom-0 flex flex-col-reverse gap-px motion-safe:animate-reveal-in" style={{ height: `${(dots.length / rows) * 100}%` }}>
        {countsOf(dots).map((x) => <span key={x.state} data-state={x.state} className={cn("w-full", barFill(x.state))} style={{ flexGrow: x.n }} />)}
      </span>
    </div>
  );
}

/** The most projects the By project view names; the rest are counted. */
const PROJECTS_SHOWN = 8;
/** The same runs by project: a bar per project, as long as its share of the busiest one, and how many. */
function ProjectBars({ h }: { h: Home }) {
  const t = useT();
  const rows = projectRows(h.runs.dots, h.projects), most = rows[0]?.dots.length ?? 1;
  return (
    <div data-slot="project-bars" className="grid min-w-0 content-start gap-3">
      <ul className="m-0 grid list-none gap-3 p-0">
        {rows.slice(0, PROJECTS_SHOWN).map((p) => {
          const what = countWords(t, p.dots);
          return (
            <li key={p.id} className="grid grid-cols-[minmax(0,12rem)_minmax(0,1fr)_2.5rem] items-center gap-4">
              <Link href={`/aidlc/projects/${encodeURIComponent(p.id)}`} title={p.name} className="truncate rounded-xs text-body-sm font-medium text-fg outline-none hover:underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary">{p.name}</Link>
              <span role="img" aria-label={what} title={what} className="block h-3.5 overflow-hidden rounded-xs bg-tray">
                <span aria-hidden="true" className="flex h-full gap-px motion-safe:animate-reveal-in" style={{ width: `${(p.dots.length / most) * 100}%` }}>
                  {countsOf(p.dots).map((x) => <span key={x.state} data-state={x.state} className={cn("h-full", barFill(x.state))} style={{ flexGrow: x.n }} />)}
                </span>
              </span>
              <span className="text-right text-body-sm font-semibold text-fg tabular">{p.dots.length}</span>
            </li>
          );
        })}
      </ul>
      {rows.length > PROJECTS_SHOWN && <p className="m-0 text-caption text-fg-3">{t(rows.length - PROJECTS_SHOWN === 1 ? "home4.moreProjectsOne" : "home4.moreProjects", { n: rows.length - PROJECTS_SHOWN })}</p>}
    </div>
  );
}

/** Runs today (PRD 0.83): the big number and its delta, three lines, the dot chart, and one attention sentence when real. */
export function RunsCard({ h, now, view, onView }: { h: Home; now: number; view: View; onView: (v: View) => void }) {
  const t = useT();
  const lang = useLang();
  const r = h.runs;
  const delta = deltaOf(r.range, r.started, r.previous, now, lang);
  return (
    <Panel size="roomy" title={t(`home4.runs.${r.range}`)} actions={<><Segmented label={t("home4.view")} value={view} onChange={onView} options={VIEWS.map((v) => ({ value: v, label: t(`home4.view.${v}`) }))} /><Link href="/aidlc/requests?tab=all" className="ml-2 inline-flex items-center gap-1 text-body-sm font-medium text-fg hover:underline">{t("home4.runLog")}<Icon icon={ArrowRightIcon} className="size-4" /></Link></>}>
      <div data-slot="runs-card" className="grid gap-8 xl:grid-cols-[21.25rem_minmax(0,1fr)]">
        <div className="grid content-start gap-3">
          <span data-slot="runs-big" className="text-welcome font-light text-fg"><Count value={r.started} className="tabular" /></span>
          <p className="m-0 text-body-sm text-fg-2"><b className="font-semibold text-fg">{delta.n}</b> {t(delta.key, { day: delta.day })}</p>
          <p className="m-0 text-body-sm text-fg-3">{t(`home4.note.${r.range}`)}{r.queued > 0 && ` ${r.queued === 1 ? t("home4.note.queuedOne") : t("home4.note.queued", { n: r.queued })}`}</p>
          <dl className="m-0 grid divide-y divide-line border-t border-line">
            <div className="flex items-center justify-between gap-3 py-2.5"><dt className="text-body-sm text-fg-2">{t("home4.made")}</dt><dd className="m-0 text-body-sm font-semibold text-fg tabular">{t("home4.madeValue", { merged: r.merged, ended: r.ended })}</dd></div>
            <div className="flex items-center justify-between gap-3 py-2.5"><dt className="text-body-sm text-fg-2">{t("home4.typical")}</dt><dd className="m-0 text-body-sm font-semibold text-fg tabular">{r.typicalMs === null ? t("home4.typicalNone") : durText(t, r.typicalMs)}</dd></div>
            {r.spentUsd !== null && (
              <div className="flex items-center justify-between gap-3 py-2.5"><dt className="text-body-sm text-fg-2">{t("home4.spent")}</dt>
                <dd className="m-0 text-body-sm font-semibold text-fg tabular">{usdText(r.spentUsd)}</dd></div>
            )}
          </dl>
        </div>
        <div className="flex min-w-0 flex-col gap-3 xl:border-l xl:border-line xl:pl-8">
        {r.started || r.dots.length ? (
          <div className={cn("grid min-w-0 flex-1 gap-2", view === "projects" ? "content-start" : "content-end")}>
            {view === "projects" ? <ProjectBars h={h} /> : <RunsChart runs={r} now={now} bars={view === "bars"} />}
            {r.started > r.dots.length && <p className="m-0 text-caption text-fg-3">{t("home4.newest", { n: r.dots.length, total: r.started })}</p>}
          </div>
        ) : <div className="grid flex-1 content-center"><EmptyState icon={ColumnChartIcon} title={t(`home4.emptyRuns.${r.range}`)} description={t("home4.emptyRuns")} /></div>}
        <Legend />
        </div>
      </div>
      {r.attention && (
        <div role="status" data-slot="attention" className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4">
          <span aria-hidden="true" className="grid size-7 place-items-center rounded-md bg-fg text-bg"><Icon icon={AlertsIcon} className="size-4" /></span>
          <span className="min-w-0 flex-1 text-body-sm text-fg">{t(`home4.attention.${r.attention.kind}`, { n: r.attention.number })}</span>
          <Button asChild variant="secondary" size="sm"><Link href={withFrom(`${runHref(r.attention.runId)}?work=${r.attention.kind === "qaLastTry" ? "QA" : "CI"}`, "home")}>{t("home4.seeWork")}</Link></Button>
          <Button asChild size="sm"><Link href={withFrom(runHref(r.attention.runId), "home")}>{t("home4.openRun", { n: r.attention.number })}<Icon icon={ArrowRightIcon} className="size-4" /></Link></Button>
        </div>
      )}
    </Panel>
  );
}

/** Projects (PRD 0.83): one list of every project (decision 34: all live); per project its bars of the last 24 hours and what it is doing now. */
export function ProjectsCard({ h }: { h: Home }) {
  const t = useT();
  // An archived project is put away: Projects keeps it (PRD 1.31).
  const rows = h.projects.filter((p) => !p.archived);
  const mine = (id: string) => h.needsAction.items.filter((c) => c.projectId === id).length;
  const clock = useNow();
  // The hour a bar stands for, once the clock runs (the last bar is the current hour).
  const hourOf = (k: number) => (clock ? formatTime(Math.floor(clock / 3_600_000) * 3_600_000 - (23 - k) * 3_600_000) : "");
  return (
    <Panel size="roomy" title={t("home4.projects")} count={<Count value={rows.length} />}
      actions={<Link href="/aidlc/projects" className="inline-flex items-center gap-1 text-body-sm font-medium text-fg hover:underline">{t("home4.allProjects")}<Icon icon={ArrowRightIcon} className="size-4" /></Link>}>
      {!rows.length ? <EmptyState icon={FolderIcon} title={t("home4.projectsEmptyTitle")} description={t("home4.projectsEmpty")} /> : (
        <table className="w-full table-fixed border-collapse text-left">
          <thead><tr className="border-b border-line text-caption text-fg-3">
            <th scope="col" className="py-2.5 font-normal">{t("home4.col.project")}</th>
            <th scope="col" className="w-[46%] py-2.5 font-normal">{t("home4.col.runs")}</th>
            <th scope="col" className="w-36 py-2.5 font-normal">{t("home4.col.now")}</th>
          </tr></thead>
          <tbody className="stagger-children">
            {rows.map((p) => {
              const now = nowOf(p, mine(p.id));
              return (
                <tr key={p.id} className="border-t border-line first:border-t-0">
                  <td className="py-3 pr-4">
                    <Link href={`/aidlc/projects/${encodeURIComponent(p.id)}`} className="group flex items-center gap-3">
                      <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-md bg-tray text-fg-2 transition-transform duration-(--dur-fast) group-hover:scale-105"><Icon icon={FolderIcon} className="size-4" /></span>
                      <span className="grid min-w-0"><span className="truncate text-body font-semibold text-fg group-hover:underline">{p.name}</span>
                        <span className="truncate text-caption text-fg-3">{t("home4.wholeApp")}</span></span>
                    </Link>
                  </td>
                  <td className="py-3 pr-6">
                    <div className="flex h-6 items-stretch gap-0.5">
                      {p.hourly.map((b, k) => {
                        const s = barState(b), n = Object.values(b).reduce((x, y) => x + y, 0);
                        const name = s ? t(n === 1 ? "home4.barOne" : "home4.bar", { time: hourOf(k), n, state: t(`home4.legend.${s}`) }) : t("home4.barEmpty", { time: hourOf(k) });
                        return <span key={k} role="img" aria-label={name} title={name} className={cn("w-2 min-w-1 flex-1 rounded-xs", s ? (s === "queued" ? "bg-tray inset-ring-1 inset-ring-fg-2" : DOT_FILL[s]) : "bg-tray")} />;
                      })}
                    </div>
                  </td>
                  <td className="py-3 text-body-sm text-fg">
                    <span className="flex items-center gap-2">
                      <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", now.tone === "you" ? "bg-brand-accent" : now.tone === "running" ? "bg-chart-1" : now.tone === "stopped" ? "bg-down-mark" : "bg-fg-4")} />
                      {t(now.key, { n: now.n, time: now.at ? formatTime(now.at) : "" })}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Panel>
  );
}

/**
 * Needs your decision (PRD 0.83): small stacked cards, the top one open with the button that opens the plan, result,
 * question or run (never a decision from Home). J and K move, Enter opens.
 */
export function DecideCard({ h }: { h: Home }) {
  const t = useT();
  const router = useRouter();
  const items = h.needsAction.items.slice(0, 6);
  // The open card by its request and decision, not its place: the list is read again while someone is on it.
  const idOf = (c: Home["needsAction"]["items"][number]) => `${c.runId}-${c.gate}`;
  const [on, setOn] = useState<string>();
  const found = items.findIndex((c) => idOf(c) === on), at = Math.max(0, found), setAt = (k: number) => setOn(idOf(items[k]!));
  // The first card is open until someone picks another, and stays open like a picked one: no card changes under a hand on its way.
  if (items.length && found < 0) setOn(idOf(items[0]!));
  const list = useRef<HTMLOListElement>(null);
  const href = (k: number) => withFrom(items[k]!.gate === "answer" || items[k]!.gate === "parked" ? runHref(items[k]!.runId) : decisionHref(items[k]!.runId), "home");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (!items.length || e.metaKey || e.ctrlKey || e.altKey || tag === "INPUT" || tag === "TEXTAREA" || (e.target as HTMLElement | null)?.isContentEditable) return;
      if (e.key === "j" || e.key === "k") { e.preventDefault(); setAt(Math.max(0, Math.min(items.length - 1, at + (e.key === "j" ? 1 : -1)))); }
      else if (e.key === "Enter" && list.current?.contains(document.activeElement) && document.activeElement?.tagName !== "A") { router.push(href(at)); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const roles = (projectId: string) => h.projects.find((p) => p.id === projectId)?.roles ?? [];
  return (
    <Panel size="roomy" bodyClassName="flex flex-col" title={t("home4.decide")} count={<Count value={h.needsAction.total} />}
      actions={<Link href="/aidlc/decisions" className="inline-flex items-center gap-1 text-body-sm font-medium text-fg hover:underline">{t("home4.decisions")}<Icon icon={ArrowRightIcon} className="size-4" /></Link>}>
      {!items.length ? (
        <div data-slot="needs-empty" className="grid flex-1 content-center">
          <EmptyState icon={SuccessIcon} title={t("home4.nothing")} description={emptyNeedsAction(t, [...new Set(h.projects.flatMap((p) => p.roles))] as ProjectRole[], h.projects.length > 0)} />
        </div>
      ) : (
        <ol ref={list} className="m-0 mb-4 grid list-none grid-cols-1 gap-2 p-0">
          {items.map((c, k) => {
            const w = cardKind(c, roles(c.projectId));
            const open = k === at;
            return (
              <li key={idOf(c)} data-open={open ? "" : undefined} onMouseEnter={() => setAt(k)}
                className={cn("grid grid-cols-1 gap-1 rounded-lg px-4 py-3 transition-colors duration-(--dur-fast)", open ? "bg-card shadow-xs ring-1 ring-line" : "bg-tray hover:bg-inset")}>
                <div className="flex items-center gap-2 text-caption text-fg-2">
                  <span aria-hidden="true" className={cn("size-1.5 rounded-full", w.dot === "paused" ? DOT_FILL.paused : "bg-brand-accent")} />
                  <span className="min-w-0 flex-1 truncate">{t(w.kind)}{w.tie && ` · ${t(w.tie)}`}</span>
                  <span className="text-fg-3 tabular">{ageWords(t, c.waitingMs)}</span>
                </div>
                <span className="text-caption text-fg-3 tabular">#{c.number}</span>
                <Link href={href(k)} onFocus={() => setAt(k)} className="truncate text-body font-medium text-fg hover:underline">{c.title}</Link>
                <p className="m-0 truncate text-caption text-fg-3">{c.projectName}{c.risk && ` · ${riskText(t, c.risk)}`}</p>
                {open && (
                  <div className="mt-2 flex items-center justify-between gap-3 motion-safe:animate-reveal-in">
                    <Button asChild size="sm"><Link href={href(k)}>{t(w.open)}<Icon icon={ArrowRightIcon} className="size-4" /></Link></Button>
                    <span aria-hidden="true" className="text-caption text-fg-3">Enter</span>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <div className="mt-auto flex flex-wrap justify-between gap-2 border-t border-line pt-3 text-caption text-fg-3">
        <span>{h.needsAction.typicalWaitMs !== null && t("home4.typicalWait", { d: durText(t, h.needsAction.typicalWaitMs) })}</span>
        <span aria-hidden="true">{t("home4.keys")}</span>
      </div>
    </Panel>
  );
}
