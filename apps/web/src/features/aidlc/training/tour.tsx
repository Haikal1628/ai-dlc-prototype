"use client";
import { cn } from "@starterkit/ui/lib/cn";
import { Button } from "@starterkit/ui/ui/button";
import { useQueryClient } from "@tanstack/react-query";
import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { helpParts } from "../help-v2";
import { useT } from "../i18n/lang";
import { EXAMPLES } from "./example";
import { progressStore, readProgress, type Training, writeProgress } from "./list";
import type { TrainingServer } from "./server";
import { resumeAt, STEPS, type Step } from "./steps";
import { filled, TOUR_WORDS, TRAINING_WORDS } from "./words";

/** The ring stands this far outside the control; the note this far from the ring, and never nearer to the window's edge. */
const PAD = 8, GAP = 18, EDGE = 16;
/** A control that is not there yet is given this long before the note says so, still with its way out. */
const LOST_MS = 1200;
/** How often the example is asked whether it moved, and the AI's typing read again while it works. */
const LOOK_MS = 150, TYPED_MS = 700;
/** Letters at a time, and how often, while the example is filled in. */
const LETTERS = 3, LETTER_MS = 24;
const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), textarea:not([disabled])';
type Field = HTMLInputElement | HTMLTextAreaElement;
const fieldIn = (el: HTMLElement | null) => (el?.matches("input, textarea") ? el : el?.querySelector("input, textarea")) as Field | null;

/** What takes the keyboard in a step: its control, unless the step names another. */
const keysOf = (s: Step) => s.keys?.() ?? (s.kind === "press" ? s.at() : s.kind === "fill" ? fieldIn(s.at()) : null);

/** Writes into a field as a person does, so the screen's own handlers see it. */
function put(el: Field, text: string): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, text);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * The guide over the example (approved mockup latihan, 31 Dec 2026): it darkens the page but for one control, says beside
 * it what to do, and goes on by itself once that was really done. The page under it is the real one, so only the control
 * of the step can be pressed, by mouse and by keyboard alike: Tab goes round that control and the note, Esc leaves. Where a
 * person stopped is kept in their browser.
 */
