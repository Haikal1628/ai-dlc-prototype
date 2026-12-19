"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { enterScreen, type ScreenMode } from "../office-screen";

/**
 * The 3D office's own screen (PRD 0.90, §12.12.7). "View in 3D" makes the container in <body> and asks it for full screen
 * inside the click (the user gesture); a browser that refuses gets it as a layer over the whole window. Leaving full
 * screen (the browser's Esc, watched by `office-layer.tsx`) or `close()` returns to 2D, with the focus back on the button that opened it. Only this
 * hook loads with the run page: the layer's keyboard and the office itself load once it opens (`office-layer.tsx`,
 * bundle budget, DEC-067).
 */
export function useOfficeScreen(opener: RefObject<HTMLElement | null>) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<ScreenMode | null>(null);
  const live = useRef<{ host: HTMLDivElement | null; mode: ScreenMode | null }>({ host: null, mode: null });

  const close = () => {
    const el = live.current.host;
    if (el && document.fullscreenElement === el) void document.exitFullscreen().catch(() => undefined);
    el?.remove();
    live.current = { host: null, mode: null };
    setHost(null);
    setMode(null);
    requestAnimationFrame(() => opener.current?.focus());
  };
  const open = () => {
    if (live.current.host) return;
    const el = document.createElement("div");
    el.dataset.slot = "office-screen";
    el.tabIndex = -1;
    // The page transition's transform would make `fixed` cover only the page column: the container sits in <body>.
    el.className = "fixed inset-0 z-50 bg-bg outline-none";
    document.body.append(el);
    const put = (m: ScreenMode) => { el.dataset.mode = m; live.current = { host: el, mode: m }; setMode(m); };
    setHost(el);
    put("layer");
    // Asked before any await: the click is the user gesture full screen needs.
    void enterScreen(el, document).then((m) => { if (live.current.host === el) put(m); });
  };
  const closeRef = useRef(close);
  useEffect(() => { closeRef.current = close; });
  // Leaving the page with the office open takes its container along.
  useEffect(() => () => live.current.host?.remove(), []);

  return { host, mode, open, close: () => closeRef.current() };
}

export type OfficeScreenState = ReturnType<typeof useOfficeScreen>;
