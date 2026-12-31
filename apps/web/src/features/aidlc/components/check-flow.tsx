"use client";
import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { CHECK_STEPS, type CheckStep } from "@starterkit/shared/aidlc/security-check";
import type { SecurityCheckDto } from "@starterkit/shared/contracts/aidlc-security";
import { ChunkBoundary, Panel, Segmented } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { ArrowRightIcon } from "@starterkit/ui/ui/icons";
import { beganOf, nowOf, passed, resultOf, stepsOf, timeOf, tookOf, whoOf, type CheckEvent, type Shown } from "../checks-model";
import { useT } from "../i18n/lang";
import { useNow } from "../store";
import { CHECK_ICON, CheckFace } from "./check-face";
import { CheckLog } from "./check-source";
import { CheckEye, useCheckEye } from "./check-work";
import { LazyShape } from "./lazy-shape";
import { useOfficeScreen } from "./office-screen";

// Each opens on a press, so it loads then (AGENTS §9).
const CheckWork = dynamic(() => import("./check-work"), { ssr: false });
const CheckNet = dynamic(() => import("./check-net"), { ssr: false, loading: () => <LazyShape h={460} /> });
const CheckOffice = dynamic(() => import("./check-office"), { ssr: false });

const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
export interface CheckLogRead { events: readonly CheckEvent[]; read: boolean; failed: boolean; retry: () => void }

/** How long the step at work has been at it; null until the log or the check says when it began. */
function useSince(c: SecurityCheckDto, events: readonly CheckEvent[], step: CheckStep | null): number | null {
  const now = useNow(), from = step && beganOf(events, c.startedAt, step);
  return from === null ? null : Math.max(0, now - from);
}

/** What happens now: who works, for how long, the code under their eye and the last lines they said. */
function NowPanel({ c, log, onSee }: { c: SecurityCheckDto; log: CheckLogRead; onSee: () => void }) {
  const t = useT(), k = nowOf(c), ms = useSince(c, log.events, k), eye = useCheckEye(c, log.events);
  if (!k) return null;
  return (
    <Panel title={t("checks.now")} size="roomy" actions={<Button variant="secondary" size="sm" onClick={onSee}>{t("checks.seeWork")}</Button>}>
      <div data-slot="check-now" className="grid gap-4">
        <div className="flex items-center gap-3"><CheckFace step={k} live />
          <div className="grid gap-0.5"><p aria-live="polite" className="m-0 text-body font-medium text-fg">{t(`checks.doing.${k}`)}</p>{ms !== null && <p className="m-0 text-body-sm text-fg-3 tabular">{t("checks.now.for", { time: timeOf(t, ms) })}</p>}</div></div>
        <div className="grid h-64 grid-cols-[minmax(0,3fr)_minmax(0,2fr)] divide-x divide-code-sep overflow-hidden rounded-xl bg-code-panel text-code-ink ring-1 ring-code-sep">
          <CheckEye eye={eye} events={log.events} small />
          <div className="grid min-h-0 content-end"><CheckLog events={log.events} live tail={7} empty={t(log.failed ? "checks.work.failed" : "checks.work.quiet")} /></div>
        </div>
      </div>
    </Panel>
  );
}

