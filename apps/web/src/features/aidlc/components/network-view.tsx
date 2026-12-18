"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { DUR, usePrefersReducedMotion } from "@starterkit/ui/motion";
import { formatMinor } from "@starterkit/ui/lib/format";
import { cn } from "@starterkit/ui/lib/cn";
import { Button } from "@starterkit/ui/ui/button";
import { Icon, type IconData } from "@starterkit/ui/ui/icon";
import {
  ActiveUserIcon, AllowlistIcon, ArrowRightIcon, CloseIcon, CommitIcon, ComponentsIcon, DiskIcon, GaugeIcon, InfraIcon, RoleArchitectIcon,
  RoleBusinessAnalystIcon, RoleDesignerIcon, RoleEngineerIcon, RoleQaIcon, RoleSecurityIcon, RoleSystemAnalystIcon, RoleTestAutomationIcon, SecureIcon,
} from "@starterkit/ui/ui/icons";
import { deskCountText, deskName, deskRole, deskStatus, edgesOf, type Desk, type DeskKind, type DeskRole, type DeskState, type Edge, type Network } from "../network";
import { useT } from "../i18n/lang";
import { useNow } from "../store";
import { agoText } from "./status-line";
import type { T } from "../i18n";
import type { LegendItem } from "@starterkit/ui/ds";
import { statusTone } from "@/lib/shared/categories";

const ICON: Record<DeskRole, IconData> = {
  Owner: ActiveUserIcon, BusinessAnalyst: RoleBusinessAnalystIcon, Planner: RoleSystemAnalystIcon, Architect: RoleArchitectIcon, Designer: RoleDesignerIcon,
  TestAutomation: RoleTestAutomationIcon, Builder: RoleEngineerIcon, CI: AllowlistIcon, Security: RoleSecurityIcon, QA: RoleQaIcon, Verified: CommitIcon,
  Approver: SecureIcon, Frontend: ComponentsIcon, Backend: InfraIcon, Database: DiskIcon, DevOps: GaugeIcon,
};
/** The small kind label in a desk's corner (v2): plain text, never a chip. */
const kindText = (t: T, k: DeskKind) => t(`net.kind.${k}`);
/** The state's mark: a filled dot for done and working, a ring for waiting, none for the rest; always beside its words. */
const MARK: Partial<Record<DeskState, string>> = {
  done: "bg-healthy-mark", working: "bg-progress-mark", waiting: "border border-degraded-ink", stopped: "bg-down-mark",
};
const INK: Record<DeskState, string> = {
  done: "text-healthy-ink", working: "text-progress-ink", waiting: "text-degraded-ink", stopped: "text-down-ink", todo: "text-fg-3", skipped: "text-fg-3", unassigned: "text-fg-3",
};
const NOW: readonly DeskState[] = ["working", "waiting", "stopped"];

function Mark({ state }: { state: DeskState }) {
  const m = MARK[state];
  return m ? <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", m)} /> : null;
}

function DeskButton({ desk, selected, onSelect }: { desk: Desk; selected: boolean; onSelect: (id: string) => void }) {
  const t = useT();
  const quiet = desk.state === "unassigned" || desk.state === "skipped";
  return (
    <button
      type="button" data-desk={desk.id} data-state={desk.state} aria-label={deskName(t, desk)} aria-pressed={selected} onClick={() => onSelect(desk.id)}
      className={cn(
        "grid w-full min-w-0 gap-1.5 rounded-lg border bg-card p-2.5 text-left transition-[border-color,box-shadow] duration-(--dur-fast)",
        "outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary",
        quiet ? "border-dashed border-line-strong bg-transparent" : "border-line shadow-xs",
        desk.state === "working" && "border-progress-ink",
        selected && "ring-2 ring-primary",
      )}
    >
      {/* At the narrowest desktop width the kind label drops under the icon rather than being cut (PRD 12.10.4). */}
      <span aria-hidden="true" className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
        <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-md bg-tray", quiet ? "text-fg-4" : "text-fg-2")}>
          <Icon icon={ICON[desk.role]} size={15} />
        </span>
        <span className="ml-auto text-caption text-fg-3">{kindText(t, desk.kind)}</span>
      </span>
      <span className={cn("text-body-sm font-medium [overflow-wrap:anywhere]", quiet ? "text-fg-3" : "text-fg")}>{deskRole(t, desk)}</span>
      <span className={cn("flex min-w-0 items-start gap-1.5 text-caption", desk.sentBack ? "text-progress-ink" : INK[desk.state])}>
        <span className="mt-1.5"><Mark state={desk.state} /></span>
        <span className={cn("min-w-0", desk.sentBack ? "whitespace-nowrap" : "[overflow-wrap:anywhere]")}>{deskStatus(t, desk)}</span>
      </span>
    </button>
  );
}

