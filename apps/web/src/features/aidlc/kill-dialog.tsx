"use client";

import { createContext, useContext, useId, useRef, useState } from "react";
import { cn } from "@starterkit/ui/lib/cn";
import { Field } from "@starterkit/ui/ds";
import { Checkbox } from "@starterkit/ui/ds/checkbox";
import { ConfirmActionDialog } from "@starterkit/ui/ds/confirm-action-dialog";
import { SlideToConfirm } from "@starterkit/ui/ds/slide-to-confirm";
import { Icon } from "@starterkit/ui/ui/icon";
import { StopAiIcon } from "@starterkit/ui/ui/icons";
import { Input } from "@starterkit/ui/ui/input";
import { toast } from "@starterkit/ui/ui/toast";
import { dialogWords } from "./dialog-words";
import { useT } from "./i18n/lang";
import { KILL_SEARCH_OVER, allState, chosenOf, firstChoice, killFailure, killWords, toggleAll, toggleOne, type KillChoice, type KillTarget } from "./kill-model";
import { DOT_FILL } from "./dot-tone";
import { useAidlcKill } from "./use-aidlc-kill";

type SlideWords = { label: string; locked: boolean; ready: string; sliding: string; lockedText: string; pendingText: string };
const SlideWordsContext = createContext<SlideWords | null>(null);
/**
 * The dialog's only way to stop (PRD 0.91): press the knob and slide it to the end. A component at module level, so the
 * dialog keeps one slider across renders; its words and lock come from the dialog through context.
 */
function KillSlide({ confirm }: { confirm: () => Promise<void>; busy: boolean }) {
  return <SlideToConfirm {...useContext(SlideWordsContext)!} onConfirm={confirm} />;
}

const ROW = "flex min-h-11 items-center gap-2 px-3";
/** The boxes are red here, as the slider is (mockup stop-pilih). */
const RED = "[&_[data-slot=checkbox-mark]]:border-down-mark [&_[data-slot=checkbox-mark]]:bg-down-mark [&_[data-slot=checkbox-mark]]:text-on-crit";

/**
 * Stop AI (Q61, PRD 0.84 and 0.91): what to stop, the impact, the reason everyone sees and the slider. One call per
 * ticked project, or the organisation's switch for an app Admin's "All projects" (`org`). When some calls fail the
 * dialog stays open, says which projects stopped and which did not, and keeps those ticked for another try.
 */
