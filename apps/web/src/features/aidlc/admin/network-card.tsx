"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo } from "react";
import type { AdminNetworkRunDto } from "@starterkit/shared/contracts/aidlc-admin";
import { type Column, ColumnsMenu, DataTable, EmptyState, ErrorState, InfoTip, Panel, Progress, RelativeTime, Toolbar } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { formatNumber } from "@starterkit/ui/lib/format";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { Skeleton } from "@starterkit/ui/ui/skeleton";
import { ActiveUserIcon, AllowlistIcon, CloseIcon, LogIcon, SecureIcon } from "@starterkit/ui/ui/icons";
import { SavedViewsMenu } from "@/components/saved-views-menu";
import { errorText } from "@/lib/client/api";
import { useTableQuery } from "@/lib/client/use-table-query";
import type { InsightsState } from "@/lib/shared/admin-insights-state";
import { ADMIN_NETWORK_RUNS } from "@/lib/shared/queries";
import { panelCount } from "../components/count";
import { StaleNotice } from "../components/stale-notice";
import { roleFill } from "../components/role-avatar";
import { ROLE_ICON } from "../components/role-rail-view";
import { useT } from "../i18n/lang";
import type { T } from "../i18n";
import { deskRole, type Desk } from "../network";
import { discOf, placesOf } from "../network-shape";
import { boxOf, combinedDesks, drawnLines, shelfOf, type DrawnLine } from "./network-model";
import { useAdminNetwork } from "./use-admin-insights";
import { listError } from "../list-error";

const STROKE: Record<DrawnLine["kind"], string> = { handoff: "stroke-fg-4", back: "stroke-degraded-mark", parked: "stroke-down-mark" };
const DOT: Record<DrawnLine["kind"], string> = { handoff: "bg-fg-4", back: "bg-degraded-mark", parked: "bg-down-mark" };
/** The loading shape: the low box a straight path draws in, so most answers come without a jump. */
const LOW = boxOf({ desks: [], lines: [] });
const pct = (v: number, of: number) => `${(v / of) * 100}%`;

/** An agent in its role's colour and glyph, a person grey, the checks' gate a diamond: the same marks as a run's own network. */
function Mark({ desk }: { desk: Desk }) {
  const r = discOf(desk);
  if (desk.kind === "gate") {
    return (
      <span className="relative grid place-items-center" style={{ width: r * 2, height: r * 2 }}>
        <span className="absolute inset-0 rotate-45 rounded-md border-2 border-line-strong bg-card" />
        <Icon icon={AllowlistIcon} className="relative size-4 text-fg-2" />
      </span>
    );
  }
  const icon = desk.kind === "person" ? (desk.role === "Approver" ? SecureIcon : ActiveUserIcon) : ROLE_ICON[desk.role as keyof typeof ROLE_ICON];
  return (
    <span className={cn("grid place-items-center rounded-full", desk.kind === "agent" ? cn(roleFill(desk.role), "text-role-on") : "bg-tray text-fg-2")} style={{ width: r * 2, height: r * 2 }}>
      <Icon icon={icon} className="size-5" />
    </span>
  );
}

/** A handoff line counts each run once, so its runs carry no "times" of their own. */
function runColumns(t: T, kind: DrawnLine["kind"]): Column<AdminNetworkRunDto>[] {
  const columns: Column<AdminNetworkRunDto>[] = [
    { key: "request", header: t("admin.net.col.request"), mobile: "title", hideable: false, cell: (r) => (
      <Link href={`/aidlc/requests/${encodeURIComponent(r.id)}`} className="grid text-body-sm hover:underline">
        <span className="font-medium text-fg">#{r.number} {r.title}</span>
      </Link>
    ) },
    { key: "project", header: t("admin.net.col.project"), mobile: "meta", cell: (r) => <span className="whitespace-nowrap text-body-sm text-fg-2">{r.projectName}</span> },
    { key: "times", header: t("admin.net.col.times"), mobile: "meta", className: "tabular-nums", cell: (r) => <span className="text-body-sm text-fg">{formatNumber(r.times)}</span> },
    { key: "createdAt", header: t("admin.net.col.sent"), mobile: "meta", sortable: true, cell: (r) => <RelativeTime at={Date.parse(r.createdAt)} /> },
  ];
  return kind === "handoff" ? columns.filter((c) => c.key !== "times") : columns;
}