type Path = Edge & { d: string; label?: { x: number; y: number } };
/** Each edge's path from the desks' boxes, relative to the diagram's box. */
function pathsFrom(el: HTMLElement, edges: readonly Edge[]): Path[] {
  const o = el.getBoundingClientRect();
  const at = (id: string) => el.querySelector<HTMLElement>(`[data-desk="${id}"]`)?.getBoundingClientRect();
  return edges.flatMap((e) => {
    const a = at(e.from), b = at(e.to);
    if (!a || !b) return [];
    if (e.back) {
      // Out of the check's left side, round the corner and down into the Software Engineer's top (or up into its bottom).
      const x1 = a.left - o.left, y1 = a.top + a.height / 2 - o.top, bx = b.left + b.width / 2 - o.left;
      const by = y1 < b.top ? b.top - o.top : b.bottom - o.top;
      return [{ ...e, d: `M ${x1} ${y1} C ${bx} ${y1}, ${bx} ${y1}, ${bx} ${by}`, label: { x: x1, y: y1 } }];
    }
    if (e.vertical) {
      const x = a.left + a.width / 2 - o.left;
      return [{ ...e, d: `M ${x} ${a.bottom - o.top} L ${x} ${b.top - o.top}` }];
    }
    const x1 = a.right - o.left, y1 = a.top + a.height / 2 - o.top, x2 = b.left - o.left, y2 = b.top + b.height / 2 - o.top, m = (x2 - x1) / 2;
    return [{ ...e, d: `M ${x1} ${y1} C ${x1 + m} ${y1}, ${x2 - m} ${y2}, ${x2} ${y2}` }];
  });
}

/**
 * The edges as paths, measured from where the desks sit: when the diagram's box first gets its size and whenever it
 * changes (the observer reports once on observe), and again when the edges themselves change (`key`).
 */
function useEdgePaths(box: React.RefObject<HTMLDivElement | null>, edges: readonly Edge[]): Path[] {
  const [paths, setPaths] = useState<Path[]>([]);
  const latest = useRef(edges);
  const key = edges.map((e) => `${e.from}>${e.to}:${e.state}`).join("|");
  useLayoutEffect(() => {
    latest.current = edges;
  });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setPaths(pathsFrom(el, latest.current)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [box, key]);
  return paths;
}

const STROKE: Record<Edge["state"], string> = { done: "stroke-fg-4", active: "stroke-progress-ink", todo: "stroke-line-strong" };

