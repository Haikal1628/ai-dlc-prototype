"use client";

import { useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { createPortal } from "react-dom";
import { closesOnEsc, leftScreen } from "../office-screen";
import { costBy, officeStatus } from "../office-card";
import { networkFrom, recentFrom } from "../run-network";
import { useOfficeScreens, type RunPlace } from "../office-live";
import { officeOf } from "../office-model";
import { queuedNow } from "../office-monitor";
import { sameFrom, type OfficeFrom } from "../office-steady";
import { takenBack, tellOf } from "../office-story";
import { storedText } from "../stored-text";
import { useWorker } from "../use-worker";
import { useT } from "../i18n/lang";
import type { LogState } from "./network-view";
import type { OfficeScreenState } from "./office-screen";
import OfficeView from "./office-view";

type Office = Omit<ComponentProps<typeof OfficeView>, "scene" | "status" | "net" | "told" | "escRef" | "screens" | "elsewhere" | "gap">;

/**
 * What the office's screen does once open, loaded with the office: it is a dialog, takes the focus, and as the fallback
 * layer keeps the focus inside. Esc takes back one thing at a time (PRD 1.06): what is open in the office first, then the
 * office. In full screen that key is the browser's and ends full screen: with something open, the office takes that one step
 * back and stays, over the whole window.
 */
export default function OfficeLayer({ screen, from: drawn, place, logState, onRetryLog, ...office }: Office & {
  screen: OfficeScreenState;
  /** Where that run lives; left out on the run's own page. */
  place?: RunPlace;
  from: OfficeFrom;
  /** Whether the run's events are all here, and how to ask for the missing ones again. */
  logState?: LogState; onRetryLog?: () => void;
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
  // The run is read into the scene once per read of the run: the page's clock draws this every second, and the screens change
  // far more often than the run (live activity). The one kept stands until another says something else (adjusted during render).
  const [kept, setKept] = useState(drawn), from = kept === drawn || sameFrom(kept, drawn) ? kept : drawn;
  if (from !== kept) setKept(from);
  // Nobody works while the worker is off or the run waits for its turn, whatever its step says (§12.12.8).
  const workerOff = useWorker().off;
  const at = useMemo(() => {
    if ("scene" in from) return { scene: from.scene, own: null };
    const own = from.net && "run" in from.net ? from.net : null, net = networkFrom(from.net, from.steps, from.limits);
    const live = own && !own.recorded, queued = live && queuedNow(own.run);
    const scene = officeOf(from.steps, net, { held: live && workerOff ? "workerOff" : queued ? "queued" : null, applying: from.applying, parkCause: own?.run.parkCause, back: !!own && takenBack(own.run.log) });
    return { scene, own, net, told: own && tellOf(t, own.run, own.log, net, scene), status: officeStatus(t, net, scene.held), held: scene.held === "workerOff" ? t("now.offHelp") : scene.held ? storedText(t, own!.run.log.at(-1)!.text) : null, costs: own ? costBy(own.run.log) : undefined, said: recentFrom(t, from.net), fields: from.builderLabel, ciMax: from.limits.ci.max };
  }, [t, from, workerOff]);
  const { scene, ...now } = useOfficeScreens(at.scene, at.own, { place, workerOff, resting: "scene" in from && !office.pending, fields: at.fields, ciMax: at.ciMax ?? null });
  const told = useMemo(() => (at.told && now.release ? { ...at.told, release: now.release } : at.told), [at.told, now.release]);
  // Some of the log is not here: what the office tells may leave something out, and says so, as the run page does.
  const gap = logState === "failed" || (logState === "partial" && at.own && !at.own.newest) ? { text: t("run.eventsMissing"), retry: onRetryLog } : undefined;
  if (!host) return null;
  return createPortal(
    <OfficeView scene={scene} screens={now.screens} elsewhere={now.elsewhere} told={told} status={at.status} net={at.net} escRef={esc} gap={gap} {...office}
      narration={at.held ?? office.narration} note={office.note ?? (scene.held === "workerOff" ? at.held : undefined)}
      costs={office.costs ?? at.costs} said={office.said ?? at.said} />,
    host,
  );
}
