"use client";
import { useEffect, useRef, useState } from "react";
import type { CheckStep } from "@starterkit/shared/aidlc/security-check";
import type { SecurityCheckDto } from "@starterkit/shared/contracts/aidlc-security";
import { cn } from "@starterkit/ui/lib/cn";
import { DUR, usePrefersReducedMotion } from "@starterkit/ui/motion";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { ActiveUserIcon, ArrowRightIcon, CheckIcon, CloseIcon } from "@starterkit/ui/ui/icons";
import { passed, resultOf, stepsOf, whoOf, type CheckEvent, type Shown } from "../checks-model";
import { useT } from "../i18n/lang";
import { CHECK_ICON, CHECK_MARK, CheckFace } from "./check-face";

type Node = CheckStep | "you";
const AT: Record<Node, readonly [number, number]> = { copy: [.1, .5], secrets: [.36, .16], code: [.36, .5], libraries: [.36, .84], review: [.64, .5], you: [.9, .5] };
const NODES = Object.keys(AT) as Node[];
const EDGES: readonly (readonly [Node, Node])[] = [["copy", "secrets"], ["copy", "code"], ["copy", "libraries"], ["secrets", "review"], ["code", "review"], ["libraries", "review"], ["review", "you"]];
const H = 430, isGate = (n: Node) => n === "secrets" || n === "code" || n === "libraries";

