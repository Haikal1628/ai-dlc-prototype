"use client";

import { useEffect, useRef, useState } from "react";
import type { Agent } from "@starterkit/shared/aidlc/run";
import { AvatarStack } from "@starterkit/ui/ds";
import { useT } from "../i18n/lang";
import type { Handoff } from "../working-now";
import { RoleAvatar } from "./role-avatar";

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
