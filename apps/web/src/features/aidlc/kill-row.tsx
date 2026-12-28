"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { cn } from "@starterkit/ui/lib/cn";
import { Icon } from "@starterkit/ui/ui/icon";
import { NavStopIcon, StopAiIcon } from "@starterkit/ui/ui/icons";
import { toast } from "@starterkit/ui/ui/toast";
import { formatTime } from "@starterkit/ui/lib/format";
import { useT } from "./i18n/lang";
import { onFailure } from "./kill-failure";
import { killRow, stopLines } from "./top-bar-model";
import { useBar } from "./top-bar";
import { useAidlcKill } from "./use-aidlc-kill";

/** The dialog, its project list and the slider load on the first press, never with the shell (bundle budget, DEC-067). */
const KillDialog = dynamic(() => import("./kill-dialog").then((m) => m.KillDialog), { ssr: false });
/** The line that says the worker is off, beside the stop line below; loaded after the page, which almost never needs it. */
export const WorkerLine = dynamic(() => import("./components/worker-line"), { ssr: false });

const ROW = "flex h-9 items-center justify-center gap-3 rounded-lg px-2.5 text-body transition-colors duration-(--dur-fast) xl:justify-start xl:px-3.5";

/**
 * The kill switch row under NOW (PRD 0.84, Q61): "Stop AI" in --down-ink, a --down-soft wash on hover; it opens the
 * dialog that chooses what to stop, whatever the picker shows. While the organisation's switch is on (an app Admin), or
 * everything the viewer may stop is stopped (others), the row reads "AI stopped" with Turn on, which runs at once
 * (turning AI back on is not destructive, AGENTS §7). Members see nothing. The dialog sits outside both forms of the row, so one that failed for some projects stays open to say so.
 */
export function KillRow() {
  const t = useT();
  const { q, projects, selected } = useBar();
  const kill = useAidlcKill();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const row = killRow(projects, q.data?.orgKill);
  if (!row) return null;

  const { org, targets } = row;
  async function turnOn() {
    setBusy(true);
    try {
      const missed = await kill(org ? null : targets.map((p) => p.spaceId), { on: false, reason: t("side.kill.onReason") });
      if (missed.length) toast.error(onFailure(t, missed, org ? { org } : targets.length === 1 ? { name: targets[0]!.name } : { total: targets.length }));
      else toast.success(t("side.kill.on"));
    } finally { setBusy(false); }
  }

  return (
    <>
      {row.held ? (
        <div data-slot="kill-row" className={cn(ROW, "text-down-ink")}>
          <Icon icon={NavStopIcon} strokeWidth={1.6} className="nav-glyph size-5 shrink-0" />
          <span className="hidden min-w-0 flex-1 truncate xl:inline">{t("side.kill.stopped")}</span>
          {/* While the organisation's switch is on, only an app Admin can turn AI on (Q4): no Turn on for anyone else. */}
          {row.canTurnOn && <button type="button" aria-busy={busy || undefined} disabled={busy}
            className="hidden rounded-sm px-1 text-body-sm font-medium text-fg underline-offset-2 outline-none hover:underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary disabled:opacity-40 xl:inline"
            onClick={() => void turnOn()}>
            {t("side.kill.turnOn")}
          </button>}
        </div>
      ) : (
        <button type="button" data-slot="kill-row" aria-label={t("side.kill.stop")} title={t("side.kill.stop")} onClick={() => setOpen(true)}
          className={cn(ROW, "w-full text-down-ink outline-none hover:bg-down-soft focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary")}>
          <Icon icon={NavStopIcon} strokeWidth={1.6} className="nav-glyph size-5 shrink-0" />
          <span className="hidden min-w-0 flex-1 truncate text-left xl:inline">{t("side.kill.stop")}</span>
        </button>
      )}
      {open && (
        <KillDialog org={org} orgOn={!!q.data?.orgKill.on} selected={selected} onClose={() => setOpen(false)}
          targets={targets.map((p) => ({ id: p.id, spaceId: p.spaceId, name: p.name, running: p.running, stopped: !!p.kill, parts: p.parts.map((x) => x.name) }))} />
      )}
    </>
  );
}

/**
 * The thin line on top of every page while AI is stopped (PRD 0.84), for everyone, replacing the kill banners: who,
 * when and why, then "Finished work is kept." One line per stop in the picker's scope.
 */
export function StopLine() {
  const t = useT();
  const { projects, selected } = useBar();
  const lines = stopLines(projects, selected);
  if (!lines.length) return null;
  return (
    <div data-slot="stop-line" role="status" className="grid gap-0.5 rounded-t-xl border-b border-line bg-down-soft px-section py-1.5 text-body-sm text-down-ink">
      {lines.map((l) => (
        <p key={`${l.byName}-${l.at}-${l.reason}`} className="m-0 flex min-w-0 items-center gap-2">
          <Icon icon={StopAiIcon} className="size-3.5 shrink-0" />
          <span className="min-w-0 truncate" title={l.reason}>
            {t(l.byName ? "side.kill.line" : "side.kill.lineSystem", { name: l.byName ?? "", time: formatTime(Date.parse(l.at)), reason: l.reason })}
          </span>
        </p>
      ))}
    </div>
  );
}
