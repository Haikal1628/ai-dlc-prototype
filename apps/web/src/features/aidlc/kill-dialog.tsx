"use client";

import { createContext, useContext, useEffect, useId, useRef, useState } from "react";
import { cn } from "@starterkit/ui/lib/cn";
import { Field } from "@starterkit/ui/ds";
import { Checkbox } from "@starterkit/ui/ds/checkbox";
import { ConfirmActionDialog } from "@starterkit/ui/ds/confirm-action-dialog";
import { SlideToConfirm } from "@starterkit/ui/ds/slide-to-confirm";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { SpinnerIcon, StopAiIcon } from "@starterkit/ui/ui/icons";
import { Input } from "@starterkit/ui/ui/input";
import { toast } from "@starterkit/ui/ui/toast";
import { dialogWords } from "./dialog-words";
import { useT } from "./i18n/lang";
import { KILL_SEARCH_OVER, allState, chosenOf, firstChoice, killWords, onFailure, stopAllFailure, stopFailure, toggleAll, toggleOne, type KillChoice, type KillTarget } from "./kill-model";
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
 * dialog stays open, says which projects stopped, which did not and why, and keeps those ticked for another try. A project
 * already stopped turns back on from its own row; not while the organisation's switch is what stops them (`orgOn`).
 */
export function KillDialog({ targets: live, org, orgOn, selected, all: startAll = false, onClose }: {
  targets: readonly KillTarget[]; org: boolean; orgOn: boolean; selected: string | null;
  /** Opens with every project ticked (an app Admin's "Stop all AI work" in Settings, `org`). */
  all?: boolean;
  onClose: () => void;
}) {
  const t = useT();
  const id = useId();
  const kill = useAidlcKill();
  const [choice, setChoice] = useState<KillChoice>(() => (startAll && org ? { ids: [], all: true } : firstChoice(live, selected)));
  const [reason, setReason] = useState("");
  const [find, setFind] = useState("");
  // The list as it was when the slide ended: the fresh list arrives before the dialog closes and would empty its title.
  const [sending, setSending] = useState<readonly KillTarget[] | null>(null);
  /** The projects being turned back on, each on its own, and why one was not (by project id). */
  const [lifting, setLifting] = useState<ReadonlySet<string>>(new Set());
  const [liftErrors, setLiftErrors] = useState<ReadonlyMap<string, string>>(new Map());
  /** Whether this dialog can still say a failure: not once it closed, nor while a stop that closes it runs. */
  const here = useRef(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { here.current = !sending; return () => { here.current = false; }; }, [sending]);
  const targets = sending ?? live;
  const chosen = chosenOf(targets, choice);
  const w = killWords(t, targets, choice, org);
  const all = allState(targets, choice, org);
  const running = targets.reduce((n, p) => n + (p.stopped ? 0 : p.running), 0);
  const needle = find.trim().toLowerCase();
  const shown = needle ? targets.filter((p) => p.name.toLowerCase().includes(needle)) : targets;
  const pick = (c: KillChoice) => { if (!sending) setChoice(c); };

  async function stop() {
    if (!w.any) throw new Error(t("side.kill.pickFirst"));
    if (!reason.trim()) { field.current?.focus(); throw new Error(t("side.kill.reasonNeeded")); }
    setSending(targets); setLiftErrors(new Map());
    try {
      const missed = await kill(choice.all ? null : chosen.map((p) => p.spaceId), { on: true, reason: reason.trim() });
      if (missed.length) {
        if (choice.all) throw new Error(stopAllFailure(t, missed));
        setChoice({ all: false, ids: chosen.filter((p) => missed.some((m) => m.space === p.spaceId)).map((p) => p.id) });
        throw new Error(stopFailure(t, chosen, missed));
      }
      toast.success(t("side.kill.done"));
    } catch (e) {
      setSending(null);
      throw e;
    }
  }

  async function turnOn(p: KillTarget, button: HTMLElement) {
    const without = (m: ReadonlyMap<string, string>) => new Map([...m].filter(([k]) => k !== p.id));
    setLifting((s) => new Set(s).add(p.id)); setLiftErrors(without);
    const missed = await kill([p.spaceId], { on: false, reason: t("side.kill.onReason") });
    setLifting((s) => new Set([...s].filter((x) => x !== p.id)));
    if (missed.length) {
      const why = onFailure(t, missed, { name: p.name });
      if (here.current) setLiftErrors((m) => without(m).set(p.id, why)); else toast.error(why);
      return;
    }
    toast.success(t("side.kill.onIn", { name: p.name }));
    // The button goes with the stop: the project's own box takes the focus it leaves (on the body, or on the dialog, where
    // Radix puts it). Someone who moved on keeps theirs.
    requestAnimationFrame(() => {
      const at = document.activeElement;
      if (!at || at === document.body || at === button || at.getAttribute("role") === "dialog") document.getElementById(`${id}-${p.id}`)?.focus();
    });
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
                <span className="shrink-0 text-caption font-normal text-fg-3 tabular-nums">{t("side.kill.nRunning", { n: running })}</span>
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
                      {p.stopped && !orgOn && (
                        <Button type="button" variant="link" size="sm" className="shrink-0" aria-label={t("side.kill.turnOnIn", { name: p.name })} pending={lifting.has(p.id)} onClick={(e) => void turnOn(p, e.currentTarget)}>
                          {lifting.has(p.id) && <Icon icon={SpinnerIcon} className="motion-safe:animate-spin" />}{t("side.kill.turnOnAi")}
                        </Button>
                      )}
                      <span className="flex shrink-0 items-center gap-1.5 text-caption text-fg-3 tabular-nums">
                        {!p.stopped && p.running > 0 && <span aria-hidden="true" className={cn("size-1.75 rounded-full", DOT_FILL.running)} />}{t("side.kill.nRunning", { n: p.stopped ? 0 : p.running })}
                      </span>
                    </li>
                  );
                })}
                {!shown.length && <li className={cn(ROW, "border-t border-line text-body-sm text-fg-3")}>{t("side.kill.findNone")}</li>}
              </ul>
            </div>
            {[...liftErrors].map(([k, why]) => <p key={k} role="alert" className="m-0 rounded-md bg-down-soft px-3 py-2 text-body-sm text-down-ink">{why}</p>)}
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