const RING: Record<Shown, string> = { done: "border-healthy-mark text-healthy-ink", partly: "border-degraded-mark text-degraded-ink", unchecked: "border-degraded-mark text-degraded-ink", running: "", waiting: "border-dashed border-line text-fg-3", off: "border-dashed border-line text-fg-3" };
function Steps({ c, log, onSee }: { c: SecurityCheckDto; log: CheckLogRead; onSee: () => void }) {
  const t = useT(), st = stepsOf(c), ms = useSince(c, log.events, nowOf(c));
  return (
    <ol aria-label={t("checks.flow.steps")} className="m-0 list-none divide-y divide-line p-0">
      {CHECK_STEPS.map((k, i) => {
        const s = st[k], prev = i ? st[CHECK_STEPS[i - 1]!] : null, next = CHECK_STEPS[i + 1] && st[CHECK_STEPS[i + 1]!], run = s === "running", idle = s === "waiting" || s === "off";
        const took = passed(s) && s !== "off" ? tookOf(c, log.events, c.startedAt, k) : null, icon = <Icon icon={CHECK_ICON[k]} size={18} strokeWidth={1.8} />;
        return (
          <li key={k} className={cn("relative grid h-14 grid-cols-[2.25rem_minmax(0,1fr)_13.75rem_1.75rem_4rem] items-center gap-4 px-3", run && "rounded-lg border-transparent bg-tray")}>
            {prev && <span aria-hidden="true" className={cn("absolute top-0 left-7.5 h-1/2 w-0.5 -translate-x-1/2", passed(prev) && s !== "waiting" ? "bg-healthy-mark" : "bg-line")} />}
            {next && <span aria-hidden="true" className={cn("absolute top-1/2 left-7.5 h-1/2 w-0.5 -translate-x-1/2", passed(s) && next !== "waiting" ? "bg-healthy-mark" : "bg-line")} />}
            {run ? <span className="relative z-10 grid size-9 place-items-center"><span aria-hidden="true" data-slot="flow-halo" className="absolute inset-0 rounded-full bg-progress-soft" /><span className="relative grid size-9 place-items-center rounded-full border-2 border-progress-mark bg-card text-progress-ink ring-4 ring-progress-soft">{icon}</span></span>
              : <span className={cn("relative z-10 grid size-9 place-items-center rounded-full border-2 bg-card", RING[s])}>{icon}</span>}
            <span className="grid min-w-0 gap-0.5"><span className={cn("text-body-sm", idle ? "font-medium text-fg-3" : "font-semibold text-fg")}>{t(`checks.step.${k}`)}</span>{run && <span className="text-caption text-fg-2">{whoOf(t, k)}</span>}</span>
            <span className="flex justify-end">{run
              ? <button type="button" onClick={onSee} className="group/go inline-flex cursor-pointer items-center gap-1 rounded-xs text-body-sm font-semibold text-primary outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary">{t("checks.seeWork")}<Icon icon={ArrowRightIcon} size={16} className="transition-transform duration-(--dur-fast) group-hover/go:translate-x-0.5" /></button>
              : <span className={cn("text-body-sm", s === "unchecked" ? "text-degraded-ink" : idle ? "text-fg-3" : "text-fg-2")}>{resultOf(t, c, log.events, k, s)}</span>}</span>
            <span className="flex justify-center">{!idle && <span className="scale-[.875]"><CheckFace step={k} size={32} /></span>}</span>
            <span className={cn("text-right tabular", run ? "text-body-sm font-semibold text-fg" : "text-caption text-fg-3")}>{run ? ms !== null && clock(ms) : took !== null && clock(took)}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** A check's flow (PRD 19.9), as a request's: what happens now, the steps or the network, and the 3D office. */
export function CheckFlow({ check: c, log }: { check: SecurityCheckDto; log: CheckLogRead }) {
  const t = useT(), [view, setView] = useState<"stepper" | "network">("stepper"), [see, setSee] = useState<{ step: CheckStep | null } | null>(null);
  const button = useRef<HTMLButtonElement>(null), screen = useOfficeScreen(button);
  return (
    <>
      <NowPanel c={c} log={log} onSee={() => setSee({ step: null })} />
      <Panel title={t("checks.tab.flow")} size="roomy" actions={<div className="flex items-center gap-2">
        <Segmented label={t("net.view.label")} value={view} onChange={setView} options={[{ value: "stepper", label: t("net.view.stepper") }, { value: "network", label: t("net.view.network") }]} />
        <Button ref={button} variant="secondary" onClick={screen.open}>{t("office.open")}</Button>
        {!nowOf(c) && log.events.length > 0 && <Button variant="secondary" onClick={() => setSee({ step: null })}>{t("checks.seeWork")}</Button>}
      </div>}>
        {view === "stepper" ? <Steps c={c} log={log} onSee={() => setSee({ step: null })} /> : <ChunkBoundary><CheckNet check={c} events={log.events} onSee={(step) => setSee({ step })} /></ChunkBoundary>}
      </Panel>
      {see && <ChunkBoundary><CheckWork check={c} events={log.events} read={log.read} failed={log.failed} onRetry={log.retry} step={see.step} onStep={(step) => setSee({ step })} onClose={() => setSee(null)} /></ChunkBoundary>}
      {screen.host && <ChunkBoundary><CheckOffice check={c} events={log.events} screen={screen} /></ChunkBoundary>}
    </>
  );
}
