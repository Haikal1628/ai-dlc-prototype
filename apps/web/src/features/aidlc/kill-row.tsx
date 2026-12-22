"use client";

import { createContext, useContext, useId, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { dialogWords } from "./dialog-words";
import { cn } from "@starterkit/ui/lib/cn";
import { Field } from "@starterkit/ui/ds";
import { Icon } from "@starterkit/ui/ui/icon";
import { StopAiIcon } from "@starterkit/ui/ui/icons";
import { Input } from "@starterkit/ui/ui/input";
import { toast } from "@starterkit/ui/ui/toast";
import { formatTime } from "@starterkit/ui/lib/format";
import { LazyConfirmActionDialog } from "@/components/lazy-confirm";
import { useT } from "./i18n/lang";
import { killRow, stopLines } from "./top-bar-model";
import { useBar } from "./top-bar";
import { useAidlcKill } from "./use-aidlc-kill";

/** The slider loads with the dialog, never with the shell (bundle budget, DEC-067). */
const LazySlide = dynamic(() => import("@starterkit/ui/ds/slide-to-confirm").then((m) => m.SlideToConfirm), { ssr: false });
type SlideWords = { label: string; locked: boolean; ready: string; sliding: string; lockedText: string; pendingText: string };
const SlideWordsContext = createContext<SlideWords | null>(null);
/**
 * The kill dialog's only way to stop (PRD 0.91): press the knob and slide it to the end. A component at module level, so
 * the dialog keeps one slider across renders; its words and lock come from the row through context.
 */
function KillSlide({ confirm }: { confirm: () => Promise<void>; busy: boolean }) {
  const w = useContext(SlideWordsContext)!;
  return <LazySlide {...w} onConfirm={confirm} />;
}

const ROW = "flex h-9 items-center justify-center gap-3 rounded-lg px-2.5 text-body transition-colors duration-(--dur-fast) xl:justify-start xl:px-3.5";

/**
 * The kill switch row under NOW (PRD 0.84): "Stop AI" in --down-ink, a --down-soft wash on hover; it opens a short
 * confirmation with the impact and a one-line reason everyone sees. While every target is stopped the row reads
 * "AI stopped" with Turn on, which runs at once (turning AI back on is not destructive, AGENTS §7). Members see nothing.
 */
export function KillRow() {
  const t = useT();
  const { q, projects, selected } = useBar();
  const kill = useAidlcKill();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const row = killRow(projects, selected, q.data?.orgKill);
  if (!row) return null;
  const spaces = (ids: readonly string[]) => ids.map((x) => projects.find((p) => p.id === x)!.spaceId);
  const name = row.name ?? "";

  async function run(ids: readonly string[], on: boolean, why: string) {
    // An app Admin's row turns the organisation's switch, one call (Q4); otherwise one call per project.
    const r = await kill(row!.org ? null : spaces(ids), { on, reason: why });
    // The organisation's one call failing means no project changed.
    if (r.failed) throw new Error(t("side.kill.failed", { n: row!.org ? ids.length : r.failed, total: ids.length }));
    toast.success(t(on ? "side.kill.done" : "side.kill.on"));
  }

  if (row.held) {
    return (
      <div data-slot="kill-row" className={cn(ROW, "text-down-ink")}>
        <Icon icon={StopAiIcon} className="size-4 shrink-0" />
        <span className="hidden min-w-0 flex-1 truncate xl:inline">{t("side.kill.stopped")}</span>
        {/* While the organisation's switch is on, only an app Admin can turn AI on (Q4): no Turn on for anyone else. */}
        {row.canTurnOn && <button type="button" aria-busy={busy || undefined} disabled={busy}
          className="hidden rounded-sm px-1 text-body-sm font-medium text-fg underline-offset-2 outline-none hover:underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary disabled:opacity-40 xl:inline"
          onClick={async () => {
            setBusy(true);
            try { await run(row.stopped, false, t("side.kill.onReason")); }
            catch (e) { toast.error(e instanceof Error ? e.message : t("side.kill.failed", { n: row.stopped.length, total: row.stopped.length })); }
            finally { setBusy(false); }
          }}>
          {t("side.kill.turnOn")}
        </button>}
      </div>
    );
  }

  const label = row.scope === "all" ? t("side.kill.stop") : t("side.kill.stopIn", { name });
  const live = row.targets.filter((x) => !row.stopped.includes(x));
  return (
    <>
      <button type="button" data-slot="kill-row" aria-label={label} title={label} onClick={() => setOpen(true)}
        className={cn(ROW, "w-full text-down-ink outline-none hover:bg-down-soft focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary")}>
        <Icon icon={StopAiIcon} className="size-4 shrink-0" />
        <span className="hidden min-w-0 flex-1 truncate text-left xl:inline">{label}</span>
      </button>
      {open && (
        <StopAiDialog onClose={() => setOpen(false)} running={row.running} onStop={(why) => run(live, true, why)}
          slideLabel={row.scope === "all" ? t(row.every ? "side.kill.slideAll" : "side.kill.slideMine") : t("side.kill.slideOne", { name })}
          title={row.scope === "all" ? t(row.every ? "side.kill.titleAll" : "side.kill.titleMine") : t("side.kill.titleOne", { name })}
          description={t(row.scope === "all" ? "side.kill.descAll" : "side.kill.desc")} />
      )}
    </>
  );
}

/**
 * The kill switch's confirmation (PRD 0.84, 0.91): the impact, a one-line reason everyone sees, and the slider as the only
 * way to stop. The sidebar's row and the Settings kill switch card (Q12) open the same one.
 */
export function StopAiDialog({ title, description, slideLabel, running, onStop, onClose }: {
  title: string; description: string; slideLabel: string; running: number; onStop: (reason: string) => Promise<void>; onClose: () => void;
}) {
  const t = useT();
  const id = useId();
  const [reason, setReason] = useState("");
  const field = useRef<HTMLInputElement>(null);
  return (
    <SlideWordsContext.Provider value={{
      label: slideLabel, locked: !reason.trim(), ready: t("side.kill.slide"), sliding: t("side.kill.sliding"), lockedText: t("side.kill.reasonFirst"), pendingText: t("side.kill.stopping"),
    }}>
      <LazyConfirmActionDialog {...dialogWords(t)} open onOpenChange={(o) => { if (!o) onClose(); }} auditFields={false} reasons={[]} destructive
        title={title} description={description}
        impact={[running === 0 ? t("side.kill.impactNone") : running === 1 ? t("side.kill.impactOne") : t("side.kill.impact", { n: running })]}
        actionLabel={t("side.kill.stop")} slide={KillSlide} slideNote={t("side.kill.keys")}
        impactTone="down" cancelPill titleIcon={<Icon icon={StopAiIcon} className="size-5 shrink-0 text-down-mark" />}
        extra={(
          <Field id={`${id}-reason`} label={t("side.kill.reason")} required>
            <Input ref={field} id={`${id}-reason`} value={reason} maxLength={500} autoComplete="off" onChange={(e) => setReason(e.target.value)} />
          </Field>
        )}
        onConfirm={async () => {
          if (!reason.trim()) { field.current?.focus(); throw new Error(t("side.kill.reasonNeeded")); }
          await onStop(reason.trim());
          setReason("");
        }} />
    </SlideWordsContext.Provider>
  );
}

/**
 * The thin line on top of every page while AI is stopped (PRD 0.84), for everyone, replacing the kill banners: who,
 * when and why, then "Nothing is lost." One line per stop in the picker's scope.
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