export function KillDialog({ targets: live, org, selected, onClose }: { targets: readonly KillTarget[]; org: boolean; selected: string | null; onClose: () => void }) {
  const t = useT();
  const id = useId();
  const kill = useAidlcKill();
  const [choice, setChoice] = useState<KillChoice>(() => firstChoice(live, selected));
  const [reason, setReason] = useState("");
  const [find, setFind] = useState("");
  // The list as it was when the slide ended: the fresh list arrives before the dialog closes and would empty its title.
  const [sending, setSending] = useState<readonly KillTarget[] | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const targets = sending ?? live;
  const chosen = chosenOf(targets, choice);
  const w = killWords(t, targets, choice, org);
  const all = allState(targets, choice, org);
  const running = targets.reduce((n, p) => n + (p.stopped ? 0 : p.running), 0);
  const count = (p: KillTarget) => (p.stopped && p.running ? t("side.kill.nHeld", { n: p.running }) : p.running ? t("side.kill.nRunning", { n: p.running }) : t("side.kill.noneRunning"));
  const needle = find.trim().toLowerCase();
  const shown = needle ? targets.filter((p) => p.name.toLowerCase().includes(needle)) : targets;
  const pick = (c: KillChoice) => { if (!sending) setChoice(c); };

  async function stop() {
    if (!w.any) throw new Error(t("side.kill.pickFirst"));
    if (!reason.trim()) { field.current?.focus(); throw new Error(t("side.kill.reasonNeeded")); }
    setSending(targets);
    try {
      const { failed } = await kill(choice.all ? null : chosen.map((p) => p.spaceId), { on: true, reason: reason.trim() });
      if (failed.length) {
        if (choice.all) throw new Error(t("side.kill.failedAll"));
        const not = chosen.filter((p) => failed.includes(p.spaceId));
        setChoice({ all: false, ids: not.map((p) => p.id) });
        throw new Error(killFailure(t, chosen.filter((p) => !not.includes(p)).map((p) => p.name), not.map((p) => p.name)));
      }
      toast.success(t("side.kill.done"));
    } catch (e) {
      setSending(null);
      throw e;
    }
  }

  return (
    <SlideWordsContext.Provider value={{
      label: w.label, locked: !w.any || !reason.trim(), ready: w.ready, sliding: t("side.kill.sliding"),
      lockedText: t(w.any ? "side.kill.reasonFirst" : "side.kill.pickFirst"), pendingText: t("side.kill.stopping"),
    }}>
      <ConfirmActionDialog {...dialogWords(t)} open onOpenChange={(o) => { if (!o) onClose(); }} auditFields={false} reasons={[]} destructive
        title={w.title} description={t("side.kill.desc")} impact={[w.impact]} actionLabel={t("side.kill.stop")} slide={KillSlide} slideNote={t("side.kill.keys")}
        impactTone="down" cancelPill titleIcon={<Icon icon={StopAiIcon} className="size-5 shrink-0 text-down-mark" />}
        lead={(
          <div role="group" aria-labelledby={`${id}-what`} className="grid gap-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <span id={`${id}-what`} className="text-label text-fg">{t("side.kill.what")}</span>
              <span className="text-caption text-fg-3 tabular-nums">{t("side.kill.chosen", { n: chosen.length, total: targets.length })}</span>
            </div>
            {targets.length > KILL_SEARCH_OVER && (
              <Input type="search" aria-label={t("side.kill.find")} placeholder={t("side.kill.find")} value={find} autoComplete="off" onChange={(e) => setFind(e.target.value)} />
            )}
            <div className="overflow-hidden rounded-md border border-line">
              <div data-slot="kill-all" className={cn(ROW, "bg-tray font-semibold")}>
                <Checkbox id={`${id}-all`} checked={all} label={t(org ? "side.kill.allProjects" : "side.kill.allMine")} onToggle={() => pick(toggleAll(targets, choice, org))} className={all ? RED : undefined} />
                <label htmlFor={`${id}-all`} className="min-w-0 flex-1 cursor-pointer truncate py-2 text-body-sm text-fg">{t(org ? "side.kill.allProjects" : "side.kill.allMine")}</label>
                <span className="shrink-0 text-caption font-normal text-fg-3 tabular-nums">{running ? t("side.kill.nRunning", { n: running }) : t("side.kill.noneRunning")}</span>
              </div>
              <ul className={cn("m-0 list-none p-0", targets.length > KILL_SEARCH_OVER && "scroll-quiet max-h-66 overflow-y-auto")}>
                {shown.map((p) => {
                  const on = chosen.includes(p);
                  return (
                    <li key={p.id} data-slot="kill-project" className={cn(ROW, "border-t border-line", on && "bg-down-soft")}>
                      <Checkbox id={`${id}-${p.id}`} checked={on} label={p.name} reason={p.stopped ? t("side.kill.already") : undefined}
                        onToggle={() => pick(toggleOne(targets, choice, p.id))} className={on ? RED : undefined} />
                      <label htmlFor={`${id}-${p.id}`} className={cn("grid min-w-0 flex-1 py-1.5 leading-tight", p.stopped ? "text-fg-3" : "cursor-pointer text-fg")}>
                        <span className="truncate text-body-sm">{p.name}</span>
                        <span className="truncate text-caption text-fg-3">{p.stopped ? t("side.kill.already") : p.parts.length ? p.parts.join(", ") : t("home4.wholeApp")}</span>
                      </label>
                      <span className="flex shrink-0 items-center gap-1.5 text-caption text-fg-3 tabular-nums">
                        {!p.stopped && p.running > 0 && <span aria-hidden="true" className={cn("size-1.75 rounded-full", DOT_FILL.running)} />}{count(p)}
                      </span>
                    </li>
                  );
                })}
                {!shown.length && <li className={cn(ROW, "border-t border-line text-body-sm text-fg-3")}>{t("side.kill.findNone")}</li>}
              </ul>
            </div>
          </div>
        )}
        extra={(
          <Field id={`${id}-reason`} label={t("side.kill.reason")} required>
            <Input ref={field} id={`${id}-reason`} value={reason} maxLength={500} autoComplete="off" placeholder={t("side.kill.reasonHint")} onChange={(e) => setReason(e.target.value)} />
          </Field>
        )}
        onConfirm={stop} />
    </SlideWordsContext.Provider>
  );
}
