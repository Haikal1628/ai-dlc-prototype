"use client";
import { useLayoutEffect, useRef, useState, type ComponentProps, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import type { Limit, Step } from "@starterkit/shared/aidlc/run";
import { DUR, useDelayedFlag, usePrefersReducedMotion } from "@starterkit/ui/motion";
import { formatMinor } from "@starterkit/ui/lib/format";
import { cn } from "@starterkit/ui/lib/cn";
import { InfoTip } from "@starterkit/ui/ds/info-tip";
import { Button } from "@starterkit/ui/ui/button";
import { Icon, type IconData } from "@starterkit/ui/ui/icon";
import { ActiveUserIcon, AllowlistIcon, ArrowRightIcon, CheckIcon, CloseIcon, RefreshIcon, SecureIcon } from "@starterkit/ui/ui/icons";
import {
  deskCountText, deskName, deskRole, deskStatus, edgeId, edgesOf, handedOn, ROLE_OF, lineName, lineNote, lineStateText, lineTitle,
  type Desk, type DeskRole, type DeskState, type Edge, type Network,
} from "../network";
import { SIZE, discOf, pathOf, placesOf, type Place, type Size } from "../network-shape";
import { useT } from "../i18n/lang";
import { networkFrom, recentFrom, type RunNetwork } from "../run-network";
import { useNow } from "../store";
import { roleFill } from "./role-avatar";
import { ROLE_ICON } from "./role-rail-view";
import { agoText } from "./status-line";

/** The agents' own glyphs (role-rail-view), a person, the Admin's approving shield, and the gate's checklist. */
const ICON: Record<DeskRole, IconData> = { ...ROLE_ICON, Owner: ActiveUserIcon, CI: AllowlistIcon, Approver: SecureIcon };
/** The state's mark beside its words: filled for done, working and stopped, a ring for the rest. */
const MARK: Record<DeskState, string> = {
  done: "bg-healthy-mark", working: "bg-progress-mark", asking: "border border-progress-mark", stopped: "bg-down-mark", waiting: "border border-degraded-ink",
  todo: "border border-fg-4", skipped: "border border-dashed border-fg-4", unassigned: "border border-dashed border-fg-4",
};
const INK: Record<DeskState, string> = {
  done: "text-fg-3", working: "text-fg-3", asking: "text-fg-3", waiting: "text-degraded-ink", stopped: "text-down-ink", todo: "text-fg-3", skipped: "text-fg-3", unassigned: "text-fg-3",
};
const RING: Partial<Record<DeskState, string>> = {
  done: "border-healthy-mark", todo: "border-line-strong", asking: "border-progress-mark", waiting: "border-degraded-mark", stopped: "border-down-mark",
};
const GATE: Record<DeskState, string> = {
  done: "border-healthy-mark bg-healthy-soft text-healthy-ink", working: "border-progress-mark bg-progress-soft text-progress-ink",
  stopped: "border-down-mark bg-down-soft text-down-ink", waiting: "", asking: "", skipped: "", unassigned: "", todo: "border-line-strong bg-card text-fg-3",
};
const SENT_BACK = "border-degraded-mark bg-degraded-soft text-degraded-ink";
const NOW: readonly DeskState[] = ["working", "asking", "waiting", "stopped"];
const inkOf = (d: Desk) => (d.sentBack ? "text-degraded-ink" : INK[d.state]);
/** Off this run: drawn as an empty dashed circle. */
const quiet = (d: Desk) => d.state === "unassigned" || d.state === "skipped";
const discFill = (d: Desk) => (quiet(d) || d.kind !== "agent" ? "bg-tray text-fg-2" : roleFill(d.role));

function Mark({ desk, className }: { desk: Desk; className?: string }) {
  return <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", desk.sentBack ? "bg-degraded-mark" : MARK[desk.state], className)} />;
}

/** An agent (its role's colour and glyph, the glyph alone raised), a person (grey), or the checks' gate (a diamond). */
function Disc({ desk, still }: { desk: Desk; still: boolean }) {
  if (desk.kind === "gate") {
    // Its own checks failed: amber. Sent back by a later check, it passed and keeps its green check.
    const failed = !!desk.sentBack && !desk.sentBack.by;
    return (
      <span className="relative grid size-full place-items-center">
        {failed && <span className="absolute -inset-1.5 rotate-45 rounded-lg bg-degraded-mark/20 motion-safe:animate-pulse" />}
        <span className={cn("absolute inset-0 rotate-45 rounded-md border-2", failed ? SENT_BACK : GATE[desk.state])} />
        <span className={cn("relative grid place-items-center", failed ? "text-degraded-ink" : GATE[desk.state].split(" ").at(-1))}>
          {failed || desk.state === "stopped" ? <span className="text-body font-bold">!</span>
            : <Icon icon={desk.state === "done" ? CheckIcon : ICON.CI} size={16} strokeWidth={2} />}
        </span>
      </span>
    );
  }
  const work = desk.kind === "agent" && desk.state === "working", ring = RING[desk.state];
  return (
    <span className="relative grid size-full place-items-center">
      {/* What glows around the circle takes no pointer: a line is pressed right up to where it ends. */}
      {work && <>
        <span className="pointer-events-none absolute -inset-4.5 rounded-full bg-progress-mark/10 motion-safe:animate-pulse" />
        <span className="pointer-events-none absolute -inset-2 rounded-full border-3 border-progress-soft" />
        <span data-slot="net-spin" className="pointer-events-none absolute -inset-2 rounded-full border-3 border-transparent border-t-progress-mark border-r-progress-mark motion-safe:animate-spin" />
      </>}
      {!work && ring && <span className={cn("absolute -inset-1.5 rounded-full border-2", ring, desk.state === "waiting" && !still && "motion-safe:animate-pulse")} />}
      <span className={cn("grid size-full place-items-center rounded-full transition-transform duration-(--dur-fast) group-hover:scale-105",
        quiet(desk) ? "border-2 border-dashed border-line-strong bg-tray text-fg-4" : discFill(desk))}>
        <Icon icon={ICON[desk.role]} size={work ? 28 : desk.kind === "person" ? 20 : 24} strokeWidth={2.3}
          className={desk.kind === "agent" && !quiet(desk) ? "drop-shadow-role-icon" : undefined} />
      </span>
    </span>
  );
}

/**
 * One party, its circle centred on its place with its words under it. The button is as wide as its column but takes the
 * pointer only on the circle and the words, so the lines beside the circle stay clickable.
 */
function DeskButton({ desk, person, place, width, selected, still, onSelect }: {
  still: boolean; desk: Desk; person: string | null; place: Place; width: number; selected: boolean; onSelect: (id: string) => void;
}) {
  const t = useT();
  const r = discOf(desk);
  // The task bar: the tasks finished, from the latest task list; without one there is no bar.
  const part = desk.state === "working" && desk.task != null && desk.of ? (desk.task - 1) / desk.of : null;
  const status = <span className={cn("text-caption text-balance [overflow-wrap:anywhere]", inkOf(desk))}><Mark desk={desk} className="mr-1.5 inline-block align-middle" />{deskStatus(t, desk).replaceAll(" · ", "\u00a0· ")}</span>;
  return (
    <button type="button" data-desk={desk.id} data-state={desk.state} aria-label={deskName(t, desk, person)} aria-pressed={selected} onClick={() => onSelect(desk.id)}
      style={{ left: place.x - width / 2, top: place.y - r, width }}
      className="group pointer-events-none absolute z-10 grid justify-items-center gap-2.5 rounded-lg px-0.5 text-center outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-4 focus-visible:outline-primary">
      <span aria-hidden="true" className="pointer-events-auto block cursor-pointer" style={{ width: r * 2, height: r * 2 }}><Disc desk={desk} still={still} /></span>
      <span aria-hidden="true" className="pointer-events-auto grid min-w-0 cursor-pointer justify-items-center gap-0.5">
        <span className={cn("text-body-sm font-semibold text-balance [overflow-wrap:anywhere]", selected ? "text-progress-ink" : quiet(desk) ? "text-fg-3" : "text-fg")}>{person ?? deskRole(t, desk)}</span>
        {person && <span className="text-caption text-fg-3">{deskRole(t, desk)}</span>}
        {status}
        {part != null && <span data-slot="net-task" className="mt-1 block h-1.5 w-20 overflow-hidden rounded-full bg-tray"><span className="block h-full rounded-full bg-progress-mark" style={{ width: `${Math.round(part * 100)}%` }} /></span>}
      </span>
    </button>
  );
}

/** The drawing's box, measured before the first paint and whenever it changes; the mockup's own size until then. */
function useSize(box: RefObject<HTMLDivElement | null>): Size {
  const [size, setSize] = useState<Size>(SIZE);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const read = () => { if (el.clientWidth && el.clientHeight) setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight })); };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [box]);
  return size;
}

