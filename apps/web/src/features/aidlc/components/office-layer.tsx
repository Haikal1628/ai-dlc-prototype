"use client";

import { useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { createPortal } from "react-dom";
import { closesOnEsc, leftScreen } from "../office-screen";
import { costBy, officeStatus } from "../office-card";
import { networkFrom, recentFrom } from "../run-network";
import { useOfficeScreens, type RunPlace } from "../office-live";
import { officeOf } from "../office-model";
import { queuedNow, type Screens } from "../office-monitor";
import { stageText } from "../office-nav";
import { guestOf, replayFrom, replayOf, replayable, type Moment } from "../office-replay";
import { sameFrom, whileDrawn, type OfficeFrom } from "../office-steady";
import { takenBack, tellOf } from "../office-story";
import { storedText } from "../stored-text";
import { useWorker } from "../use-worker";
import { useT } from "../i18n/lang";
import type { LogState } from "./network-view";
import type { OfficeScreenState } from "./office-screen";
import OfficeView from "./office-view";

type Office = Omit<ComponentProps<typeof OfficeView>, "scene" | "status" | "net" | "told" | "escRef" | "screens" | "elsewhere" | "gap" | "replay" | "onReplay">;

/**
 * What the office's screen does once open, loaded with the office: it is a dialog, takes the focus, and as the fallback
 * layer keeps the focus inside. Esc takes back one thing at a time (PRD 1.06): what is open in the office first, then the
 * office. In full screen that key is the browser's and ends full screen: with something open, the office takes that one step
 * back and stays, over the whole window.
 */
export default function OfficeLayer({ screen, from: drawn, place, logState, onRetryLog, check, ...office }: Office & {
  /** A security check on screen (PRD 19.9): what its desk and the console show and say, in place of a run's. */
  check?: { screens: Screens; status: ComponentProps<typeof OfficeView>["status"] };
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
  // The replay of this request (§12.12.9), from its own page: its scenes are read from the log once, when it starts.
  const [film, setFilm] = useState<{ scenes: Moment[]; n: number } | null>(null);
  const own = "net" in from && from.net && "run" in from.net ? from.net : null, past = !!film, drawing = "net" in from && !!from.drawing;
  const shown = useMemo(() => (film && own ? replayFrom(film.scenes[film.n]!, own.policy) : whileDrawn(from)), [film, own, from]);
  const onReplay = own && !film && !place && logState === "ready" && replayable(own.run, own.recorded) ? () => setFilm({ scenes: replayOf(own.run, own.recorded, own.log), n: 0 }) : undefined;
  // Nobody works while the worker is off or the run waits for its turn, whatever its step says (§12.12.8).
  const workerOff = useWorker().off;
  const at = useMemo(() => {
    const from = shown;
    if ("scene" in from) return { scene: from.scene, own: null };
    const own = from.net && "run" in from.net ? from.net : null, net = networkFrom(from.net, from.steps, from.limits);
    const live = own && !own.recorded && !past, queued = live && queuedNow(own.run);
    const scene = officeOf(from.steps, net, { held: live && workerOff ? "workerOff" : queued ? "queued" : null, applying: from.applying, parkCause: own?.run.parkCause, back: !!own && takenBack(own.run.log) });
    return { scene, own, net, told: own && tellOf(t, own.run, own.log, net, scene), status: officeStatus(t, net, scene.held), held: scene.held === "workerOff" ? t("now.offHelp") : scene.held ? storedText(t, own!.run.log.at(-1)!.text) : null, costs: own ? costBy(own.run.log) : undefined, said: recentFrom(t, from.net), fields: from.builderLabel, ciMax: from.limits.ci.max };
  }, [t, shown, past, workerOff]);
  const { scene, ...now } = useOfficeScreens(at.scene, at.own, { place, workerOff, resting: "scene" in from && !office.pending, past, fields: at.fields, ciMax: at.ciMax ?? null });
  // The others at their own requests keep their screens. One object while neither changes: the scene draws every new one.
  const checked = check?.screens, screens = useMemo(() => (checked ? { desks: { ...now.screens?.desks, ...checked.desks }, rack: checked.rack } : now.screens), [checked, now.screens]);
  const told = useMemo(() => (at.told && now.release ? { ...at.told, release: now.release } : at.told), [at.told, now.release]);
  // Some of the log is not here: what the office tells may leave something out, and says so, as the run page does.
  const gap = logState === "failed" || (logState === "partial" && at.own && !at.own.newest) ? { text: t("run.eventsMissing"), retry: onRetryLog } : undefined;
  if (!host) return null;
  // In a replay the page's own words, names and ways on are of now: the scene says its own.
  const guest = film && guestOf(film.scenes[film.n]!);
  const then = film && { said: at.said, costs: at.costs, cost: { spentUsd: film.scenes[film.n]!.log.reduce((n, e) => n + (e.cost ?? 0), 0) }, narration: guest ? t(`line.turn.${guest}`, { actor: t.actor(guest) }).replace(/\.$/, "") : stageText(t, scene), waiting: null, onOpenDecision: undefined, gap: undefined, note: undefined,
    replay: { at: film.n + 1, total: film.scenes.length, next: film.n + 1 < film.scenes.length ? () => setFilm((f) => f && { ...f, n: Math.min(f.n + 1, f.scenes.length - 1) }) : null, leave: () => setFilm(null) } };
  return createPortal(
    <OfficeView scene={scene} screens={screens} elsewhere={now.elsewhere} told={told} status={check?.status ?? at.status} net={at.net} escRef={esc} gap={gap} {...office}
      narration={at.held ?? (drawing ? t("state.drawing") : office.narration)} waiting={drawing ? null : office.waiting} note={office.note ?? (scene.held === "workerOff" ? at.held : undefined)}
      costs={office.costs ?? at.costs} said={office.said ?? at.said} onReplay={onReplay} {...then} />,
    host,
  );
}
