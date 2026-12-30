import type { AuthKey } from "./words";

/**
 * The sign-in story panel's model (PRD 12.4 "Halaman masuk"): one sample run loops through Plan, Build, Check and
 * You decide over a faint grid of rounded tiles (logo v2, PRD 0.71), a settled cell stays for each approved run, and the pointer lights the cells near
 * it. Pure: the component (story-panel.tsx) only paints what this returns. Decoration, never data.
 */

/** The words of each stage and status line, by their key in words.ts. */
export const STORY_STAGES = ["story.stage.plan", "story.stage.build", "story.stage.check", "story.stage.decide"] as const satisfies readonly AuthKey[];
export const STORY_STATUS = ["story.status.plan", "story.status.build", "story.status.check", "story.status.ask", "story.status.done"] as const satisfies readonly AuthKey[];

/** At most this many settled cells stay; the oldest fades first. */
export const SETTLED_MAX = 10;
/** Pointer reach, px. */
export const SPOTLIGHT_RADIUS = 170;
/** Growth at the pointer. */
const SPOTLIGHT_GROW = 0.3;

/**
 * One beat of the loop: which stages are lit, how many links are drawn, the You decide state and the status line.
 * `ms` is how long the story dwells on the beat (story pacing, not a motion timing: every transition uses --dur-*).
 */
export type StoryBeat = { lit: number; links: number; decide: "idle" | "ask" | "done"; status: number | null; ms: number };

const STAGE_DWELL_MS = 1300;
const LINK_DWELL_MS = 500;
const ASK_DWELL_MS = 1800;
const DONE_DWELL_MS = 1800;
const REST_MS = 500;

export function storyBeats(): StoryBeat[] {
  const beats: StoryBeat[] = [];
  for (let i = 0; i < 3; i++) {
    beats.push({ lit: i + 1, links: i, decide: "idle", status: i, ms: STAGE_DWELL_MS });
    beats.push({ lit: i + 1, links: i + 1, decide: "idle", status: i, ms: LINK_DWELL_MS });
  }
  beats.push({ lit: 3, links: 3, decide: "ask", status: 3, ms: ASK_DWELL_MS });
  beats.push({ lit: 3, links: 3, decide: "done", status: 4, ms: DONE_DWELL_MS });
  beats.push({ lit: 0, links: 0, decide: "idle", status: null, ms: REST_MS });
  return beats;
}

/** The end state, shown still under reduced motion. */
export const STORY_END: StoryBeat = { lit: 3, links: 3, decide: "done", status: 4, ms: 0 };

/** `clear`: 0 at the text in the lower left, 1 far from it; it dims the cell there in place of a gradient (decision 27). */
export type Cell = { id: number; x: number; y: number; size: number; cx: number; cy: number; rest: number; clear: number };

const CELL = 64;
const REST_MAX = 0.11;
const REST_MIN = 0.03;

/**
 * Aligned rows and columns of rounded tiles, the shape of logo v2, covering a `width` x `height` panel. Each cell's
 * resting edge opacity falls toward the text in the lower left (one flat value per cell), so the headline stays clear
 * without a gradient (decision 27).
 */
export function tileGrid(width: number, height: number): Cell[] {
  const hx = CELL * 0.9;
  const hy = CELL * 0.9;
  const focus = { x: width * 0.2, y: height * 0.9 };
  const reach = Math.hypot(width, height) * 0.6;
  const cells: Cell[] = [];
  for (let r = 0; r * hy < height + CELL; r++) {
    for (let c = 0; c * hx < width + CELL; c++) {
      const x = c * hx - 20;
      const y = r * hy - 20;
      const cx = x + CELL / 2;
      const cy = y + CELL / 2;
      const k = Math.min(1, Math.hypot(cx - focus.x, cy - focus.y) / reach);
      const clear = k * k;
      cells.push({ id: cells.length, x, y, size: CELL, cx, cy, rest: REST_MIN + (REST_MAX - REST_MIN) * clear, clear });
    }
  }
  return cells;
}

/** Ambient glow skips the cells by the text. */
export const glowable = (c: Cell) => c.clear > 0.35;

/**
 * Cells near the pointer: scale and edge strength (smoothstep, up to the cell's `clear`, so the spotlight dims by the
 * text), keyed by cell id; cells out of reach are absent.
 */
export function spotlight(cells: Cell[], px: number, py: number): Map<number, { scale: number; edge: number }> {
  const out = new Map<number, { scale: number; edge: number }>();
  for (const c of cells) {
    const k = Math.max(0, 1 - Math.hypot(c.cx - px, c.cy - py) / SPOTLIGHT_RADIUS);
    if (k <= 0) continue;
    const e = k * k * (3 - 2 * k);
    out.set(c.id, { scale: 1 + SPOTLIGHT_GROW * e, edge: e * c.clear });
  }
  return out;
}

/** Adds a settled cell; past SETTLED_MAX the oldest drops out. */
export function settle(queue: number[], id: number): { q: number[]; dropped?: number } {
  const q = [...queue.filter((x) => x !== id), id];
  return q.length > SETTLED_MAX ? { q: q.slice(1), dropped: q[0] } : { q };
}
