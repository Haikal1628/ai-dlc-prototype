import { DESKS } from "@starterkit/shared/aidlc/desks";
import type { AdminNetworkDto } from "@starterkit/shared/contracts/aidlc-admin";
import { formatNumber } from "@starterkit/ui/lib/format";
import type { T } from "../i18n";
import { deskRole, type Network } from "../network";
import { pathOf, placesOf, type Place, type Size } from "../network-shape";

type Line = AdminNetworkDto["lines"][number];

/**
 * Insights / Results, the combined network (PRD §12.10.3, FR-UI-25, F-B5): the desks any counted run reached, laid out as a
 * run's own network (`network-shape.ts`) with nothing at work, and every line in pixels of the same box. Pure.
 */
export function combinedDesks(desks: AdminNetworkDto["desks"]): Network {
  const on = DESKS.filter((d) => desks.includes(d.id));
  const columns = [...new Set(on.map((d) => d.column))].map((c) => on.filter((d) => d.column === c).map((d) => ({ id: d.id, role: d.role, kind: d.kind, state: "done" as const })));
  return { columns, still: true, ended: true };
}

const WIDTH = 960;
/** The room above and below the middle line: as low as the desks allow, and what a send-back's arc or the shelf adds. */
const ONE_DESK = { above: 85, below: 85, arc: 25, shelf: 55 }, TWO_DESKS = { above: 145, below: 145, arc: 30, shelf: 55 };
/** The drawing's box, wider and lower than a run's own network. `mid`: the line its columns are centred on. */
export interface Box extends Size { mid: number }
/**
 * The box a drawing needs: as low as its columns allow, one desk a column or two, with a band above only when a line goes
 * back and one below only when a line goes to the shelf, so what is not drawn leaves no wide empty space.
 */
export function boxOf(n: Pick<AdminNetworkDto, "desks" | "lines">): Box {
  const has = (kind: Line["kind"]) => n.lines.some((l) => l.kind === kind);
  const room = combinedDesks(n.desks).columns.some((c) => c.length > 1) ? TWO_DESKS : ONE_DESK;
  const mid = room.above + (has("back") ? room.arc : 0);
  return { w: WIDTH, h: mid + room.below + (has("parked") ? room.shelf : 0), mid };
}
/** Where the parking shelf runs, near the bottom of the box: its name stands under it, where no line that drops to it passes. */
export const shelfOf = (box: Size): number => box.h - 24;
/** A line's width: thin for the least used, up to 8 for the most, so the busiest lines stand out (PRD §12.10.3). */
export const widthOf = (times: number, most: number): number => Math.round((1.5 + 6.5 * (times / Math.max(1, most))) * 2) / 2;

const n1 = (v: number) => Math.round(v * 10) / 10;
/**
 * A send-back leaves the check's left side and arcs over the desks to the top of the Software Engineer's: it passes no desk
 * of the check's own column (QA sits under the Security Engineer) and never hides a handoff line.
 */
export function backPath(a: Place, b: Place, top: number): string {
  const x = n1(a.x - a.r), y = n1(top);
  return `M ${x} ${n1(a.y)} C ${n1(x - (x - b.x) * 0.3)} ${y} ${n1(b.x)} ${y} ${n1(b.x)} ${n1(b.y - b.r)}`;
}
/** A parked line leaves its desk to the right, into the gap before the next column, then drops to the shelf: it passes no desk. */
export const parkPath = (a: Place, step: number, shelf: number): string => `M ${n1(a.x + a.r)} ${n1(a.y)} H ${n1(a.x + step * 0.42)} V ${n1(shelf)}`;

export type DrawnLine = Line & { d: string; width: number; text: string; count: string };

/** Every line with its path, width and words, the most used first. */
export function drawnLines(t: T, n: AdminNetworkDto): DrawnLine[] {
  const net = combinedDesks(n.desks);
  const box = boxOf(n);
  const places = placesOf(net, box, box.mid);
  const step = box.w / Math.max(1, net.columns.length);
  const most = Math.max(0, ...n.lines.map((l) => l.times));
  // Above the highest desk, so every send-back clears all of them.
  const top = Math.min(...[...places.values()].map((p) => p.y - p.r)) - 46;
  const name = (id: string) => deskRole(t, { role: DESKS.find((d) => d.id === id)!.role });
  return [...n.lines].sort((a, b) => b.times - a.times || a.key.localeCompare(b.key)).map((l) => {
    const a = places.get(l.from)!;
    const d = l.kind === "parked" ? parkPath(a, step, shelfOf(box)) : l.kind === "back" ? backPath(a, places.get(l.to)!, top) : pathOf(net, places, l, step);
    return { ...l, d, width: widthOf(l.times, most), text: lineText(t, l, name), count: countText(t, l) };
  });
}

/** What a line is, in words: "Software Engineer to Automatic checks", "Automatic checks sent work back to …", "Parked at …". */
export function lineText(t: T, l: Line, name: (id: string) => string): string {
  if (l.kind === "parked") return t("admin.net.line.parked", { at: name(l.from) });
  return t(l.kind === "back" ? "admin.net.line.back" : "admin.net.line.handoff", { from: name(l.from), to: name(l.to) });
}
/** How much it was used: requests for a handoff, times (in how many requests) for a send-back or a parking. */
export function countText(t: T, l: Line): string {
  const requests = l.runs === 1 ? t("admin.requestOne") : t("admin.requests", { n: formatNumber(l.runs) });
  if (l.kind === "handoff") return requests;
  return t(l.times === 1 ? "admin.net.timeOne" : "admin.net.times", { n: formatNumber(l.times), requests });
}
