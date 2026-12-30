"use client";

import { useEffect, useRef, useState } from "react";
import { TYPING, usePrefersReducedMotion } from "@starterkit/ui/motion";
import type { PatchLine } from "./work-model";

/** How many letters a line takes to type: its text and the Enter after it. Context and hunk rows were there already. */
export const lettersOf = (l: PatchLine): number => (l.kind === "add" ? l.text.length + 1 : l.kind === "del" || l.kind === "note" ? 1 : 0);

/** Letters a second for `left` letters: never slower than a quick typist, and done within `within` seconds. */
export const typingSpeed = (left: number, within: number): number => Math.max(TYPING.cps, left / within);

/**
 * How many of `total` letters show now: it runs after `total` as more arrives. `whole`: what is there at first shows at
 * once. With reduced motion everything always does.
 */
export function useTyped(total: number, { whole, within }: { whole: boolean; within: number }): number {
  const reduced = usePrefersReducedMotion();
  const [shown, setShown] = useState(whole ? total : 0);
  /** The same with its fraction: a frame is often less than a letter. */
  const at = useRef(shown);
  useEffect(() => {
    // Written again from the top: typed from its start.
    if (at.current > total) at.current = 0;
    if (reduced) at.current = total;
    const speed = typingSpeed(total - at.current, within);
    let last: number | null = null, frame = 0;
    const tick = (ms: number) => {
      if (last !== null) at.current = Math.min(total, at.current + ((ms - last) / 1000) * speed);
      last = ms;
      setShown(Math.floor(at.current));
      if (at.current < total) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [total, reduced, within]);
  return reduced ? total : Math.min(shown, total);
}
