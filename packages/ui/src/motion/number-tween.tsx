"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "../lib/cn";
import { useMotionLayer } from "./layer";
import { usePrefersReducedMotion } from "./reduced-motion";
import { EASE, tweenDuration } from "./tokens";
import { bezier, runTween } from "./tween";

const easeOut = bezier(...EASE.out);

/**
 * KPI value tween (spec §7.4): on a value change, counts from the previous value over
 * min(0.6, 0.3 + |Δ|/total · 0.3) s with ease-out; reduced motion swaps instantly. The first render shows `value`
 * (identical server and client HTML) unless `from` is given (e.g. 0 on app open). Every frame goes through `format`
 * so separators and units stay correct. Screen readers get only the final value (the animated text is aria-hidden).
 * With the deferred Framer layer loaded the change plays as a critically damped spring of the same length;
 * before that (or if its chunk is blocked) the rAF loop (`runTween`) runs. Either is cancelled on unmount and on
 * every new value.
 * `countUp` (data that first shows moves, AI-DLC PRD 12.8): the server HTML and the first client frame hold the real
 * value; after hydration the count runs once from 0. A later value moves from the old one, so a refetch never replays
 * the entry. The final value, invisible, reserves the width, so the count shifts nothing beside it. Reduced motion:
 * no count.
 */
export function NumberTween({ value, format, from, total, className, countUp = false }: {
  value: number; format: (v: number) => string; from?: number; total?: number; className?: string; countUp?: boolean;
}) {
  const reduced = usePrefersReducedMotion();
  const kit = useMotionLayer();
  const [shown, setShown] = useState(from ?? value);
  const current = useRef(from ?? value);
  // Runs before the tween effect below on the first commit only: the count starts at 0 (never in the server HTML).
  const counted = useRef(false);
  // The entry's clock starts at its first frame: hydration can hold the main thread past the tween's length, and a
  // clock read in the effect would then land on the value at once.
  const entry = useRef(false);
  useEffect(() => {
    if (!countUp || counted.current) return;
    counted.current = true;
    if (!reduced) { current.current = 0; entry.current = true; }
    // Only on mount: a later setting change must not start the entry again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const from = current.current;
    const seconds = tweenDuration(from, value, total, reduced);
    const onFrame = (v: number) => { current.current = v; setShown(v); };
    const start = () => kit && seconds > 0 ? kit.tween({ from, to: value, seconds, onUpdate: onFrame }) : runTween({ from, to: value, seconds, ease: easeOut, onFrame });
    if (entry.current && seconds > 0) {
      let stop: (() => void) | null = null;
      const id = requestAnimationFrame(() => { entry.current = false; stop = start(); });
      return () => { cancelAnimationFrame(id); stop?.(); };
    }
    entry.current = false;
    return start();
    // `kit` arriving mid-tween must not restart it: only a new value (or setting) starts a tween.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, total, reduced]);

  if (countUp) return (
    <span className={cn("inline-grid", className)}>
      <span aria-hidden="true" className="invisible col-start-1 row-start-1">{format(value)}</span>
      <span aria-hidden="true" className="col-start-1 row-start-1">{format(shown)}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
  return (
    <span className={className}>
      <span aria-hidden="true">{format(shown)}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}