export function Tour({ kind, viewer, server, path, go, leave }: {
  kind: Training; /** Whose progress it is. */ viewer: string; server: TrainingServer;
  /** The example's page now, and the way to another. */ path: string; go: (path: string) => void; leave: () => void;
}) {
  const t = useT(), qc = useQueryClient(), id = useId();
  const w = TRAINING_WORDS[t.lang][kind], say = TOUR_WORDS[t.lang], x = EXAMPLES[t.lang], steps = STEPS[kind];
  const [kept] = useState(() => readProgress(progressStore(), viewer, kind));
  const [i, setI] = useState(-1);
  const [box, setBox] = useState<DOMRect | null>(null);
  const [lost, setLost] = useState(false), [ready, setReady] = useState(false), [typing, setTyping] = useState(false);
  // `was`: where the example stood when the screens last read it, across steps: the change that ends a step is read too.
  const root = useRef<HTMLDivElement>(null), note = useRef<HTMLDivElement>(null), stopTyping = useRef(() => {}), at = useRef(path), was = useRef("");
  useLayoutEffect(() => { at.current = path; }, [path]);
  const s: Step | undefined = steps[i], ended = i >= steps.length, back = resumeAt(steps, kept.at);

  const show = useCallback((n: number) => {
    stopTyping.current(); stopTyping.current = () => {};
    setBox(null); setLost(false); setReady(false); setTyping(false); setI(n);
    const over = n >= steps.length;
    writeProgress(progressStore(), viewer, kind, { at: over ? 0 : n, done: over || kept.done });
  }, [steps, viewer, kind, kept.done]);
  const start = (n: number) => {
    const from = steps[n]!.from!;
    server.jump(from.mark); was.current = server.now(); go(from.path); void qc.invalidateQueries(); show(n);
  };

  // Follows the control, and goes on by itself once the step was really done.
  useEffect(() => {
    if (!s) return;
    let frame = 0, seen: Element | null = null, began = 0, looked = 0;
    const look = (now: number) => {
      began ||= now;
      if (now - looked > LOOK_MS) {
        looked = now;
        const is = server.now();
        if (is !== was.current) { was.current = is; void qc.invalidateQueries(); }
      }
      if (s.done?.({ path: at.current, server })) return show(i + 1);
      const el = s.at(), field = fieldIn(el), use = keysOf(s);
      if (el && el !== seen) {
        seen = el;
        const r = el.getBoundingClientRect();
        if (r.top < 80 || r.bottom > window.innerHeight - 60) el.scrollIntoView({ block: r.height > window.innerHeight * 0.6 ? "start" : "center" });
      }
      // The keyboard stays with the step: on its control, else on the note's button.
      const has = document.activeElement;
      if (el && !(use?.contains(has) || note.current?.contains(has))) (use ?? note.current?.querySelector<HTMLElement>("[data-next]") ?? note.current)?.focus({ preventScroll: true });
      const r = el?.getBoundingClientRect() ?? null;
      setBox((b) => (b && r && b.x === r.x && b.y === r.y && b.width === r.width && b.height === r.height ? b : r));
      setLost(!el && now - began > LOST_MS);
      setReady(s.kind === "read" || (!!s.fill && (field?.value.trim().length ?? 0) >= s.fill.min));
      frame = requestAnimationFrame(look);
    };
    frame = requestAnimationFrame(look);
    return () => cancelAnimationFrame(frame);
  }, [i, s, qc, server, show]);
  useEffect(() => {
    if (s?.kind !== "wait") return;
    const timer = setInterval(() => void qc.invalidateQueries({ predicate: (q) => q.queryKey[1] === "activity" }), TYPED_MS);
    return () => clearInterval(timer);
  }, [s, qc]);
  useEffect(() => () => stopTyping.current(), []);
  // The first and the last card take the keyboard when they come.
  useEffect(() => { if (!s) root.current?.querySelector<HTMLElement>("[data-next]")?.focus(); }, [s]);

  // Keys: only the step's control and the note take any; the page's shortcuts are off meanwhile.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = s && keysOf(s), el = e.target as HTMLElement;
      const mine = !!root.current?.contains(el), used = !!target?.contains(el);
      // A menu, a choice and a search list open and choose by these keys themselves.
      if (used && s?.kind === "press" && ["Enter", " ", "ArrowDown", "ArrowUp"].includes(e.key)) {
        // In a field Enter would also send the form, which has its own step.
        if (e.key === "Enter" && el instanceof HTMLInputElement) e.preventDefault();
        return;
      }
      e.stopPropagation();
      if (e.key === "Tab") {
        e.preventDefault();
        const list = [...(target ? [target] : []), ...(root.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
        const n = list.findIndex((k) => k.contains(document.activeElement));
        list[(n + (e.shiftKey ? -1 : 1) + list.length) % list.length]?.focus();
      } else if (e.key === "Escape") { e.preventDefault(); leave(); }
      else if (used && s?.kind === "fill") {
        // Enter would send the form; the next step does that.
        if (e.key === "Enter" && (el instanceof HTMLInputElement || e.ctrlKey || e.metaKey)) e.preventDefault();
      } else if (!mine && !used && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) e.preventDefault();
      else if (!mine && !used && e.key === "Enter") e.preventDefault();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [s, leave]);
  // An open dialog of the page takes a press or the focus outside it as a wish to close it, or takes the focus back.
  const card = !s;
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const hold = (e: Event) => { e.stopPropagation(); if (e.type === "mousedown") e.preventDefault(); };
    const out = (e: FocusEvent) => { if (el.contains(e.relatedTarget as Node | null)) e.stopPropagation(); };
    const kinds = ["pointerdown", "mousedown", "touchstart", "focusin"] as const;
    for (const k of kinds) el.addEventListener(k, hold);
    window.addEventListener("focusout", out, true);
    return () => { for (const k of kinds) el.removeEventListener(k, hold); window.removeEventListener("focusout", out, true); };
  }, [card]);
  useLayoutEffect(() => {
    const n = note.current;
    if (!n) return;
    const nw = n.offsetWidth, nh = n.offsetHeight, W = window.innerWidth, H = window.innerHeight;
    let left = (W - nw) / 2, top = (H - nh) / 2;
    if (box) {
      const x0 = Math.max(EDGE, Math.min(box.left, W - nw - EDGE)), y0 = Math.max(EDGE, Math.min(box.top, H - nh - EDGE));
      [left, top] = box.bottom + GAP + nh < H ? [x0, box.bottom + GAP] : box.top - GAP - nh > 0 ? [x0, box.top - GAP - nh]
        : box.left - GAP - nw > 0 ? [box.left - GAP - nw, y0] : box.right + GAP + nw < W ? [box.right + GAP, y0] : [W - nw - 2 * EDGE, H - nh - 2 * EDGE];
    }
    n.style.transform = `translate(${left}px, ${top}px)`;
  });

  function example(): void {
    const field = fieldIn(s?.at() ?? null), text = s?.fill?.text(x);
    if (!field || !text) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return put(field, text);
    let n = 0;
    setTyping(true);
    const timer = setInterval(() => {
      n = Math.min(text.length, n + LETTERS);
      put(field, text.slice(0, n));
      if (n === text.length) { clearInterval(timer); setTyping(false); }
    }, LETTER_MS);
    stopTyping.current = () => clearInterval(timer);
  }
  const words = (text: string) => helpParts(t, text).map((p, n) => (p.label ? <b key={n} className="font-semibold">{p.text}</b> : <Fragment key={n}>{p.text}</Fragment>));

  if (!s) return createPortal(
    <div ref={root} className="pointer-events-auto fixed inset-0 z-200 grid place-items-center bg-black/55 p-4">
      <section role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`} aria-live="off" data-slot="training-card" className="animate-pop grid w-full max-w-120 gap-4 rounded-xl bg-card p-7 shadow-overlay">
        <h2 id={`${id}-title`} className="m-0 font-heading text-title-1 text-fg">{ended ? say.endTitle : filled(say.title, { name: w.name })}</h2>
        <p id={`${id}-text`} className="m-0 text-body text-fg-2">{ended ? w.end : w.lead}</p>
        <p className="m-0 rounded-md bg-tray px-3.5 py-2.5 text-body-sm text-fg-2">{ended ? say.endNote : say.note}</p>
        <div className="flex flex-wrap justify-end gap-2">
          {ended ? <><Button variant="ghost" onClick={() => start(0)}>{say.repeat}</Button><Button data-next onClick={leave}>{say.finish}</Button></>
            : <><Button variant="ghost" onClick={leave}>{say.later}</Button>
              {back > 0 && <Button variant="secondary" onClick={() => start(0)}>{say.over}</Button>}
              <Button data-next onClick={() => start(back)}>{back > 0 ? filled(say.resume, { n: back + 1 }) : say.begin}</Button></>}
        </div>
      </section>
    </div>, document.body);

  const [title, text] = w.steps[i]!, dark = "fixed bg-black/55", open = (s.kind === "press" || s.kind === "fill") && !s.over?.();
  const b = box && { l: box.left - PAD, t: box.top - PAD, r: box.right + PAD, b: box.bottom + PAD };
  return createPortal(
    <div ref={root} aria-live="polite" className="pointer-events-auto relative z-200">
      {!b ? <div className={cn(dark, "inset-0")} /> : (
        <>
          <div className={cn(dark, "inset-x-0 top-0")} style={{ height: Math.max(0, b.t) }} /><div className={cn(dark, "inset-x-0 bottom-0")} style={{ top: b.b }} />
          <div className={cn(dark, "left-0")} style={{ width: Math.max(0, b.l), top: b.t, height: b.b - b.t }} /><div className={cn(dark, "right-0")} style={{ left: b.r, top: b.t, height: b.b - b.t }} />
          <div data-slot="training-ring" className={cn("fixed rounded-md outline-3 outline-brand-accent outline-solid", open ? "pointer-events-none" : "")} style={{ left: b.l, top: b.t, width: b.r - b.l, height: b.b - b.t }} />
        </>
      )}
      <div ref={note} tabIndex={-1} aria-atomic="true" data-slot="training-note" data-step={i + 1}
        className={cn("fixed top-0 left-0 grid w-85 gap-1.5 rounded-lg bg-fg p-4 text-body-sm text-bg shadow-overlay outline-none transition-transform duration-(--dur-slow) ease-(--ease-out) motion-reduce:transition-none", !b && !lost && "invisible")}>
        <span className="text-caption opacity-70">{filled(say.step, { n: i + 1, total: steps.length })}</span>
        <span aria-hidden="true" className="block h-1 overflow-hidden rounded-full bg-bg/20">
          <span className="block h-full rounded-full bg-bg transition-[width] duration-(--dur-slow) ease-(--ease-out) motion-reduce:transition-none" style={{ width: `${((i + 1) / steps.length) * 100}%` }} />
        </span>
        <b className="mt-1 text-body font-semibold">{helpParts(t, title).map((p) => p.text).join("")}</b>
        <span className="opacity-85">{b ? words(text) : say.stuck}</span>
        <span className="mt-2 flex min-h-8 items-center justify-between gap-3">
          <button type="button" onClick={leave} className="rounded-xs text-caption underline underline-offset-4 opacity-75 outline-none hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bg focus-visible:outline-solid">{say.exit}</button>
          {b && s.kind === "fill" && !ready && !typing && <Button size="sm" variant="secondary" data-next onClick={example}>{say.fill}</Button>}
          {b && ready && !typing && <Button size="sm" variant="secondary" data-next onClick={() => show(i + 1)}>{say.next}</Button>}
          {s.kind === "wait" && <span className="flex items-center gap-1"><span className="sr-only">{say.waiting}</span>{[0, 1, 2].map((n) => <span key={n} aria-hidden="true" className="size-1.5 animate-pulse rounded-full bg-bg" />)}</span>}
        </span>
      </div>
    </div>, document.body);
}