function Edges({ paths }: { paths: readonly Path[] }) {
  const reduced = usePrefersReducedMotion();
  const t = useT();
  return (
    <>
    <svg aria-hidden="true" className="pointer-events-none absolute inset-0 size-full overflow-visible">
      <defs>
        <marker id="net-back-head" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
          <path d="M 0 0 L 8 4 L 0 8 z" className="fill-progress-ink" />
        </marker>
      </defs>
      {paths.map((p) => (
        <path key={`${p.from}-${p.to}${p.back ? "-back" : ""}`} d={p.d} fill="none" data-edge={p.back ? "back" : p.state} className={STROKE[p.state]}
          strokeWidth={p.state === "active" ? 2 : p.state === "done" ? 1.5 : 1} strokeDasharray={p.state === "todo" ? "3 4" : undefined}
          markerEnd={p.back ? "url(#net-back-head)" : undefined} />
      ))}
      {/* One dot travels the handoff in progress; under reduced motion it is not drawn (the colour and the words say it). */}
      {!reduced && paths.filter((p) => p.state === "active").map((p) => (
        <circle key={`dot-${p.from}-${p.to}`} r={3.5} className="fill-progress-ink">
          <animateMotion dur={`${DUR.flash}s`} repeatCount="indefinite" path={p.d} />
        </circle>
      ))}
    </svg>
    {/* The sent-back arc's words sit over its corner; the Software Engineer's desk says the same in its counter. */}
    {paths.filter((p) => p.back && p.label && p.round).map((p) => (
      <span key={`label-${p.from}`} aria-hidden="true" data-slot="net-back" style={{ left: p.label!.x, top: p.label!.y }}
        className="pointer-events-none absolute -translate-x-full -translate-y-full pr-2 pb-1 text-caption whitespace-nowrap text-progress-ink">
        {t("net.back", { used: p.round!.used, max: p.round!.max })}
      </span>
    ))}
    </>
  );
}

export interface DeskDetail {
  doing?: string; last?: string;
  /** The desk's latest events, newest first, in the viewer's words (v2: three at most are shown). */
  recent?: readonly { text: string; at: number }[];
}

/** A desk waits on a decision when it is the person whose turn it is, or the desk a parked run stopped at. */
const DECIDING: readonly DeskState[] = ["waiting", "stopped"];