/** The runs behind the chosen line (FR-UI-25), a server list with its page in the URL. */
function LineRuns({ st, line, kind, title, onClear }: { st: InsightsState; line: string; kind: DrawnLine["kind"]; title: string; onClear: () => void }) {
  const t = useT();
  const def = useMemo(() => ADMIN_NETWORK_RUNS(st, line), [st, line]);
  const list = useTableQuery<AdminNetworkRunDto, Record<never, string>>(def);
  const columns = runColumns(t, kind);
  return (
    <Panel flush icon={LogIcon} title={t("admin.net.runs")} description={title} count={panelCount(list.total, list.totalCapped)}
      toolbar={<Toolbar end={<><SavedViewsMenu /><ColumnsMenu columns={columns} hidden={list.hidden} onChange={list.setHidden} />
        <Button variant="ghost" size="sm" onClick={onClear}><Icon icon={CloseIcon} />{t("admin.net.clear")}</Button></>}>{null}</Toolbar>}>
      <DataTable label={t("admin.net.runs")} columns={columns} hidden={list.hidden} rows={list.rows} rowKey={(r) => r.id} loading={list.loading}
        sort={list.sort} onSortChange={list.onSortChange} paging={list.paging}
        error={list.loadError ? { title: t("admin.net.loadFailed"), cause: errorText(list.loadError), onRetry: () => void list.query.refetch() } : null}
        empty={{ icon: LogIcon, title: t("admin.net.noRuns.title"), description: t("admin.net.noRuns.text") }} />
    </Panel>
  );
}

/**
 * Insights / Results, "Where work gets stuck" (PRD §12.10.3, FR-UI-25, F-B5): every run Results counts on one drawing of
 * the desks, a thicker line used more; a send-back arcs over the desks, a parking drops to the shelf. A line is chosen by
 * pressing it or its row in the list, and the runs it counts open below, their line and page in the URL.
 */
