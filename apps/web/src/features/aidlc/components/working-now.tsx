"use client";

import { useEffect, useRef, useState } from "react";
import type { Agent } from "@starterkit/shared/aidlc/run";
import { AvatarStack } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { Icon } from "@starterkit/ui/ui/icon";
import { FolderIcon } from "@starterkit/ui/ui/icons";
import { useT } from "../i18n/lang";
import type { Handoff, WorkingItem } from "../working-now";
import { RoleAvatar } from "./role-avatar";

/**
 * Working now (PRD 12.11, curation block): every agent at work on a request the caller may see, one per request, like an
 * online list. The watched one is framed; a click switches the sheet to it, which never touches the agent. No filter:
 * the row scrolls sideways when long.
 */
export function WorkingNowStrip({ items, watched, onWatch }: { items: readonly WorkingItem[]; watched: string; onWatch: (item: WorkingItem) => void }) {
  const t = useT();
  return (
    // mr-10 keeps the sheet's close button (top right) clear of the strip.
    <nav aria-label={t("work.now")} className="mr-10 flex min-w-0 items-center gap-3 rounded-lg bg-card py-2 pr-2 pl-4 shadow-xs">
      <h2 className="flex shrink-0 items-baseline gap-1.5 text-label text-fg">{t("work.now")}<span className="text-caption text-fg-3 tabular">{items.length}</span></h2>
      <span aria-hidden="true" className="h-7 w-px shrink-0 bg-line" />
      <ul className="scroll-quiet flex min-w-0 flex-1 gap-1.5 overflow-x-auto">
        {items.map((x) => {
          const role = t.actor(x.actor), on = x.runId === watched;
          return (
            <li key={x.runId} className="shrink-0">
              <button type="button" data-slot="working-item" aria-current={on ? "true" : undefined} onClick={() => onWatch(x)}
                className={cn("flex items-center gap-2.5 rounded-md py-1.5 pr-3 pl-1.5 text-left hover:bg-tray focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary", on && "bg-tray inset-ring-1 inset-ring-primary")}>
                <RoleAvatar actor={x.actor} name={role} size={32} live />
                <span className="grid">
                  <span className="text-body-sm font-medium whitespace-nowrap text-fg">{x.title}</span>
                  <span className="flex items-center gap-1.5 text-caption whitespace-nowrap text-fg-3">
                    {role}<Icon icon={FolderIcon} size={14} className="ml-1 size-3.5" />{x.projectName}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Seconds before the sheet follows the request to the next agent (PRD 12.11: a 3-second countdown). */
const FOLLOW_SECONDS = 3;

/**
 * The handoff card (PRD 12.11): the watched agent finished. To an agent with a view: "Planner → Builder", the sentence,
 * a 3-second countdown, then the sheet follows; "Stay on Planner" keeps it. To an agent without a view yet: the sentence
 * and Stay. To a person: who decides, and the sheet stays. The sentence is announced once (polite); the ticking number is
 * not. The bar steps once a second (transform, token duration); under reduced motion it does not move, the words count.
 */
export function HandoffCard({ h, waitingFor, onStay, onFollow }: { h: Handoff; waitingFor: readonly string[]; onStay: () => void; onFollow: (to: Agent) => void }) {
  const t = useT();
  const counting = h.kind === "next" && h.follow;
  const [left, setLeft] = useState(FOLLOW_SECONDS);
  const follow = useRef(onFollow);
  useEffect(() => { follow.current = onFollow; });
  useEffect(() => {
    if (!counting) return;
    const timer = setInterval(() => setLeft((n) => n - 1), 1000);
    return () => clearInterval(timer);
  }, [counting]);
  useEffect(() => { if (counting && left <= 0 && h.kind === "next") follow.current(h.to); }, [counting, left, h]);
  const from = t.actor(h.from);
  const said = h.kind === "next"
    ? `${t(`work.handoff.done.${h.from}` as "work.handoff.done.Planner", { role: from })} ${t("work.handoff.starts", { role: t.actor(h.to) })}`
    : t(`work.handoff.wait.${h.gate}` as "work.handoff.wait.g1", { name: waitingFor.slice(0, 2).join(t("work.handoff.or")) || t("work.handoff.someone") });
  return (
    <div role="dialog" aria-modal="false" aria-label={t("work.handoff")} data-slot="handoff"
      className="relative flex items-center gap-3.5 rounded-lg bg-card px-5 pt-4 pb-6 shadow-overlay animate-pop">
      <RoleAvatar actor={h.from} name={from} />
      {h.kind === "next"
        ? <><span aria-hidden="true" className="text-body text-fg-3">→</span><RoleAvatar actor={h.to} name={t.actor(h.to)} /></>
        : waitingFor.length > 0 && <><span aria-hidden="true" className="text-body text-fg-3">→</span><AvatarStack names={[...waitingFor]} seeds={[...waitingFor]} size={32} max={2} /></>}
      <div className="grid min-w-0 flex-1 gap-0.5">
        <p aria-live="polite" className="text-body font-medium text-fg">{said}</p>
        {counting && <p className="text-caption text-fg-3">{t("work.handoff.following")} <span aria-hidden="true" key={left} className="inline-block tabular animate-swap">{Math.max(left, 0)}</span> {t("work.handoff.seconds")}</p>}
      </div>
      <button type="button" onClick={onStay}
        className="shrink-0 rounded-md bg-tray px-3 py-1.5 text-body-sm font-medium text-fg-2 hover:text-fg focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary">
        {t("work.handoff.stay", { role: from })}
      </button>
      {counting && (
        <span aria-hidden="true" className="absolute inset-x-5 bottom-2.5 h-0.5 overflow-hidden rounded-full bg-tray">
          <span className="block h-full origin-left rounded-full bg-primary transition-transform duration-(--dur-slow) ease-(--ease-out) motion-reduce:transition-none"
            style={{ transform: `scaleX(${(FOLLOW_SECONDS - Math.max(left, 0)) / FOLLOW_SECONDS})` }} />
        </span>
      )}
    </div>
  );
}