function Panel({ desk, network, edges, now, cost, details, onSeeWork, onOpenDecision, onClose }: {
  desk: Desk; network: Network; edges: readonly Edge[]; now: string; cost: { spentUsd: number; capUsd: number };
  details: Readonly<Record<string, DeskDetail>>; onSeeWork: (id: string) => void; onOpenDecision?: (id: string) => void; onClose: () => void;
}) {
  const t = useT();
  const all = network.columns.flat();
  const name = (id: string) => { const d = all.find((x) => x.id === id); return d ? deskRole(t, d) : id; };
  const from = [...new Set(edges.filter((e) => e.to === desk.id).map((e) => name(e.from)))];
  const to = [...new Set(edges.filter((e) => e.from === desk.id && !e.back).map((e) => name(e.to)))];
  const usd = (n: number) => "$" + formatMinor(BigInt(Math.round(n * 100)), 2);
  const count = deskCountText(t, desk);
  // Sent back by a check: the tries that matter are that check's rounds (CI's own, or QA's rework on this desk).
  const back = edges.find((e) => e.back && e.to === desk.id && e.round);
  const tries = back ? t(`net.count.${back.from === "ci" ? "ci" : "rework"}`, back.round!) : count;
  const decide = onOpenDecision != null && DECIDING.includes(desk.state);
  const doing = details[desk.id]?.doing ?? (NOW.includes(desk.state) ? now : t(`net.doing.${desk.state as "done"}`));
  // Nothing goes on from a stopped desk: the panel says who decides instead of where the work would go.
  const deciders = all.filter((d) => d.kind === "person" && d.state === "waiting").map((d) => deskRole(t, d));
  const rows: [string, string][] = [
    [t("net.panel.from"), from.join(", ") || t("net.panel.nobody")],
    desk.state === "waiting" && desk.kind === "person"
      ? [t("net.panel.waiting"), t("net.panel.decides", { who: deskRole(t, desk) })]
      : desk.state === "stopped" && deciders.length
      ? [t("net.panel.waiting"), t("net.panel.decides", { who: deciders.join(", ") })]
      : [t("net.panel.to"), to.join(", ") || t("net.panel.nobody")],
    ...(tries ? [[t("net.panel.tries"), t("net.panel.triesOf", { count: tries, max: back?.round?.max ?? desk.count!.max })] as [string, string]] : []),
    [t("net.panel.cost"), t("net.panel.costOf", { spent: usd(cost.spentUsd), cap: usd(cost.capUsd) })],
  ];
  const recent = (details[desk.id]?.recent ?? []).slice(0, 3);
  const clock = useNow();
  const work = desk.state !== "unassigned" && desk.state !== "skipped";
  return (
    <aside aria-live="polite" className="grid h-full content-start gap-3 rounded-lg border border-line bg-card p-4 shadow-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="grid min-w-0 gap-1">
          <h3 className="text-title-sm text-fg">{deskRole(t, desk)}</h3>
          <p className="m-0 flex flex-wrap items-center gap-x-2 text-body-sm">
            <span className="text-fg-3">{kindText(t, desk.kind)}</span>
            <span className={cn("flex items-center gap-1.5", INK[desk.state])}><Mark state={desk.state} />{deskStatus(t, desk)}</span>
          </p>
        </div>
        <Button variant="ghost" size="icon" aria-label={t("net.panel.close")} onClick={onClose}><Icon icon={CloseIcon} /></Button>
      </div>
      <p className="text-body text-fg">{doing}</p>
      {desk.state !== "unassigned" && (
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 rounded-md bg-tray p-3 text-body-sm">
          {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-fg-3">{k}</dt><dd className="m-0 text-fg">{v}</dd></div>)}
        </dl>
      )}
      {desk.state !== "unassigned" && (
        <div className="grid gap-1.5">
          <p className="m-0 text-caption font-medium text-fg-3">{t("net.panel.last")}</p>
          {recent.length > 0 ? (
            <ul className="m-0 grid list-none gap-1.5 p-0">
              {recent.map((r, i) => (
                <li key={i} className="flex items-start justify-between gap-3 text-body-sm">
                  <span className="min-w-0 text-fg-2">{r.text}</span>
                  <span className="shrink-0 text-caption text-fg-3 tabular-nums">{clock ? agoText(t, clock - r.at) : ""}</span>
                </li>
              ))}
            </ul>
          ) : <p className="m-0 text-body-sm text-fg-2">{details[desk.id]?.last ?? t("net.panel.none")}</p>}
        </div>
      )}
      <div className="mt-auto grid gap-2">
        {decide && <Button onClick={() => onOpenDecision(desk.id)}>{t("net.panel.openDecision")}</Button>}
        {work && (
          <div className="grid gap-1">
            <Button variant={decide ? "secondary" : "default"} onClick={() => onSeeWork(desk.id)}>{t("net.panel.seeWork")}<Icon icon={ArrowRightIcon} /></Button>
            <p className="m-0 text-center text-caption text-fg-3">{t("net.panel.seeWorkHint")}</p>
          </div>
        )}
      </div>
    </aside>
  );
}

/**
 * The marks in words for a Panel's legend button (Less text, PRD 0.57), the same words as the inline legend: done,
 * working (the system runs the handoffs), waiting, the parked runs, not started and not assigned.
 */
export function networkLegend(t: T, { mine, parked }: { mine: boolean; parked: number }): LegendItem[] {
  return [
    { health: statusTone("done"), label: t("net.legend.done") },
    { health: statusTone("running"), label: t("net.legend.working"), description: t("net.legend.system") },
    { health: statusTone("check"), label: t(mine ? "net.legend.waiting" : "net.legend.waitingOn") },
    { health: statusTone("parked"), label: t("net.legend.parked", { n: parked }) },
    { health: statusTone("nothing"), label: t("net.legend.todo") },
    { health: statusTone("skipped"), label: t("net.legend.unassigned") },
  ];
}

function Legend({ parked, mine }: { parked: number; mine: boolean }) {
  const t = useT();
  const item = (mark: React.ReactNode, text: string) => <li className="flex items-center gap-1.5">{mark}{text}</li>;
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-6 gap-y-2 text-caption text-fg-3">
      <p className="m-0">{t("net.legend.system")} · {t("net.legend.parked", { n: parked })}</p>
      <ul aria-label={t("net.legend.label")} className="m-0 flex min-w-0 list-none flex-wrap items-center gap-x-4 gap-y-1 p-0">
        {item(<Mark state="done" />, t("net.legend.done"))}
        {item(<Mark state="working" />, t("net.legend.working"))}
        {item(<Mark state="waiting" />, t(mine ? "net.legend.waiting" : "net.legend.waitingOn"))}
        {item(<span aria-hidden="true" className="w-4 border-t border-dashed border-line-strong" />, t("net.legend.todo"))}
        {item(<span aria-hidden="true" className="size-2.5 rounded-xs border border-dashed border-line-strong" />, t("net.legend.unassigned"))}
      </ul>
    </div>
  );
}