const STROKE: Record<Edge["state"], string> = { done: "stroke-fg-4", active: "stroke-progress-mark", todo: "stroke-line-strong" };

/** One handoff line: a button (click, Enter or Space) that shows what it carried, with a wide invisible path to hit. */
function Line({ edge, d, selected, still, onSelect }: { edge: Edge; d: string; selected: boolean; still: boolean; onSelect: (id: string) => void }) {
  const t = useT();
  const id = edgeId(edge), moving = edge.state === "active" && !still;
  const press = (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(id); } };
  return (
    <g role="button" tabIndex={0} data-edge={id} data-state={edge.back ? "back" : edge.state} aria-label={lineName(t, edge)} aria-pressed={selected}
      onClick={() => onSelect(id)} onKeyDown={press} className="group cursor-pointer outline-none" fill="none" strokeLinecap="round">
      {/* The focus ring follows the line: a wide stroke with the card's colour inside it. */}
      <path d={d} strokeWidth={12} className="stroke-primary opacity-0 group-focus-visible:opacity-100" />
      <path d={d} strokeWidth={8} className="stroke-card opacity-0 group-focus-visible:opacity-100" />
      <path d={d} strokeWidth={10} className={cn("transition-opacity duration-(--dur-fast)", edge.back ? "stroke-degraded-mark/20" : "stroke-progress-mark/20", selected ? "opacity-100" : "opacity-0 group-hover:opacity-60")} />
      <path d={d} className={edge.back ? "stroke-degraded-mark" : STROKE[edge.state]} strokeWidth={edge.state === "todo" ? 1.5 : 2.4}
        strokeDasharray={edge.state === "todo" ? "2 7" : edge.state === "active" ? "6 8" : undefined}>
        {moving && <animate attributeName="stroke-dashoffset" from={edge.back ? 0 : 14} to={edge.back ? 14 : 0} dur={`${DUR.flash}s`} repeatCount="indefinite" />}
      </path>
      <path d={d} strokeWidth={22} stroke="transparent" pointerEvents="stroke" />
      {/* One dot travels the handoff in progress, or back to who fixes it; under reduced motion it is not drawn. */}
      {moving && (
        <circle r={4.5} className={edge.back ? "fill-degraded-mark" : "fill-progress-mark"}>
          <animateMotion dur={`${DUR.flash}s`} repeatCount="indefinite" path={d} calcMode="linear" keyTimes="0;1" keyPoints={edge.back ? "1;0" : "0;1"} />
        </circle>
      )}
    </g>
  );
}

