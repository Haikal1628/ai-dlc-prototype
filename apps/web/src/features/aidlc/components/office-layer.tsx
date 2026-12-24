"use client";

import { useEffect, type ComponentProps } from "react";
import { createPortal } from "react-dom";
import type { Limit, Step } from "@starterkit/shared/aidlc/run";
import { closesOnEsc, leftScreen } from "../office-screen";
import { deskStatus, type Network } from "../network";
import { networkFrom, recentFrom, type RunNetwork } from "../run-network";
import { OFFICE_WHO, officeOf, type OfficeScene, type OfficeWho } from "../office-model";
import { useT } from "../i18n/lang";
import type { T } from "../i18n";
import type { OfficeScreenState } from "./office-screen";
import OfficeView from "./office-view";

type Office = Omit<ComponentProps<typeof OfficeView>, "scene" | "status">;

/**
 * What the office's screen does once open, loaded with the office: it is a dialog, takes the focus, and as the fallback
 * layer keeps the focus inside and closes on Esc (in full screen the browser's own Esc leaves, `useOfficeScreen` closes).
 */
/** `run`: a run's steps and network, as on the run page; `scene`: a ready one (the resting office, PRD 0.93). */
export default function OfficeLayer({ screen, from, ...office }: Office & {
  screen: OfficeScreenState;
  from: { steps: readonly Step[]; limits: { ci: Limit; rework: Limit; replan: Limit }; net?: Network | RunNetwork; applying?: "start" | "rebase" | "lock" | "merge" | null; builderLabel?: string | null } | { scene: OfficeScene };
}) {
  const t = useT();
  const label = t("office.title");
  const { host, mode, close } = screen;
  useEffect(() => {
    if (!host) return;
    host.setAttribute("role", "dialog");
    host.setAttribute("aria-modal", "true");
    host.setAttribute("aria-label", label);
    host.focus();
  }, [host, label]);
  // Leaving full screen (the browser's Esc) closes the office: the page never handles that Esc itself.
  useEffect(() => {
    if (!host) return;
    const onChange = () => { if (leftScreen(mode, document, host)) close(); };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [host, mode, close]);
  useEffect(() => {
    if (!host) return;
    const onKey = (e: KeyboardEvent) => {
      if (closesOnEsc(mode, e.key)) { e.preventDefault(); close(); return; }
      if (mode !== "layer" || e.key !== "Tab") return;
      const all = [...host.querySelectorAll<HTMLElement>("button:not([disabled]), a[href], [tabindex]:not([tabindex='-1'])")];
      if (!all.length) return;
      const first = all[0]!, last = all.at(-1)!;
      if (e.shiftKey && (document.activeElement === first || document.activeElement === host)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    host.addEventListener("keydown", onKey);
    return () => host.removeEventListener("keydown", onKey);
  }, [host, mode, close]);
  if (!host) return null;
  if ("scene" in from) return createPortal(<OfficeView scene={from.scene} {...office} />, host);
  const net = networkFrom(from.net, from.steps, from.limits);
  return createPortal(
    <OfficeView scene={officeOf(from.steps, net, { applying: from.applying, builderLabel: from.builderLabel })} status={officeStatus(t, net)} {...office} said={office.said ?? recentFrom(t, from.net)} />,
    host,
  );
}

/** Each one's status in the 3D office's hover card: their desk's words with its counter, as the network says them. */
function officeStatus(t: T, net: Network): Partial<Record<OfficeWho, string>> {
  const desks = new Map(net.columns.flat().map((d) => [d.id, d] as const));
  return Object.fromEntries(OFFICE_WHO.flatMap((w) => { const d = desks.get(w); return d ? [[w, deskStatus(t, d)]] : []; }));
}