/**
 * The network view (PRD §12.10, decision 22): desks that widen left to right, handoffs as curves between neighbouring
 * columns and short links down the verification column, one moving dot on the handoff in progress, the selected desk's
 * panel on the right, the legend under it. Edges are aria-hidden: each desk is a button whose name says its state.
 */
export function NetworkView({ network, now, cost, parked, details = {}, initial, legend = true, onSeeWork, onOpenDecision }: {
  network: Network; now: string; cost: { spentUsd: number; capUsd: number }; parked: number;
  /** false: the legend is behind the surrounding Panel's legend button (`networkLegend`, PRD 0.57), not under the drawing. */
  legend?: boolean;
  details?: Readonly<Record<string, DeskDetail>>; initial?: string; onSeeWork: (id: string) => void;
  /** Opens the decision card (the gate, or the parked run's page); without it the panel offers no decision button. */
  onOpenDecision?: (id: string) => void;
}) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const edges = edgesOf(network);
  const paths = useEdgePaths(box, edges);
  const all = network.columns.flat();
  const first = initial ?? all.find((d) => NOW.includes(d.state))?.id ?? all[0]?.id;
  const [selected, setSelected] = useState<string | null>(first ?? null);
  const desk = selected ? all.find((d) => d.id === selected) : undefined;
  const last = network.columns.length - 1;
  // Closing the panel empties the choice and gives focus back to the desk it described.
  const close = () => {
    const id = selected;
    setSelected(null);
    if (id) requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(`[data-desk="${id}"]`)?.focus());
  };
  return (
    <section aria-label={t("net.label")} className="flex min-w-0 items-stretch gap-4">
      {/* The drawing's card grows to the panel's height (v2); its legend sits at the card's base. */}
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-4 rounded-lg border border-line p-4">
        {/* The checks' column takes what its cards need, so a round stays on one line ("Sent back · round 1 of 2"). */}
        <div ref={box} className="relative grid min-w-0 flex-1 items-center gap-x-6 pt-6 pb-2"
          style={{ gridTemplateColumns: `repeat(${Math.max(network.columns.length - 1, 0)}, minmax(0, 1fr)) auto` }}>
          <Edges paths={paths} />
          {network.columns.map((col, i) => (
            <div key={i} className={cn("relative flex min-w-0 flex-col", i === last ? "gap-4" : "gap-3")}>
              {col.map((d) => <DeskButton key={d.id} desk={d} selected={d.id === desk?.id} onSelect={setSelected} />)}
            </div>
          ))}
        </div>
        {legend && <Legend parked={parked} mine={all.some((d) => d.mine)} />}
      </div>
      {desk && <div className="w-72 shrink-0"><Panel desk={desk} network={network} edges={edges} now={now} cost={cost} details={details} onSeeWork={onSeeWork} onOpenDecision={onOpenDecision} onClose={close} /></div>}
    </section>
  );
}
