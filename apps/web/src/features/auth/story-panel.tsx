"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { usePrefersReducedMotion } from "@starterkit/ui/motion";
import { cn } from "@starterkit/ui/lib/cn";
import { NewOrderWordmark } from "@/components/brand";
import { STORY_END, STORY_STAGES, STORY_STATUS, type Cell, type StoryBeat, glowable, settle, spotlight, storyBeats, tileGrid } from "./story-model";

/** Logo v2's shape (PRD 0.71): a rounded tile for the grid cells and the stages. */
const TILE = "M17 7 H31 A10 10 0 0 1 41 17 V31 A10 10 0 0 1 31 41 H17 A10 10 0 0 1 7 31 V17 A10 10 0 0 1 17 7 Z";
const STAGE_TILE = "M18 9 H30 A9 9 0 0 1 39 18 V30 A9 9 0 0 1 30 39 H18 A9 9 0 0 1 9 30 V18 A9 9 0 0 1 18 9 Z";
/** Ambient glow: a couple of random cells every TWINKLE_EVERY_MS, each lit for TWINKLE_DWELL_MS (story pacing). */
const TWINKLE_EVERY_MS = 350;
const TWINKLE_DWELL_MS = 1400;
const SPOT_EDGE = 0.7;

type CellState = "rest" | "working" | "settled" | "twinkle";

/** Settled and working cells sit between the logo row and the upper 45 % of the panel, never behind the wordmark. */
const LOGO_CLEAR = 120;
const runCell = (c: Cell, height: number) => c.cy > LOGO_CLEAR && c.cy < height * 0.45;
/** A few settled cells for the still panel (reduced motion). */
const stillSettled = (cells: Cell[], height: number) => cells.filter((c) => runCell(c, height) && c.id % 9 === 4).slice(0, 6).map((c) => c.id);

/**
 * The sign-in story panel (PRD 12.4 "Halaman masuk"): the logo, the headline, the line and the Plan, Build, Check,
 * You decide row over a faint grid of rounded tiles (logo v2, PRD 0.71). A sample run loops (about 10 s), each approved run leaves a settled cell (10 at
 * most), a couple of cells glow at random, and the pointer grows the cells near it and lights their edges only. Flat
 * colours (decision 27); transform and opacity only, durations from the motion tokens. Reduced motion: the end state,
 * still, with no spotlight. Hidden below md (the phone shows the form only).
 */
