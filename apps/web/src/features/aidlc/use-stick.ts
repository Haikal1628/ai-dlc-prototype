"use client";

import { useEffect, useRef } from "react";

/**
 * Keeps the newest line in view, like a terminal: at the end when something arrives or the panel settles its size, until
 * the person scrolls up to read; scrolling back to the end follows again. `on` false leaves the scroll alone.
 */
export function useStick<E extends HTMLElement>(last: unknown, on = true) {
  const ref = useRef<E>(null), stick = useRef(true), top = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || !on) return;
    const toEnd = () => { if (stick.current) el.scrollTop = el.scrollHeight; };
    toEnd();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(toEnd);
    ro.observe(el);
    return () => ro.disconnect();
  }, [last, on]);
  const onScroll = () => {
    const el = ref.current;
    if (!el) return;
    // Only a scroll up lets go: lines that came since a scroll to the end also leave it short of the end.
    if (el.scrollHeight - el.clientHeight - el.scrollTop < 8) stick.current = true; else if (el.scrollTop < top.current) stick.current = false;
    top.current = el.scrollTop;
  };
  return { ref, onScroll };
}