export interface DeskDetail {
  doing?: string; last?: string;
  /** The desk's latest events, newest first, in the viewer's words (three at most are shown). */
  recent?: readonly { text: string; at: number; seq?: number }[];
}

function SidePanel({ title, sub, lead, status, close, onClose, children }: {
  title: string; sub?: string; lead?: ReactNode; status: ReactNode; close: string; onClose: () => void; children: ReactNode;
}) {
  return (
    <aside aria-live="polite" data-slot="net-panel" className="grid h-full content-start gap-3 rounded-lg border border-line bg-card p-4 shadow-xs">
      <div className="flex items-start gap-2.5">
        {lead}
        <div className="grid min-w-0 flex-1 gap-1">
          <h3 className="text-title-sm text-fg">{title}</h3>
          {sub && <p className="m-0 text-body-sm text-fg-3">{sub}</p>}
          <div className="text-body-sm">{status}</div>
        </div>
        <Button variant="ghost" size="icon" aria-label={close} onClick={onClose}><Icon icon={CloseIcon} /></Button>
      </div>
      {children}
    </aside>
  );
}

/** Files listed for one handoff; the rest are counted. */
const FILES_SHOWN = 8;
/** A run file by its own name; any other file by its path. */
const fileName = (path: string) => path.replace(/^\.aidlc\/runs\/\d+\//, "");

/** What a line carried (PRD §12.10.2 "Klik garis", Q34): the artifact, its version and when, read from the run's log. */
function LinePanel({ edge, log, ended, state, wholeFrom, wait, onRetry, onClose }: {
  edge: Edge; log: readonly RunEvent[]; ended: boolean; state: LogState; wholeFrom: number; wait: ReactNode; onRetry?: () => void; onClose: () => void;
}) {
  const t = useT();
  const clock = useNow();
  const h = handedOn(edge, log), note = h && lineNote(edge, h);
  // "Yet" only while this run can still hand something over here; a line behind the work says what its log lacks.
  const none = state === "cut" ? "net.line.cut" : state === "partial" ? "net.line.partial" : ended && edge.state === "todo" && !edge.again ? "net.line.never" : ended || edge.state === "done" || edge.again || edge.back ? "net.line.notRecorded" : "net.line.none";
  const status = lineStateText(t, edge);
  const thing = h && h.what !== "files" ? t(`net.line.${h.what}`) : null;
  return (
    <SidePanel onClose={onClose} close={t("net.line.close")} title={lineTitle(t, edge)}
      status={<span className={edge.back ? "text-degraded-ink" : edge.state === "active" ? "text-progress-ink" : "text-fg-3"}>{status.charAt(0).toUpperCase() + status.slice(1)}</span>}>
      {wait ?? (!h ? <div className="grid justify-items-start gap-2">
        <p className="m-0 text-body text-fg-2">{t(none)}</p>
        {state === "partial" && onRetry && <Button variant="secondary" onClick={onRetry}><Icon icon={RefreshIcon} />{t("data.retry")}</Button>}
      </div> : <>
        {note && <p className="m-0 text-body-sm text-fg-2">{note === "elsewhere" ? t("net.line.elsewhere", { to: t.actor(h.to!), next: deskRole(t, { role: ROLE_OF[edge.to]! }) }) : t(`net.line.${note}`)}</p>}
        {h.seq < wholeFrom && <p className="m-0 text-body-sm text-fg-2">{t("net.line.maybeNewer")}</p>}
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 rounded-md bg-tray p-3 text-body-sm">
          {h.from && <div className="contents"><dt className="text-fg-3">{t("net.panel.from")}</dt><dd className="m-0 text-fg">{t.actor(h.from)}</dd></div>}
          {h.to && <div className="contents"><dt className="text-fg-3">{t("net.panel.to")}</dt><dd className="m-0 text-fg">{t.actor(h.to)}</dd></div>}
          <div className="contents"><dt className="text-fg-3">{t("net.line.when")}</dt><dd className="m-0 text-fg tabular-nums">{clock ? agoText(t, Math.max(0, clock - h.at)) : ""}</dd></div>
        </dl>
        <div className="grid gap-1.5">
          <p className="m-0 text-caption font-medium text-fg-3">{t(edge.back ? "net.line.came" : "net.line.artifact")}</p>
          {thing && <p className="m-0 text-body text-fg">{thing}</p>}
          {h.files.length > 0 ? (
            <ul className="m-0 grid list-none gap-2 p-0">
              {h.files.slice(0, FILES_SHOWN).map((f) => (
                <li key={f.path} className="grid gap-0.5 text-body-sm">
                  <span className="font-mono text-fg [overflow-wrap:anywhere]" title={f.path}>{fileName(f.path)}</span>
                  <span className="text-caption text-fg-3">{t("net.line.version")} <span className="font-mono" title={f.version}>{f.version.slice(0, 8)}</span></span>
                </li>
              ))}
              {h.files.length > FILES_SHOWN && <li className="text-body-sm text-fg-3">{t("g2.moreFiles", { n: h.files.length - FILES_SHOWN })}</li>}
            </ul>
          ) : h.what === "files" && <p className="m-0 text-body-sm text-fg-2">{t("net.line.noFiles")}</p>}
        </div>
      </>)}
    </SidePanel>
  );
}

/** A desk waits on a decision when it is the person whose turn it is, or where the run waits: a parked run's last desk, or an open question's. */
const DECIDING: readonly DeskState[] = ["waiting", "asking", "stopped"];

function DeskPanel({ desk, person, network, edges, now, cost, details, wait, wholeFrom, onSeeWork, onOpenDecision, onClose }: {
  wait: ReactNode; wholeFrom: number; desk: Desk; person: string | null; network: Network; edges: readonly Edge[]; now: string; cost: { spentUsd: number };
  details: Readonly<Record<string, DeskDetail>>; onSeeWork: (id: string) => void; onOpenDecision?: (id: string) => void; onClose: () => void;
}) {
  const t = useT();
  const all = network.columns.flat();
  const name = (id: string) => { const d = all.find((x) => x.id === id); return d ? deskRole(t, d) : id; };
  const from = [...new Set(edges.filter((e) => e.to === desk.id).map((e) => name(e.from)))];
  const to = [...new Set(edges.filter((e) => e.from === desk.id).map((e) => name(e.to)))];
  const usd = (n: number) => "$" + formatMinor(BigInt(Math.round(n * 100)), 2);
  const count = deskCountText(t, desk);
  // Sent back by a check: the tries that matter are that check's rounds (CI's own, or the rework Security and QA ask).
  const by = desk.id === "builder" || desk.sentBack ? all.find((d) => d.id === network.back) : undefined;
  const tries = by ? deskCountText(t, by) : count;
  const decide = onOpenDecision != null && DECIDING.includes(desk.state);
  const own = details[desk.as ?? desk.id];
  const doing = own?.doing ?? (NOW.includes(desk.state) ? now : desk.sentBack?.by ? t("net.doing.passedBack", { who: name(desk.sentBack.by) })
    : desk.again || desk.sentBack ? t("net.doing.ranBefore") : desk.state === "todo" && network.ended ? t("net.doing.notReached") : t(`net.doing.${desk.off ? "off" : (desk.state as "done")}`));
  // Nothing goes on from a stopped desk: the panel says who decides instead of where the work would go.
  const deciders = all.filter((d) => d.kind === "person" && d.state === "waiting").map((d) => deskRole(t, d));
  // Less text (Q48): the row says the round, the "i" beside Tries what happens at the limit.
  const rows: [string, string, string?][] = [
    [t("net.panel.from"), from.join(", ") || t("net.panel.nobody")],
    desk.state === "waiting" && desk.kind === "person"
      ? [t("net.panel.waiting"), t("net.panel.decides", { who: deskRole(t, desk) })]
      : (desk.state === "stopped" || desk.state === "asking") && deciders.length
      ? [t("net.panel.waiting"), t("net.panel.decides", { who: deciders.join(", ") })]
      : [t("net.panel.to"), to.join(", ") || t("net.panel.nobody")],
    ...(tries ? [[t("net.panel.tries"), tries, t("net.panel.triesOf", { max: by?.sentBack?.max ?? desk.count!.max })] as [string, string, string]] : []),
    [t("net.panel.cost"), usd(cost.spentUsd)],
  ];
  const recent = (own?.recent ?? []).slice(0, 3);
  const clock = useNow();
  const work = desk.state !== "unassigned" && desk.state !== "skipped";
  return (
    <SidePanel onClose={onClose} close={t("net.panel.close")} title={person ?? deskRole(t, desk)} sub={person ? deskRole(t, desk) : undefined}
      lead={<span aria-hidden="true" className={cn("grid size-8 shrink-0 place-items-center rounded-full", discFill(desk))}><Icon icon={ICON[desk.role]} size={16} strokeWidth={2} /></span>}
      status={<span className={cn("flex items-center gap-1.5", inkOf(desk))}><Mark desk={desk} />{deskStatus(t, desk)}</span>}>
      <p className="text-body text-fg">{doing}</p>
      {desk.as && <p className="m-0 text-body-sm text-fg-2">{t("net.doing.as", { old: t.actor(desk.as), now: deskRole(t, desk) })}</p>}
      {desk.state !== "unassigned" && (
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 rounded-md bg-tray p-3 text-body-sm">
          {rows.map(([k, v, rule]) => <div key={k} className="contents"><dt className="text-fg-3">{k}</dt><dd className="m-0 flex items-center gap-1 text-fg"><span>{v}</span>{rule && <InfoTip label={k}>{rule}</InfoTip>}</dd></div>)}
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
          ) : own?.last ? <p className="m-0 text-body-sm text-fg-2">{own.last}</p> : wait ?? <p className="m-0 text-body-sm text-fg-2">{t(wholeFrom > 0 ? "net.panel.nonePart" : "net.panel.none")}</p>}
          {recent.length > 0 && (recent[0]!.seq ?? Infinity) < wholeFrom && <p className="m-0 text-caption text-fg-3">{t("net.panel.maybeNewer")}</p>}
        </div>
      )}
      <div className="mt-auto grid gap-2">
        {decide && <Button onClick={() => onOpenDecision(desk.id)}>{t("net.panel.openDecision")}</Button>}
        {work && (
          <div className="grid gap-1">
            <Button variant={decide ? "secondary" : "default"} onClick={() => onSeeWork(desk.as ?? desk.id)}>{t("net.panel.seeWork")}<Icon icon={ArrowRightIcon} /></Button>
            <p className="m-0 text-center text-caption text-fg-3">{t("net.panel.seeWorkHint")}</p>
          </div>
        )}
      </div>
    </SidePanel>
  );
}

