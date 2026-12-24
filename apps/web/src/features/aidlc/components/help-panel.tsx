"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { HELP_STATE, HELP_TOGGLE, type HelpState } from "@/lib/shared/help-event";
import { opensHelp, type HelpRole } from "../help-open";
import type { HelpPage } from "../help-v2";

/** The open panel and everything in it load on the first open, never in a page's first load (bun run budget). */
const HelpSheet = dynamic(() => import("./help-body").then((m) => m.HelpSheet), { ssr: false });

/**
 * The Help panel (PRD Help v2; design 18 Dec 2026), the part every page carries: it opens on the sidebar's Help item
 * (HELP_TOGGLE) or ? on any page unless typing, marks `data-help-ready` so the Help item knows it can open it, tells
 * the shell whether it is open (HELP_STATE) and gives focus back to what opened it on close. The sheet itself
 * (help-body.tsx HelpSheet) is the content.
 */
/** `page` fixes the page Help answers for (the parts preview); else it comes from the path. */
export function HelpPanel({ role, page }: { role: HelpRole; page?: HelpPage }) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const toggle = useCallback((to?: boolean) => {
    setOpen((was) => {
      const now = to ?? !was;
      if (now && !was) opener.current = document.activeElement as HTMLElement | null;
      return now;
    });
  }, []);
  const close = useCallback(() => toggle(false), [toggle]);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.helpReady = "";
    const onToggle = () => toggle();
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (opensHelp({ key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, tag: el.tagName ?? "", editable: !!el.isContentEditable })) {
        e.preventDefault();
        toggle(true);
      }
    };
    window.addEventListener(HELP_TOGGLE, onToggle);
    window.addEventListener("keydown", onKey);
    return () => { delete root.dataset.helpReady; window.removeEventListener(HELP_TOGGLE, onToggle); window.removeEventListener("keydown", onKey); };
  }, [toggle]);
  useEffect(() => {
    window.dispatchEvent(new CustomEvent<HelpState>(HELP_STATE, { detail: { open } }));
    if (!open) { opener.current?.focus?.(); opener.current = null; }
  }, [open]);
  // Open only after a press or a key on the client, so the server never renders it and the portal has its body.
  return open ? <HelpSheet role={role} page={page} onClose={close} /> : null;
}