/** The check as a network, in the drawing of a request's: the copy goes to three scanners, their findings to the Security Engineer. */
export default function CheckNet({ check: c, events, onSee }: { check: SecurityCheckDto; events: readonly CheckEvent[]; onSee: (step: CheckStep) => void }) {
  const t = useT(), still = usePrefersReducedMotion(), box = useRef<HTMLDivElement>(null), [w, setW] = useState(900), [sel, setSel] = useState<Node | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const st = stepsOf(c), of = (n: Node): Shown => (n === "you" ? (c.state === "done" ? "done" : "waiting") : st[n]);
  const name = (n: Node) => (n === "you" ? c.startedByName ?? t("checks.someone") : n === "copy" ? t("checks.net.copy") : whoOf(t, n)), xy = (n: Node) => [AT[n][0] * w, 36 + AT[n][1] * (H - 110)] as const;
  const cap = (n: Node) => { const s = of(n); return n === "you" ? t(s === "done" ? "checks.net.ready" : "checks.net.waitResult") : s === "running" ? t("checks.net.works") : s === "waiting" ? t("checks.net.idle") : resultOf(t, c, events, n, s); };
  const names = (list: readonly Node[]) => list.filter((n) => of(n) !== "off").map(name).join(", ");
  return (
    <div className="flex min-w-0 items-stretch gap-4">
      <div className="min-w-0 flex-1 rounded-lg border border-line p-4"><div ref={box} className="relative" style={{ height: H }}>
        <svg aria-hidden="true" className="pointer-events-none absolute inset-0 size-full overflow-visible" fill="none" strokeLinecap="round">
          {EDGES.map(([a, b]) => {
            const sa = of(a), sb = of(b), [x1, y1] = xy(a), [x2, y2] = xy(b), l = x1 + 36, r = x2 - 42, m = (l + r) / 2, d = `M${l} ${y1}C${m} ${y1} ${m} ${y2} ${r} ${y2}`;
            const gave = passed(sa) && sa !== "off" && sa !== "unchecked", on = sb === "running" && gave, over = !on && gave && passed(sb) && sb !== "off" && sb !== "unchecked";
            return <g key={a + b}><path d={d} strokeWidth={on || over ? 2.4 : 1.5} strokeDasharray={over ? undefined : on ? "6 8" : "2 7"} className={on ? "stroke-progress-mark" : over ? "stroke-fg-4" : "stroke-line-strong"} />
              {on && !still && <circle r={4.5} className="fill-progress-mark"><animateMotion dur={`${DUR.flash}s`} repeatCount="indefinite" path={d} /></circle>}</g>;
          })}
        </svg>
        {NODES.map((n) => {
          const s = of(n), [x, y] = xy(n), gate = isGate(n), mine = n === "review" && s !== "waiting" && s !== "unchecked", icon = n === "you" ? ActiveUserIcon : CHECK_ICON[n];
          return (
            <button key={n} type="button" aria-pressed={sel === n} onClick={() => setSel(sel === n ? null : n)} style={{ left: x - 80, top: y - 28 }}
              className="absolute grid w-40 cursor-pointer justify-items-center gap-3 rounded-lg text-center outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-4 focus-visible:outline-primary">
              <span aria-hidden="true" className="relative grid size-14 place-items-center">
                {gate ? <span className={cn("absolute inset-2 rotate-45 rounded-md border-2", s === "done" || s === "partly" ? "border-healthy-mark bg-healthy-soft" : s === "running" ? "animate-pulse border-progress-mark bg-progress-soft" : s === "unchecked" ? "border-degraded-mark bg-degraded-soft" : "border-line-strong bg-card")} />
                  : <><span className={cn("absolute inset-0 rounded-full", mine ? "bg-role-sec" : "bg-tray")} />
                    {s === "running" ? <span className="absolute -inset-2 animate-spin rounded-full border-3 border-progress-soft border-t-progress-mark border-r-progress-mark" /> : <span className={cn("absolute -inset-1.5 rounded-full border-2", s === "done" ? "border-healthy-mark" : s === "unchecked" ? "border-dashed border-degraded-mark" : "border-line-strong")} />}</>}
                <Icon icon={gate && s === "done" ? CheckIcon : icon} size={gate ? 18 : 24} strokeWidth={2.2} className={cn("relative", gate ? (s === "done" || s === "partly" ? "text-healthy-ink" : s === "running" ? "text-progress-ink" : s === "unchecked" ? "text-degraded-ink" : "text-fg-3") : mine ? "text-role-on" : "text-fg-2")} />
              </span>
              <span className="grid justify-items-center gap-0.5"><span className={cn("text-body-sm font-semibold", sel === n ? "text-progress-ink" : s === "waiting" || s === "off" ? "text-fg-3" : "text-fg")}>{name(n)}</span>
                <span className="inline-flex items-center gap-1.5 text-caption text-fg-3"><span aria-hidden="true" className={cn("size-1.5 rounded-full", CHECK_MARK[s])} />{cap(n)}</span></span>
            </button>
          );
        })}
      </div></div>
      {sel && (
        <aside aria-label={name(sel)} className="grid w-72 shrink-0 content-start gap-3 rounded-lg border border-line p-4 shadow-xs">
          <div className="flex items-start gap-2.5">{sel === "you" ? <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-tray text-fg-2"><Icon icon={ActiveUserIcon} size={16} /></span> : <CheckFace step={sel} size={32} />}
            <div className="grid min-w-0 flex-1 gap-1"><h3 className="m-0 text-title-sm text-fg">{name(sel)}</h3><p className="m-0 text-body-sm text-fg-3">{cap(sel)}</p></div>
            <Button variant="ghost" size="icon" aria-label={t("checks.net.close")} onClick={() => setSel(null)}><Icon icon={CloseIcon} /></Button></div>
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 rounded-md bg-tray p-3 text-body-sm text-fg">
            <dt className="text-fg-3">{t("checks.net.from")}</dt><dd className="m-0">{names(EDGES.filter((e) => e[1] === sel).map((e) => e[0])) || t("checks.net.origin")}</dd>
            <dt className="text-fg-3">{t("checks.net.to")}</dt><dd className="m-0">{names(EDGES.filter((e) => e[0] === sel).map((e) => e[1])) || t("checks.net.next")}</dd>
          </dl>
          {sel !== "you" && of(sel) !== "off" && of(sel) !== "waiting" && <Button variant="secondary" onClick={() => onSee(sel)}>{t("checks.seeWork")}<Icon icon={ArrowRightIcon} /></Button>}
        </aside>
      )}
    </div>
  );
}
