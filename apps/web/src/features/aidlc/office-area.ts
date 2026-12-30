import { GLASS, TABLE, onFloor } from "./office-layout";
import { GATHER, OVERVIEW, type Shot } from "./office-camera";

/**
 * Where the viewer can send the camera (PRD §12.12.6, Alvien, 29 Dec 2026): over the whole office, or down to one of its
 * areas. Pure, so it is tested without a canvas.
 */
export const AREAS = ["table", "desks", "glass", "lounge", "break", "pantry"] as const;
export type Area = (typeof AREAS)[number];
/** Where the camera rests: it follows the work by itself, or stays where the viewer put it. */
export type View = "auto" | "wide" | Area;

/** The middle of each area on the floor: what its camera looks at, and where its name is shown. */
const MIDDLE: Record<Area, { x: number; z: number }> = {
  table: { x: TABLE.x, z: TABLE.z }, desks: { x: -2.6, z: -3 }, glass: { x: (GLASS.x0 + GLASS.x1) / 2, z: -3.2 },
  lounge: { x: -9.3, z: -0.3 }, break: { x: 10.6, z: 1.6 }, pantry: { x: 14.6, z: -3 },
};
export const areaMiddle = (a: Area): { x: number; z: number } => MIDDLE[a];

/** From the top view's side, so the way down is short; how far off depends on how much the area holds. */
const near = (a: Area, x: number, y: number, z: number): Shot => ({ pos: [MIDDLE[a].x + x, 1 + y, MIDDLE[a].z + z], look: [MIDDLE[a].x, 0.9, MIDDLE[a].z], fov: 34 });
const SHOTS: Record<Area, Shot> = {
  table: GATHER, desks: near("desks", 6, 6.4, 8.6), glass: near("glass", 4, 5.8, 8.2), lounge: near("lounge", 6, 5, 6), break: near("break", 4.8, 5.6, 6.4), pantry: near("pantry", 1.5, 5.4, 9.6),
};
export const viewShot = (v: Exclude<View, "auto">): Shot => (v === "wide" ? OVERVIEW : SHOTS[v]);

/** Whose floor a point is on; null: off the floor, by more than the low wall round it is thick. Every spot on it belongs to one area. */
export function areaAt(p: { x: number; z: number }): Area | null {
  if (!onFloor(p, -0.5)) return null;
  if (p.x < -7.8 || (p.x < -5 && p.z >= 1)) return "lounge";
  if (p.x >= GLASS.x0 && p.x <= GLASS.x1 && p.z <= GLASS.z1) return "glass";
  if (p.x > GLASS.x1) return p.z < -1.8 || p.x > 14 ? "pantry" : "break";
  return p.z < -1.6 || p.x < -5 ? "desks" : "table";
}
