import type { Desk, Network } from "./network";

/**
 * Where the network drawing puts its circles and lines (PRD §12.10.1, decision 22): even columns across the box, every
 * column symmetric about the middle line. Pure, in pixels of the measured box, so the rules are tested without a browser.
 */
export interface Size { w: number; h: number }
/** `r`: how far from its centre a line stops, its ring included. */
export interface Place { x: number; y: number; r: number }
/** The approved mockup's box: what the drawing assumes until its own box is measured. */
export const SIZE: Size = { w: 840, h: 540 };
/** Half the height between two circles in one column. */
const ROW = 80;

/** A circle's drawn radius: the one at work is larger, a person smaller, the gate a small diamond (its half diagonal). */
export const discOf = (d: Pick<Desk, "kind" | "state">): number => (d.kind === "gate" ? 17 : d.kind === "person" ? 23 : d.state === "working" ? 33 : 27);
const reachOf = (d: Pick<Desk, "kind" | "state">): number => discOf(d) + (d.kind === "agent" && d.state === "working" ? 9 : d.kind === "gate" ? 5 : 6);

export function placesOf(n: Network, size: Size): Map<string, Place> {
  const step = size.w / Math.max(1, n.columns.length);
  return new Map(n.columns.flatMap((c, i) => c.map((d, j) =>
    [d.id, { x: step * (i + 0.5), y: size.h / 2 + (j - (c.length - 1) / 2) * 2 * ROW, r: reachOf(d) }] as const)));
}

const n1 = (v: number) => Math.round(v * 10) / 10;
/**
 * The curve from one circle's edge to another's. Past a column nobody is in on this run it goes level to that column
 * first, so it passes beside the empty circle instead of through it.
 */
export function linePath(a: Place, b: Place, step: number): string {
  const over = b.x - a.x > step * 1.5;
  const s = over ? { x: b.x - step, y: a.y, r: 0 } : a;
  const dx = b.x - s.x, dy = b.y - s.y, d = Math.hypot(dx, dy) || 1;
  const x1 = s.x + (dx / d) * s.r, y1 = s.y + (dy / d) * s.r, x2 = b.x - (dx / d) * b.r, y2 = b.y - (dy / d) * b.r, m = n1((x1 + x2) / 2);
  const curve = `C ${m} ${n1(y1)} ${m} ${n1(y2)} ${n1(x2)} ${n1(y2)}`;
  return over ? `M ${n1(a.x + a.r)} ${n1(a.y)} L ${n1(s.x)} ${n1(s.y)} ${curve}` : `M ${n1(x1)} ${n1(y1)} ${curve}`;
}