/** Whether the run's events are here: `cut`, a very long run's middle is not read; `partial`, a page is not loaded; else none is yet, or could be. */
export type LogState = "ready" | "cut" | "partial" | "loading" | "failed";
/** What stands in for facts from the log while it is not here: that it loads, or that it did not, with the way to try again. */
function LogWait({ state, onRetry }: { state: LogState; onRetry?: () => void }) {
  const t = useT();
  const shown = useDelayedFlag(state === "loading");
  if (state === "failed") {
    return (
      <div className="grid justify-items-start gap-2">
        <p role="alert" className="m-0 text-body-sm text-fg">{t("net.log.failed")}</p>
        {onRetry && <Button variant="secondary" onClick={onRetry}><Icon icon={RefreshIcon} />{t("data.retry")}</Button>}
      </div>
    );
  }
  return shown ? <p aria-busy="true" className="m-0 text-body-sm text-fg-2">{t("net.log.loading")}</p> : null;
}

/** The names of the people on the run, where the page knows them; without one the job name stands alone. */
export interface NetworkPeople { owner?: string | null; approver?: string | null }

/**
 * The network view (PRD §12.10, decision 22, v3): two people, six agents and the checks' gate on even columns, symmetric
 * about the middle, with one line per handoff between neighbours. A circle opens its panel on the right, a line what was
 * handed over on it; both are buttons with their state in their name. Work sent back turns its own lines amber instead of
 * adding one. The marks' legend is behind the surrounding Panel's legend button (`networkLegend`, PRD 0.57), and the
 * "Now" sentence is the page header's: neither is drawn here (rulings of 23 Dec 2026).
 */
