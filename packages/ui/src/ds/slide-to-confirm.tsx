"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { cn } from "../lib/cn";
import { Icon } from "../ui/icon";
import { ArrowRightIcon, CheckIcon, StopAiIcon } from "../ui/icons";
import { SLIDE_START, slide, type SlideAction } from "./slide-to-confirm-model";

/** The knob's box plus the track's padding on both sides, in px: the distance the knob cannot travel. */
const SPAN = 60;

/**
 * Press and slide to the end to confirm (design-system §5.20; PRD 0.91, the kill switch): for an action that should take
 * a deliberate gesture, not one press. A sunken track and a raised knob, depth from shadow tokens only, flat colours.
 * Locked (`locked`) until the caller's condition holds (a reason written); a click alone does nothing; let go before
 * the end and the knob springs back; at the end it fires once and shows `pendingText` while `onConfirm` runs. If
 * `onConfirm` rejects or the caller stays open, the knob goes back to the start. A slider (0 to 100) to assistive tech:
 * → held moves it, End completes, Home resets (WCAG 2.5.7, a way without dragging). Pointer capture keeps a drag that
 * leaves the track; touch works the same. Reduced motion: no spring, the knob jumps back.
 */
export function SlideToConfirm({ label, ready, sliding, locked, lockedText, pendingText, onConfirm, icon, describedBy, className }: {
  /** The slider's accessible name ("Slide to stop AI in Toko Online"). */
  label: string;
  /** The words in the track at rest ("Slide to stop AI"), while sliding ("Keep sliding") and while locked (why). */
  ready: string; sliding: string; locked: boolean; lockedText: string;
  /** While `onConfirm` runs ("Stopping AI…"). */
  pendingText: string;
  onConfirm: () => Promise<unknown> | void;
  /** The knob's icon; power by default. */
  icon?: ReactNode;
  describedBy?: string;
  className?: string;
}) {
  const [s, setS] = useState(SLIDE_START);
  const [pending, setPending] = useState(false);
  const now = useRef(SLIDE_START);
  const grab = useRef<{ x: number; v: number } | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);

  const act = (a: SlideAction) => {
    const r = slide(now.current, a, locked || pending);
    now.current = r.s;
    setS(r.s);
    if (r.fire) void fire();
  };
  async function fire() {
    setPending(true);
    try { await onConfirm(); } catch { /* the caller shows its failure; the knob goes back below */ }
    if (!live.current) return;
    setPending(false);
    now.current = SLIDE_START;
    setS(SLIDE_START);
  }

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (locked || pending || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    grab.current = { x: e.clientX, v: now.current.value };
    act({ type: "press" });
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const g = grab.current, w = track.current?.clientWidth ?? 0;
    if (!g || w <= SPAN) return;
    act({ type: "move", value: g.v + ((e.clientX - g.x) / (w - SPAN)) * 100 });
  };
  const up = () => { if (!grab.current) return; grab.current = null; act({ type: "release" }); };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowRight", "ArrowUp", "ArrowLeft", "ArrowDown", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    act({ type: "key", key: e.key });
  };

  const done = s.fired || pending;
  const moving = !done && (s.held || s.value > 0);
  const state = locked ? "locked" : done ? "done" : moving ? "sliding" : "ready";
  const words = locked ? lockedText : done ? pendingText : moving ? sliding : ready;
  const p = s.value / 100;
  // The knob and the fill follow the pointer at once; let go, they spring back (an eased transform, never layout).
  const ease = s.held ? "" : "transition-transform duration-(--dur-enter) ease-(--ease-spring) motion-reduce:transition-none";
  return (
    <div ref={track} data-slot="slide-to-confirm" data-state={state}
      className={cn("@container relative h-15 touch-none overflow-hidden rounded-full bg-tray shadow-slide-track select-none", className)}>
      <div aria-hidden="true" className={cn("absolute inset-0 rounded-full bg-down-mark shadow-slide-fill", ease, state === "ready" || state === "locked" ? "opacity-0" : "opacity-100")}
        style={{ transform: `translateX(calc((100cqw - ${SPAN}px) * ${p - 1}))` }} />
      {/* While sliding the words ride just right of the knob, over the empty part of the track (the mockup's state 3). */}
      <span aria-hidden="true" className={cn("absolute inset-0 flex items-center gap-2 text-body font-semibold whitespace-nowrap",
        moving ? cn("justify-start pl-3 text-fg-2", ease) : "justify-center", done ? "text-on-crit" : locked ? "pl-10 text-fg-3" : !moving && "pl-10 text-fg-2")}
        style={moving ? { transform: `translateX(calc(${SPAN}px + (100cqw - ${SPAN}px) * ${p}))` } : undefined}>
        {words}
        {(state === "ready" || state === "sliding") && <Icon icon={ArrowRightIcon} className="size-4 opacity-60" />}
      </span>
      <div role="slider" tabIndex={locked ? -1 : 0} aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(s.value)}
        aria-valuetext={words} aria-disabled={locked || pending || undefined} aria-describedby={describedBy}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}
        onKeyDown={key} onKeyUp={(e) => act({ type: "keyup", key: e.key })}
        className={cn("absolute top-1.25 left-1.25 grid size-12.5 place-items-center rounded-full outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-primary",
          ease,
          locked ? "cursor-not-allowed bg-line text-fg-3 shadow-slide-knob-off"
            : done ? "bg-on-crit text-down-mark shadow-slide-knob-done"
            : s.held ? "cursor-grabbing bg-down-mark text-on-crit shadow-slide-knob-held"
            : "cursor-grab bg-down-mark text-on-crit shadow-slide-knob")}
        style={{ transform: `translateX(calc((100cqw - ${SPAN}px) * ${p}))${s.held ? " scale(0.96)" : ""}` }}>
        <span className="drop-shadow-slide-icon">{done ? <Icon icon={CheckIcon} className="size-5" /> : icon ?? <Icon icon={StopAiIcon} className="size-5" />}</span>
      </div>
    </div>
  );
}
