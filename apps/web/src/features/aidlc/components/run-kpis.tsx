"use client";
import type { ReactNode } from "react";
import { NumberTween } from "@starterkit/ui/motion";
import { Icon } from "@starterkit/ui/ui/icon";
import { SecureIcon, TimeIcon, TokensIcon } from "@starterkit/ui/ui/icons";
import type { Kpis } from "../detail-model";
import type { T } from "../i18n";
import { useT } from "../i18n/lang";
import { usdText } from "../run-page";
import { ageWords } from "./dur-text";

/** Time in words for a step or a run: seconds under a minute ("2 s"), then the age words ("4 min", "33 h"). */
export function stepTime(t: T, ms: number): string {
  return ms < 60_000 ? t("dur.sec", { n: Math.floor(ms / 1000) }) : ageWords(t, ms);
}
/** The KPI's time so far: hours and minutes once past an hour ("33 h 05 m"). */
export function hoursMinutes(t: T, ms: number): string {
  const m = Math.floor(ms / 60_000);
  return m < 60 ? stepTime(t, ms) : t("kpi.hm", { h: Math.floor(m / 60), m: String(m % 60).padStart(2, "0") });
}
const whole = (v: number) => String(Math.round(v));
export const KpiBox = ({ icon }: { icon: Parameters<typeof Icon>[0]["icon"] }) => <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-md bg-tray text-fg-2"><Icon icon={icon} size={20} /></span>;

/** One of four equal cards (run-rapi): a 36 px icon box (the ring for Steps done), a small label, the number at 20 px. */
export function Kpi({ label, lead, children }: { label: string; lead: ReactNode; children: ReactNode }) {
  return (
    <div data-slot="run-kpi" className="flex h-19 min-w-0 items-center gap-3.5 rounded-lg border border-line bg-card px-5 shadow-xs">
      {lead}
      <div className="grid min-w-0 gap-0.5">
        <span className="text-caption text-fg-3">{label}</span>
        <span className="text-stat-sm font-normal whitespace-nowrap text-fg tabular">{children}</span>
      </div>
    </div>
  );
}

/** Steps done as a ring that draws in once (role-arc, --dur-draw; none with reduced motion). */
export function Ring({ done, total }: { done: number; total: number }) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <svg aria-hidden="true" viewBox="0 0 36 36" className="size-9 shrink-0 -rotate-90">
      <circle cx="18" cy="18" r="15.9155" fill="none" strokeWidth="4" className="stroke-line" />
      {pct > 0 && <circle cx="18" cy="18" r="15.9155" fill="none" strokeWidth="4" strokeLinecap="round" pathLength={100}
        strokeDasharray={`${pct} 100`} className="role-arc stroke-primary" />}
    </svg>
  );
}

/**
 * Request detail v2's KPI strip (PRD 0.76): steps done, time so far, spent (no cap, PRD 1.27), checks. The tiles rise one after
 * the other on first data, the numbers count up once (NumberTween countUp: a refetch moves from the old value, never
 * replays the entry). Reduced motion: no rise, no count.
 */
export function RunKpis({ k }: { k: Kpis }) {
  const t = useT();
  return (
    <div data-slot="run-kpis" className="stagger-children grid grid-cols-4 gap-4">
      <Kpi label={t("kpi.steps")} lead={<Ring done={k.done ?? 0} total={k.done === null ? 0 : k.total} />}>
        {k.done === null ? t("files.none.ended") : <>
        <span className="sr-only">{t("kpi.stepsOf", { done: k.done, total: k.total })}</span>
        <span aria-hidden="true"><NumberTween value={k.done} format={whole} countUp /> <span className="text-body-sm text-fg-3">{t("kpi.of", { total: k.total })}</span></span>
        </>}
      </Kpi>
      <Kpi label={t(k.ended ? "kpi.took" : "kpi.time")} lead={<KpiBox icon={TimeIcon} />}>{hoursMinutes(t, k.ms)}</Kpi>
      <Kpi label={t("kpi.spent")} lead={<KpiBox icon={TokensIcon} />}>
        <NumberTween value={k.spent} format={usdText} countUp />
      </Kpi>
      <Kpi label={t("kpi.checks")} lead={<KpiBox icon={SecureIcon} />}>{t(k.ended && k.checks.code === "none" ? "kpi.checks.never" : `kpi.checks.${k.checks.code}`)}</Kpi>
    </div>
  );
}