export function NetworkCard({ st }: { st: InsightsState }) {
  const t = useT();
  const q = useAdminNetwork(st);
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const chosen = sp.get("line");
  const choose = (key: string | null) => {
    const next = new URLSearchParams(sp.toString());
    next.delete("page");
    if (key === null || key === chosen) next.delete("line"); else next.set("line", key);
    router.replace(`${path}${next.size ? `?${next}` : ""}`, { scroll: false });
  };
  const skeleton = useDelayedFlag(!q.data && !q.error);
  const d = q.data;
  const lines = useMemo(() => (d ? drawnLines(t, d) : []), [t, d]);
  // A line no run of this range or project used (a new choice, an old link) leaves the URL, so the hint shows again.
  // The range's own answer decides, never the one kept on screen while it loads (Back to a link with its line).
  const missing = !!d && !q.isPlaceholderData && !!chosen && !lines.some((l) => l.key === chosen);
  const busy = useDelayedFlag(q.isFetching && q.isPlaceholderData);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `choose` is rebuilt each render; the URL changes once.
  useEffect(() => { if (missing) choose(null); }, [missing]);
  // The lead line behind an info button beside the title, so the head lines up with its neighbours' (design's check).
  const title = <span className="inline-flex items-center gap-1">{t("admin.net.title")}<InfoTip label={t("admin.net.title")}>{t("admin.net.lead")}</InfoTip></span>;
  if (q.error && !d) {
    return <Panel size="roomy" title={t("admin.net.title")}><ErrorState {...listError(t, q.error, t("admin.net.loadFailed"), () => void q.refetch())} /></Panel>;
  }
  if (!d) return <Panel size="roomy" title={title}><div aria-busy={skeleton} style={{ aspectRatio: `${LOW.w} / ${LOW.h}` }}>{skeleton && <Skeleton className="size-full rounded-lg" />}</div></Panel>;
  const net = combinedDesks(d.desks);
  const box = boxOf(d);
  const places = placesOf(net, box, box.mid), shelf = shelfOf(box);
  const picked = lines.find((l) => l.key === chosen);
  const footnote = [d.read === 1 ? t("admin.net.readOne") : t("admin.net.read", { n: formatNumber(d.read) }), d.unread ? t("admin.net.unread", { n: formatNumber(d.unread) }) : null].filter(Boolean).join(" ");
  return (
    <div className="grid gap-4">
      <Panel size="roomy" title={title} footnote={footnote} notice={q.error ? <StaleNotice q={q} /> : undefined}>
        {busy && <div className="relative h-0"><Progress label={t("admin.loading")} hideLabel size="sm" className="absolute inset-x-0 top-0" /></div>}
        {!lines.length ? <EmptyState icon={LogIcon} title={t("admin.net.empty.title")} description={t("admin.net.empty.text")} /> : (
          <div className="grid gap-5">
            <div data-slot="combined-network" className="relative w-full" style={{ aspectRatio: `${box.w} / ${box.h}` }}>
              <svg aria-hidden="true" viewBox={`0 0 ${box.w} ${box.h}`} className="absolute inset-0 size-full overflow-visible" fill="none" strokeLinecap="round">
                {lines.some((l) => l.kind === "parked") && <line x1={16} x2={box.w - 16} y1={shelf} y2={shelf} className="stroke-down-mark" strokeWidth={2} strokeDasharray="6 6" />}
                {lines.map((l) => (
                  // The list below is the keyboard's way to the same lines; here a press with the pointer chooses one too.
                  <g key={l.key} data-line={l.key} data-kind={l.kind} className="cursor-pointer" onClick={() => choose(l.key)}>
                    <path d={l.d} strokeWidth={18} className="stroke-transparent" />
                    <path d={l.d} strokeWidth={l.width} className={cn(chosen === l.key ? "stroke-primary" : STROKE[l.kind], "transition-colors duration-(--dur-fast)")} />
                  </g>
                ))}
              </svg>
              {net.columns.flat().map((desk) => {
                const p = places.get(desk.id)!;
                return (
                  <div key={desk.id} data-desk={desk.id} className="pointer-events-none absolute grid -translate-x-1/2 justify-items-center gap-2 text-center"
                    style={{ left: pct(p.x, box.w), top: pct(p.y - discOf(desk), box.h) }}>
                    <Mark desk={desk} />
                    <span className="max-w-32 rounded-sm bg-card px-1 text-body-sm font-semibold text-balance text-fg">{deskRole(t, desk)}</span>
                  </div>
                );
              })}
              {lines.some((l) => l.kind === "parked") && (
                <span className="absolute right-4 pt-1 text-caption text-down-ink" style={{ top: pct(shelf, box.h) }}>{t("admin.net.shelf")}</span>
              )}
            </div>
            <div className="grid gap-2">
              <h3 className="text-body-sm font-semibold text-fg">{t("admin.net.lines")}</h3>
              <ul className="grid gap-1 md:grid-cols-2">
                {lines.map((l) => (
                  <li key={l.key}>
                    <button type="button" aria-pressed={chosen === l.key} onClick={() => choose(l.key)}
                      className={cn("flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left outline-none hover:bg-tray focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary", chosen === l.key && "bg-tray")}>
                      <span aria-hidden="true" className={cn("h-1.5 shrink-0 rounded-full", DOT[l.kind])} style={{ width: `${Math.max(8, l.width * 6)}px` }} />
                      <span className="min-w-0 flex-1 truncate text-body-sm text-fg">{l.text}</span>
                      <span className="shrink-0 text-caption text-fg-3 tabular-nums">{l.count}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </Panel>
      {picked ? <LineRuns st={st} line={picked.key} kind={picked.kind} title={`${picked.text} · ${picked.count}`} onClear={() => choose(null)} />
        : lines.length > 0 && <p className="text-body-sm text-fg-3">{t("admin.net.pick")}</p>}
    </div>
  );
}