export function StoryPanel({ className }: { className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const comb = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [beat, setBeat] = useState<StoryBeat>(STORY_END);
  const [states, setStates] = useState<Map<number, CellState>>(new Map());
  const shown = reduced ? STORY_END : beat;
  const svgs = useRef<(SVGSVGElement | null)[]>([]);
  const spots = useRef<(SVGPathElement | null)[]>([]);
  const cut = `story-cut-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  // Lay the grid out for the panel's size.
  useEffect(() => {
    const el = comb.current;
    if (!el) return;
    const measure = () => setSize((s) => (s && s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const cells = useMemo(() => (size ? tileGrid(size.w, size.h) : []), [size]);
  const still = useMemo(() => new Map<number, CellState>(size ? stillSettled(cells, size.h).map((id) => [id, "settled"]) : []), [cells, size]);

  // The sample run, the settled cells and the ambient glow.
  useEffect(() => {
    if (reduced || cells.length === 0 || !size) return;
    const upper = cells.filter((c) => runCell(c, size.h));
    const beats = storyBeats();
    let settled: number[] = [];
    let work = -1;
    let i = 0;
    let timer = 0;
    const set = (id: number, s: CellState | null) => setStates((m) => { const n = new Map(m); if (s) n.set(id, s); else n.delete(id); return n; });
    const step = () => {
      const b = beats[i % beats.length]!;
      if (i % beats.length === 0) { work = upper[Math.floor(Math.random() * upper.length)]?.id ?? -1; if (work >= 0) set(work, "working"); }
      if (b.decide === "done" && work >= 0) {
        const r = settle(settled, work);
        settled = r.q;
        set(work, "settled");
        if (r.dropped !== undefined) set(r.dropped, null);
      }
      setBeat(b);
      i++;
      timer = window.setTimeout(step, b.ms);
    };
    // The first beat starts on the next task, so a new layout begins with a clean grid.
    timer = window.setTimeout(() => { setStates(new Map()); step(); }, 0);
    const glows = new Set<number>();
    const twinkle = window.setInterval(() => {
      for (let n = 0; n < 2; n++) {
        const c = cells[Math.floor(Math.random() * cells.length)];
        if (!c || !glowable(c) || settled.includes(c.id) || c.id === work || glows.has(c.id)) continue;
        glows.add(c.id);
        set(c.id, "twinkle");
        window.setTimeout(() => { glows.delete(c.id); setStates((m) => { if (m.get(c.id) !== "twinkle") return m; const x = new Map(m); x.delete(c.id); return x; }); }, TWINKLE_DWELL_MS);
      }
    }, TWINKLE_EVERY_MS);
    return () => { window.clearTimeout(timer); window.clearInterval(twinkle); };
  }, [cells, reduced, size]);

  // Cursor spotlight, painted straight to the cells once per frame.
  useEffect(() => {
    const el = root.current;
    if (!el || reduced || cells.length === 0) return;
    let raf = 0;
    let px = -999;
    let py = -999;
    const paint = () => {
      raf = 0;
      const lit = spotlight(cells, px, py);
      for (const c of cells) {
        const s = lit.get(c.id);
        const svg = svgs.current[c.id];
        const spot = spots.current[c.id];
        if (svg) { svg.style.transform = s ? `scale(${s.scale})` : ""; svg.style.zIndex = s ? String(Math.round(s.edge * 10)) : ""; }
        if (spot) spot.style.opacity = s ? String(s.edge * SPOT_EDGE) : "0";
      }
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const r = el.getBoundingClientRect();
      px = e.clientX - r.left;
      py = e.clientY - r.top;
      if (!raf) raf = requestAnimationFrame(paint);
    };
    const leave = () => { px = py = -999; if (!raf) raf = requestAnimationFrame(paint); };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerleave", leave); if (raf) cancelAnimationFrame(raf); };
  }, [cells, reduced]);

  return (
    <div ref={root} className={cn("relative isolate flex flex-col overflow-hidden rounded-xl bg-story px-12 py-10 text-story-fg", className)}>
      <div ref={comb} aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        {cells.map((c) => {
          const st = (reduced ? still : states).get(c.id) ?? "rest";
          return (
            <svg key={c.id} ref={(el) => { svgs.current[c.id] = el; }} viewBox="0 0 48 48" className="absolute origin-center overflow-visible transition-transform duration-(--dur-enter) ease-(--ease-out)"
              style={{ left: c.x, top: c.y, width: c.size, height: c.size }}>
              <path d={TILE} fill="none" className="stroke-story-fg" strokeWidth={1.5} style={{ opacity: c.rest }} />
              <path d={TILE} fill="none" className={cn("stroke-story-accent opacity-0 transition-opacity duration-(--dur-tween)", st === "working" && "opacity-55", st === "settled" && "opacity-30", st === "twinkle" && "opacity-40")} strokeWidth={1.5} />
              <path ref={(el) => { spots.current[c.id] = el; }} d={TILE} fill="none" className="stroke-story-accent opacity-0 transition-opacity duration-(--dur-fast)" strokeWidth={1.5} />
            </svg>
          );
        })}
      </div>

      <div className="[--brand-ink:var(--story-fg)]"><NewOrderWordmark className="w-36" /></div>

      <p className="mt-auto mb-4 font-heading text-display font-semibold tracking-tight xl:text-welcome xl:font-semibold">Agents do the work.<br /><span className="text-story-accent">You make the call.</span></p>
      <p className="mb-8 max-w-110 text-body text-story-fg-2">Each request is planned, built and checked by agents. Nothing reaches the app until a person on your team approves it.</p>

      <div aria-hidden="true">
        <ol className="flex items-start">
          {STORY_STAGES.map((label, i) => {
            const decide = i === 3;
            const on = decide ? shown.decide !== "idle" : shown.lit > i;
            return (
              <li key={label} className="contents">
                {i > 0 && <span className="relative mt-5 h-0.5 flex-1 overflow-hidden bg-story-line"><span className={cn("absolute inset-0 origin-left bg-story-accent transition-transform duration-(--dur-tween) ease-(--ease-out)", shown.links >= i ? "scale-x-100" : "scale-x-0")} /></span>}
                <span className={cn("flex w-23 flex-col items-center gap-2 text-label", on || decide ? "text-story-fg" : "text-story-fg-2")}>
                  {decide ? (
                    // The logo: its dot pulses in the accent while the run waits, then is cut out like the logo's once approved.
                    <svg data-slot="story-decide" data-decide={shown.decide} viewBox="0 0 48 48" className="size-10">
                      <mask id={cut} maskUnits="userSpaceOnUse">
                        <rect width="48" height="48" fill="white" />
                        <path d="M15 34 V14 L31 32" fill="none" stroke="black" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
                        <circle cx="33" cy="15.5" r="4.6" fill="black" className={cn("origin-center transition-transform duration-(--dur-pop) ease-(--ease-out) [transform-box:fill-box]", shown.decide === "done" ? "scale-100" : "scale-0")} />
                      </mask>
                      <rect x="3" y="3" width="42" height="42" rx="13" className="fill-story-fg" mask={`url(#${cut})`} />
                      <circle cx="33" cy="15.5" r="4.6" className={cn("fill-story-accent transition-opacity duration-(--dur-fast)", shown.decide === "ask" ? "animate-pulse opacity-100" : "opacity-0")} />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 48 48" className="size-10">
                      <path d={STAGE_TILE} fill="none" className="stroke-story-mute" strokeWidth={3} strokeLinejoin="round" />
                      <path d={STAGE_TILE} fill="none" className={cn("stroke-story-fg transition-opacity duration-(--dur-slow)", on ? "opacity-100" : "opacity-0")} strokeWidth={3} strokeLinejoin="round" />
                    </svg>
                  )}
                  {label}
                </span>
              </li>
            );
          })}
        </ol>
        <p className={cn("mt-4 h-5 text-body-sm text-story-accent transition-opacity duration-(--dur-slow)", shown.status === null ? "opacity-0" : "opacity-100")}>{STORY_STATUS[shown.status ?? 4]}</p>
      </div>
    </div>
  );
}
