"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { closesOnEsc, enterScreen, leftScreen, type ScreenMode } from "../office-screen";

/**
 * The 3D office's own screen (PRD 0.90, §12.12.7): "View in 3D" asks for full screen on this container inside the click;
 * a browser that refuses gets a layer over the whole window with the focus kept inside. Leaving full screen (the
 * browser's Esc), Esc in the layer, or `close()` returns to 2D, with the focus back on the button that opened it.
 */
export function useOfficeScreen(opener: RefObject<HTMLElement | null>) {
  const host = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<ScreenMode | null>(null);
  const modeRef = useRef(mode);
  useEffect(() => { modeRef.current = mode; }, [mode]);

  const close = () => {
    if (host.current && document.fullscreenElement === host.current) void document.exitFullscreen().catch(() => undefined);
    setMode(null);
    requestAnimationFrame(() => opener.current?.focus());
  };
  const open = () => {
    const el = host.current;
    if (!el) return;
    setMode("layer");
    // Asked before any await: the click is the user gesture full screen needs.
    void enterScreen(el, document).then((m) => setMode((cur) => (cur === null ? null : m)));
  };
  const closeRef = useRef(close);
  useEffect(() => { closeRef.current = close; });

  useEffect(() => {
    const onChange = () => { if (host.current && leftScreen(modeRef.current, document, host.current)) closeRef.current(); };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  // Into the office when it opens, so the keyboard starts there.
  useEffect(() => { if (mode) host.current?.focus(); }, [mode !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  return { host, mode, open, close, closeRef };
}

/**
 * The container, kept in <body> through a portal: a page ancestor with a transform (the page transition) would otherwise
 * make the fallback layer's `fixed` cover only that ancestor. Empty and sizeless while closed; the whole screen (or the
 * whole window) while open. It exists from the first client render, so the click can ask it for full screen at once.
 */
export function OfficeScreen({ screen, label, children }: { screen: ReturnType<typeof useOfficeScreen>; label: string; children: ReactNode }) {
  const { host, mode, closeRef } = screen;
  // <body> on the client, nothing on the server: the portal needs it, and the first server render has none.
  const body = useSyncExternalStore(noSubscribe, () => document.body, () => null);
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (closesOnEsc(mode, e.key)) { e.preventDefault(); closeRef.current(); return; }
    if (mode !== "layer" || e.key !== "Tab" || !host.current) return;
    // The layer keeps the focus inside, as a dialog does.
    const all = [...host.current.querySelectorAll<HTMLElement>("button:not([disabled]), a[href], [tabindex]:not([tabindex='-1'])")];
    if (!all.length) return;
    const first = all[0]!, last = all.at(-1)!;
    if (e.shiftKey && (document.activeElement === first || document.activeElement === host.current)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  if (!body) return null;
  return createPortal(
    <div ref={host} data-slot="office-screen" data-mode={mode ?? "closed"} tabIndex={-1} onKeyDown={onKey}
      {...(mode ? { role: "dialog", "aria-modal": true, "aria-label": label } : {})}
      className={mode ? "fixed inset-0 z-50 bg-bg outline-none" : undefined}>
      {mode && children}
    </div>,
    body,
  );
}

const noSubscribe = () => () => undefined;
