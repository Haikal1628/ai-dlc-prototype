"use client";

import { useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { createPortal } from "react-dom";
import type { Limit, Step } from "@starterkit/shared/aidlc/run";
import { closesOnEsc, leftScreen } from "../office-screen";
import { deskStatus, type Network } from "../network";
import { costBy } from "../office-card";
import { networkFrom, recentFrom, type RunNetwork } from "../run-network";
import { useOfficeScreens, type RunPlace } from "../office-live";
import { OFFICE_WHO, officeOf, type OfficeScene, type OfficeWho } from "../office-model";
import { takenBack, tellOf } from "../office-story";
import { useT } from "../i18n/lang";
import type { T } from "../i18n";
import type { OfficeScreenState } from "./office-screen";
import OfficeView from "./office-view";

type Office = Omit<ComponentProps<typeof OfficeView>, "scene" | "status" | "net" | "told" | "escRef" | "screens" | "elsewhere">;

/**
 * What the office's screen does once open, loaded with the office: it is a dialog, takes the focus, and as the fallback
 * layer keeps the focus inside. Esc takes back one thing at a time (PRD 1.06): what is open in the office first, then the
 * office. In full screen that key is the browser's and ends full screen: with something open, the office takes that one step
 * back and stays, over the whole window.
 */
/** `run`: a run's steps and network, as on the run page; `scene`: a ready one (the resting office, PRD 0.93). */
export default function OfficeLayer({ screen, from, place, ...office }: Office & {
  screen: OfficeScreenState;
  /** Where that run lives; left out on the run's own page. */
  place?: RunPlace;
  from: { steps: readonly Step[]; limits: { ci: Limit; rework: Limit; replan: Limit }; net?: Network | RunNetwork; applying?: "start" | "rebase" | "lock" | "merge" | null; builderLabel?: string | null } | { scene: OfficeScene };
}) {
  const t = useT();
  const label = t("office.title");
  const { host, close } = screen;
  const esc = useRef<(() => boolean) | null>(null);
  const [left, setLeft] = useState(false);
  const mode = left ? "layer" : screen.mode;
  useEffect(() => {
    if (!host) return;
    host.setAttribute("role", "dialog");
    host.setAttribute("aria-modal", "true");
    host.setAttribute("aria-label", label);
    host.focus();
  }, [host, label]);
  useEffect(() => {
    if (!host) return;
    const onChange = () => { if (!leftScreen(mode, document, host)) return; if (esc.current?.()) { host.dataset.mode = "layer"; setLeft(true); } else close(); };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [host, mode, close]);
  useEffect(() => {
    if (!host) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return; // the menu took it
      if (closesOnEsc(mode, e.key)) { e.preventDefault(); if (!esc.current?.()) close(); return; }
      if (mode !== "layer" || e.key !== "Tab") return;
      const all = [...host.querySelectorAll<HTMLElement>("button:not([disabled]), a[href], [tabindex]:not([tabindex='-1'])")]
        .filter((el) => el.tabIndex >= 0 && el.checkVisibility({ visibilityProperty: true })); // not the people behind the one tab stop, nor what Full view hides
      if (!all.length) return;
      const first = all[0]!, last = all.at(-1)!;
      if (e.shiftKey && (document.activeElement === first || document.activeElement === host)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    host.addEventListener("keydown", onKey);
    return () => host.removeEventListener("keydown", onKey);
  }, [host, mode, close]);
  // The run is read into the scene once per read of the run: the screens change far more often (live activity).
  const at = useMemo(() => {
    if ("scene" in from) return { scene: from.scene, own: null };
    const own = from.net && "run" in from.net ? from.net : null, net = networkFrom(from.net, from.steps, from.limits);
    const scene = officeOf(from.steps, net, { applying: from.applying, builderLabel: from.builderLabel, parkCause: own?.run.parkCause, back: !!own && takenBack(own.run.log) });
    return { scene, own, net, told: own && tellOf(t, own.run, own.log, net, scene), status: officeStatus(t, net), costs: own ? costBy(own.run.log) : undefined, said: recentFrom(t, from.net), fields: from.builderLabel, ciMax: from.limits.ci.max };
  }, [t, from]);
  const { scene, ...now } = useOfficeScreens(at.scene, at.own, { place, fields: at.fields, ciMax: at.ciMax ?? null });
  if (!host) return null;
  return createPortal(
    <OfficeView scene={scene} screens={now.screens} elsewhere={now.elsewhere} told={at.told} status={at.status} net={at.net} escRef={esc} {...office}
      costs={office.costs ?? at.costs} said={office.said ?? at.said} />,
    host,
  );
}

/** Each one's status in the 3D office's card and roster: their desk's words with its counter, as the network says them. */
function officeStatus(t: T, net: Network): Partial<Record<OfficeWho, string>> {
  const desks = new Map(net.columns.flat().map((d) => [d.id, d] as const));
  return Object.fromEntries(OFFICE_WHO.flatMap((w) => { const d = desks.get(w); return d ? [[w, deskStatus(t, d)]] : []; }));
}
