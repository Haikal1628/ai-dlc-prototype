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

/** The drawing's box: wider and lower than a run's own network, with room above for the send-backs and below for the shelf. */
const BOX: Size = { w: 960, h: 380 };
/**
 * The box a drawing needs: the full one once a line goes back or to the shelf (room above and below); with handoffs only,
 * as low as its columns allow, one desk a column or two, so a straight path leaves no wide empty bands.
 */
export function boxOf(n: Pick<AdminNetworkDto, "desks" | "lines">): Size {
  if (n.lines.some((l) => l.kind !== "handoff")) return BOX;
  const rows = Math.max(1, ...combinedDesks(n.desks).columns.map((c) => c.length));
  return { w: BOX.w, h: rows > 1 ? 290 : 170 };
}
/** Where the parking shelf runs along the bottom of the box. */
export const SHELF_Y = BOX.h - 14;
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
export const parkPath = (a: Place, step: number): string => `M ${n1(a.x + a.r)} ${n1(a.y)} H ${n1(a.x + step * 0.42)} V ${SHELF_Y}`;

export type DrawnLine = Line & { d: string; width: number; text: string; count: string };

/** Every line with its path, width and words, the most used first. */
export function drawnLines(t: T, n: AdminNetworkDto): DrawnLine[] {
  const net = combinedDesks(n.desks);
  const box = boxOf(n);
  const places = placesOf(net, box);
  const step = box.w / Math.max(1, net.columns.length);
  const most = Math.max(0, ...n.lines.map((l) => l.times));
  // Above the highest desk, so every send-back clears all of them.
  const top = Math.min(...[...places.values()].map((p) => p.y - p.r)) - 46;
  const name = (id: string) => deskRole(t, { role: DESKS.find((d) => d.id === id)!.role });
  return [...n.lines].sort((a, b) => b.times - a.times || a.key.localeCompare(b.key)).map((l) => {
    const a = places.get(l.from)!;
    const d = l.kind === "parked" ? parkPath(a, step) : l.kind === "back" ? backPath(a, places.get(l.to)!, top) : pathOf(net, places, l, step);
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
