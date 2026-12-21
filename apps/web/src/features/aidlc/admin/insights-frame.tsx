"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useMemo } from "react";
import { RESULTS_RANGES, type ResultsKind, type ResultsRange } from "@starterkit/shared/aidlc/admin-results";
import { Panel, Progress, Segmented } from "@starterkit/ui/ds";
import { formatNumber } from "@starterkit/ui/lib/format";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { RefreshIcon } from "@starterkit/ui/ui/icons";
import { PageHeader } from "@/components/shell/page-header";
import { ApiError } from "@/lib/client/api";
import { insightsState } from "@/lib/shared/admin-insights-state";
import { useT } from "../i18n/lang";

export type InsightsTab = "results" | "spending";
const TABS: readonly { tab: InsightsTab; href: string }[] = [{ tab: "results", href: "/aidlc/admin/metrics" }, { tab: "spending", href: "/aidlc/admin/costs" }];
/** The tab choices that stay when the other tab opens: the same project, range and kind. */
const SHARED = ["project", "range", "kind"] as const;

/** This page's address with one filter set, or removed with null; a new choice starts its list on page 1. */
function withParam(path: string, sp: { toString(): string }, k: string, v: string | null): string {
  const next = new URLSearchParams(sp.toString());
  next.delete("page");
  if (v === null) next.delete(k); else next.set(k, v);
  return `${path}${next.size ? `?${next}` : ""}`;
}

/** The Insights tabs' URL state (project, range, kind), its setter, and a tab's address that keeps the same choices. */
export function useInsightsUrl() {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const st = useMemo(() => insightsState(new URLSearchParams(sp.toString())), [sp]);
  const set = (k: "project" | "range" | "kind", v: string | null) => router.replace(withParam(path, sp, k, v), { scroll: false });
  const tabHref = (href: string) => {
    const keep = new URLSearchParams(SHARED.flatMap((k) => sp.getAll(k).map((v) => [k, v] as [string, string])));
    return `${href}${keep.size ? `?${keep}` : ""}`;
  };
  return { st, set, tabHref };
}

/**
 * A project in the URL that no longer exists (deleted, or a stale link) answers 404: true then, and the project leaves
 * the URL, so the tab shows every project instead of an error.
 */
export function useGoneProject(url: ReturnType<typeof useInsightsUrl>, error: unknown): boolean {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const gone = !!url.st.projectId && error instanceof ApiError && error.code === "not_found";
  useEffect(() => {
    if (gone) router.replace(withParam(path, sp, "project", null), { scroll: false });
  }, [gone, sp, router, path]);
  return gone;
}

/** The page header with an error in place of the tab: the data could not be read, with Retry. */
export function InsightsFailed({ onRetry }: { onRetry: () => void }) {
  const t = useT();
  return (
    <div className="grid gap-section">
      <PageHeader title={t("admin.insights.title")} />
      <Panel>
        <div className="grid justify-items-start gap-3">
          <p role="alert" className="m-0 text-body text-fg">{t("admin.loadFailed")}</p>
          <Button variant="secondary" onClick={onRetry}><Icon icon={RefreshIcon} />{t("data.retry")}</Button>
        </div>
      </Panel>
    </div>
  );
}

/**
 * Insights' frame (Q9, Q10, PRD "Area admin"): the page header, the tab's lead line (with the orange practice note), the
 * Results and Spending tabs, and the choices both read: the kind (live and practice never mixed), the project and the
 * range. The busy line shows while new choices load; `capped` says the answer read the latest runs only.
 */
export function InsightsFrame({ tab, url, data, practice, busy, stale, actions, children }: {
  tab: InsightsTab; url: ReturnType<typeof useInsightsUrl>; practice: boolean; busy: boolean; stale?: ReactNode; actions?: ReactNode; children: ReactNode;
  data: { kind: ResultsKind; kinds: { live: number; practice: number }; projects: readonly { id: string; name: string }[]; range: ResultsRange; capped: boolean; cap: number };
}) {
  const t = useT();
  const d = data;
  return (
    <div className="grid gap-section" aria-busy={busy || undefined}>
      <PageHeader title={t("admin.insights.title")} actions={actions} />
      {stale}
      <div className="grid gap-4">
        <p className="m-0 text-body text-fg-2">
          {t(`admin.${tab}.lead`)}
          {practice && <> <span data-slot="practice-data" className="text-degraded-ink">{t("admin.practice")}</span></>}
        </p>
        <nav aria-label={t("admin.tabs")} className="flex gap-6 border-b border-line">
          {TABS.map((x) => (
            <Link key={x.tab} href={url.tabHref(x.href)} aria-current={x.tab === tab ? "page" : undefined}
              className={x.tab === tab ? "-mb-px border-b-2 border-fg pb-2 text-body font-medium text-fg" : "-mb-px border-b-2 border-transparent pb-2 text-body text-fg-2 hover:text-fg"}>
              {t(`admin.tab.${x.tab}`)}
            </Link>
          ))}
        </nav>
        <div className="flex flex-wrap items-center gap-3">
          <Segmented<ResultsKind> label={t("admin.kind.label")} value={d.kind} onChange={(v) => url.set("kind", v)}
            options={[{ value: "live", label: t("admin.kind.live"), count: d.kinds.live }, { value: "practice", label: t("admin.kind.practice"), count: d.kinds.practice }]} />
          {d.projects.length > 1 && (
            <Segmented<string> label={t("admin.project.label")} value={url.st.projectId ?? ""} onChange={(v) => url.set("project", v || null)}
              options={[{ value: "", label: t("admin.project.all") }, ...d.projects.map((p) => ({ value: p.id, label: p.name }))]} />
          )}
          <span className="ml-auto">
            <Segmented<ResultsRange> label={t("admin.range.label")} value={d.range} onChange={(v) => url.set("range", v === "30d" ? null : v)}
              options={RESULTS_RANGES.map((r) => ({ value: r, label: t(`admin.range.${r}`) }))} />
          </span>
        </div>
        {busy && <div className="relative h-0"><Progress label={t("admin.loading")} hideLabel size="sm" className="absolute inset-x-0 top-0" /></div>}
        {d.capped && <p role="status" className="m-0 text-body-sm text-fg-2">{t("admin.capped", { n: formatNumber(d.cap) })}</p>}
      </div>
      {children}
    </div>
  );
}
