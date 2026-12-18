"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Notice, Panel, Segmented } from "@starterkit/ui/ds";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { formatDate, formatTime } from "@starterkit/ui/lib/format";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { RefreshIcon } from "@starterkit/ui/ui/icons";
import { Select } from "@starterkit/ui/ui/select";
import { LoadingShape } from "@/components/route-skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { usePrefs } from "@/lib/client/prefs-context";
import { DecideCard, ProjectsCard, RunsCard } from "./components/home-v4";
import { useT } from "./i18n/lang";
import { AIDLC_HOME_SHAPE } from "./shapes";
import { DecisionBell, NewRequest } from "./top-bar";
import { decisionHref, picked } from "./top-bar-model";
import { useAidlcHome } from "./use-aidlc";
import { useNow } from "./store";
import { homePart } from "./home-v4-model";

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
  const skeleton = useDelayedFlag(!q.data && !q.error);
  const busy = useDelayedFlag(q.isFetching && !!q.data);
  const setParam = (k: "range" | "part", v: string | null) => {
    const u = new URLSearchParams(search.toString());
    if (v) u.set(k, v); else u.delete(k);
    router.replace(`${path}${u.size ? `?${u}` : ""}`, { scroll: false });
  };
  const setRange = (next: Range) => setParam("range", next === "today" ? null : next);
  // The shared clock (0 on the server and while hydrating): until it ticks, the chart's now is its newest dot or its
  // window start, and the subline waits, so the server HTML stays filled and matches the first client render.
  const clock = useNow();
  const total = q.data?.needsAction.total ?? 0;
  const sub = clock ? t(total === 0 ? "home4.subNone" : total === 1 ? "home4.subOne" : "home4.sub", { date: formatDate(clock), time: formatTime(clock), n: total }) : "\u00a0";
  const header = (
    <PageHeader large title={t("home.title")} description={q.data ? sub : undefined}
      actions={<>
        {parts.length > 0 && (
          <Select aria-label={t("home4.part")} value={part ?? ""} onChange={(e) => setParam("part", e.target.value || null)} className="w-56" data-slot="home-part">
            <option value="">{t("home4.allParts")}</option>
            {parts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </Select>
        )}
        <Segmented label={t("home4.range")} value={range} onChange={setRange} options={RANGES.map((r) => ({ value: r, label: t(`home4.range.${r}`) }))} />
        <Button variant="secondary" size="icon" aria-label={t("home4.refresh")} title={t("home4.refresh")} aria-busy={busy || undefined} onClick={() => void q.refetch()}>
          <Icon icon={RefreshIcon} className={busy ? "size-4 motion-safe:animate-spin" : "size-4"} />
        </Button>
        <DecisionBell />
        <NewRequest />
      </>} />
  );
  if (q.error && !q.data) {
    return (
      <div className="grid gap-section">
        {header}
        <Panel>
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
    <div className="grid gap-section" aria-busy={busy || undefined}>
      {header}
      {q.error && <Notice tone="warn" live>{t("data.stale")}</Notice>}
      <RunsCard h={h} now={now} />
      <div className="grid items-start gap-section xl:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)]">
        <ProjectsCard h={h} />
        <DecideCard h={h} />
      </div>
    </div>
  );
}