export function NetworkView({ network, now, cost, details = {}, people = {}, log = [], logState = "ready", wholeFrom = 0, onRetryLog, initial, onSeeWork, onOpenDecision }: {
  network: Network; now: string; cost: { spentUsd: number };
  details?: Readonly<Record<string, DeskDetail>>; people?: NetworkPeople;
  /** The run's log: what each line carried is read from it. */
  log?: readonly RunEvent[]; logState?: LogState; onRetryLog?: () => void;
  /** From this seq on every event is here (`useRunEvents`): what is older may not be the latest. */
  wholeFrom?: number;
  initial?: string; onSeeWork: (id: string) => void;
  /** Opens the decision card (the gate, or the parked run's page); without it the panel offers no decision button. */
  onOpenDecision?: (id: string) => void;
}) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const size = useSize(box), reduced = usePrefersReducedMotion(), still = reduced || !!network.still;
  const wait = logState === "loading" || logState === "failed" ? <LogWait state={logState} onRetry={onRetryLog} /> : null;
  const edges = edgesOf(network), places = placesOf(network, size);
  const all = network.columns.flat(), step = size.w / Math.max(1, network.columns.length);
  // A desk's id or a line's (`edgeId`): one choice, one panel.
  const [selected, setSelected] = useState<string | null>(initial ?? all.find((d) => NOW.includes(d.state))?.id ?? all[0]?.id ?? null);
  const desk = all.find((d) => d.id === selected), line = edges.find((e) => edgeId(e) === selected);
  const personOf = (d: Desk) => (d.id === "owner" ? people.owner : d.id === "approver" ? people.approver : null) ?? null;
  // Closing the panel empties the choice and gives focus back to what it described.
  const close = () => {
    const id = selected;
    setSelected(null);
    if (id) requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(`[data-desk="${id}"], [data-edge="${id}"]`)?.focus());
  };
  return (
    <section aria-label={t("net.label")} className="flex min-w-0 items-stretch gap-4">
      <div className="flex min-w-0 flex-1 rounded-lg border border-line bg-card p-4">
        <div ref={box} className="relative min-h-110 min-w-0 flex-1">
          {all.map((d) => <DeskButton key={d.id} desk={d} person={personOf(d)} place={places.get(d.id)!} width={step} selected={d.id === selected} still={still} onSelect={setSelected} />)}
          <svg role="group" aria-label={t("net.lines")} className="pointer-events-none absolute inset-0 size-full overflow-visible">
            {edges.map((e) => <Line key={edgeId(e)} edge={e} d={pathOf(network, places, e, step)} selected={edgeId(e) === selected} still={still} onSelect={setSelected} />)}
          </svg>
        </div>
      </div>
      {(desk ?? line) && (
        <div className="w-72 shrink-0">
          {desk ? <DeskPanel desk={desk} person={personOf(desk)} network={network} edges={edges} now={now} cost={cost} details={details} wait={wait} wholeFrom={wholeFrom} onSeeWork={onSeeWork} onOpenDecision={onOpenDecision} onClose={close} />
            : line && <LinePanel edge={line} log={log} ended={!!network.ended} state={logState} wholeFrom={wholeFrom} wait={wait} onRetry={onRetryLog} onClose={close} />}
        </div>
      )}
    </section>
  );
}

/** The run page's network view: the run read into its network here, not in the page's first load (`run-network.ts`). */
export function RunNetworkView({ network, steps, limits, details, ...rest }: Omit<ComponentProps<typeof NetworkView>, "network"> & {
  network?: Network | RunNetwork; steps: readonly Step[]; limits: { ci: Limit; rework: Limit; replan: Limit };
}) {
  const t = useT();
  return <NetworkView {...rest} network={networkFrom(network, steps, limits)} details={details ?? recentFrom(t, network)} />;
}
