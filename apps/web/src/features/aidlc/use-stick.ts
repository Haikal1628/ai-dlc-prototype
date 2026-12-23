"use client";

import { useEffect, useRef } from "react";

/**
 * Keeps the newest line in view, like a terminal: at the end when something arrives or the panel settles its size, until
 * the person scrolls up to read; scrolling back to the end follows again. `on` false leaves the scroll alone.
 */
export function useStick<E extends HTMLElement>(last: unknown, on = true) {
  const ref = useRef<E>(null), stick = useRef(true);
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
  const onScroll = () => { const el = ref.current; if (el) stick.current = el.scrollHeight - el.clientHeight - el.scrollTop < 8; };
  return { ref, onScroll };
}
