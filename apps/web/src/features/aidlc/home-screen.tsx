"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Panel, Segmented } from "@starterkit/ui/ds";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { formatTime } from "@starterkit/ui/lib/format";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { RefreshIcon } from "@starterkit/ui/ui/icons";
import { PartFilter } from "./components/part-filter";
import { LoadingShape } from "@/components/route-skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { usePrefs } from "@/lib/client/prefs-context";
import { DecideCard, ProjectsCard, RunsCard } from "./components/home-v4";
import { useT } from "./i18n/lang";
import { AIDLC_HOME_SHAPE } from "./shapes";
import { HomeNew } from "./home-new";
import { DecisionBell } from "./top-bar";
import { decisionHref, picked } from "./top-bar-model";
import { useAidlcHome } from "./use-aidlc";
import { useAidlcReadAgain } from "./use-aidlc-home";
import { useNow } from "./store";
import { homePart, viewOf } from "./home-v4-model";
import { StaleNotice } from "./components/stale-notice";

/** The run page of a decision, opened at its Decision card (PRD 12.4: one press opens the card). */
export { decisionHref };

const RANGES = ["today", "7d", "30d"] as const;
type Range = (typeof RANGES)[number];
const rangeOf = (v: string | null): Range => ((RANGES as readonly string[]).includes(v ?? "") ? (v as Range) : "today");

/**
 * Home v4 (PRD 0.83): no top bar; the title with today's date, time and how many decisions wait, the range (in the
 * URL), refresh, the bell and New request. Then the Runs card across the page, Projects on the left and Needs your
 * decision on the right. Five states: the loading shape (after 150 ms), a failure with a retry, the last data under a
 * stale notice (a new range keeps the last answer under the busy line), empty sections that say what appears, the data.
 */
export function AidlcHomeScreen() {
  const t = useT();
  const router = useRouter();
  const path = usePathname();
  const search = useSearchParams();
  const range = rangeOf(search.get("range"));
  // The sidebar's project picker narrows Home; a project the viewer lost is All projects.
  const all = useAidlcHome();
  const project = picked(all.data?.projects ?? [], usePrefs().prefs.project);
  // A part of the picked project narrows it further (PRD 0.85); the sidebar's tree links here with ?part=.
  const part = homePart(all.data?.projects ?? [], project, search.get("part"));
  const parts = all.data?.projects.find((p) => p.id === project)?.parts ?? [];
  const q = useAidlcHome(project ?? undefined, range, part);
  useAidlcReadAgain(30);
  const skeleton = useDelayedFlag(!q.data && !q.error);
  const busy = useDelayedFlag(q.isFetching && !!q.data);
  const setParam = (k: "range" | "part" | "view", v: string | null) => {
    const u = new URLSearchParams(search.toString());
    if (v) u.set(k, v); else u.delete(k);
    router.replace(`${path}${u.size ? `?${u}` : ""}`, { scroll: false });
  };
  const setRange = (next: Range) => setParam("range", next === "today" ? null : next);
  // The shared clock (0 on the server and while hydrating): until it ticks, the chart's now is its newest dot or its
  // window start, and the subline waits, so the server HTML stays filled and matches the first client render.
  const clock = useNow();
  const total = q.data?.needsAction.total ?? 0;
  const sub = clock ? t(total === 0 ? "home4.subNone" : total === 1 ? "home4.subOne" : "home4.sub", { date: t.date(clock), time: formatTime(clock), n: total }) : "\u00a0";
  const header = (
    <PageHeader large title={t("home.title")} description={q.data ? sub : undefined}
      actions={<>
        {parts.length > 0 && (
          <PartFilter parts={parts} value={part} onChange={(p) => setParam("part", p)} />
        )}
        <Segmented size="lg" label={t("home4.range")} value={range} onChange={setRange} options={RANGES.map((r) => ({ value: r, label: t(`home4.range.${r}`) }))} />
        <span aria-hidden="true" className="mx-1 h-5 w-px bg-line" />
        <Button variant="secondary" size="icon" className="size-9" aria-label={t("home4.refresh")} title={t("home4.refresh")} aria-busy={busy || undefined} onClick={() => void q.refetch()}>
          <Icon icon={RefreshIcon} className={busy ? "size-4 motion-safe:animate-spin" : "size-4"} />
        </Button>
        <DecisionBell />
        <HomeNew />
      </>} />
  );
  if (q.error && !q.data) {
    return (
      <div className="grid gap-6">
        {header}
        <Panel size="roomy">
          <div className="grid justify-items-start gap-3">
            <p role="alert" className="m-0 text-body text-fg">{t("home.loadFailed")}</p>
            <Button variant="secondary" onClick={() => void q.refetch()}><Icon icon={RefreshIcon} />{t("data.retry")}</Button>
          </div>
        </Panel>
      </div>
    );
  }
  const h = q.data;
  if (!h || skeleton) return <LoadingShape sections={AIDLC_HOME_SHAPE} shown={skeleton} />;
  const now = clock || Math.max(h.runs.from, ...h.runs.dots.map((d) => d.at));
  return (
    <div className="grid gap-6" aria-busy={busy || undefined}>
      {header}
      {q.error && <StaleNotice q={q} />}
      <RunsCard h={h} now={now} view={viewOf(search.get("view"))} onView={(v) => setParam("view", v === "dots" ? null : v)} />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(20rem,1fr)]">
        <ProjectsCard h={h} />
        <DecideCard h={h} />
      </div>
    </div>
  );
}
