import * as THREE from "three";
import { frontZ } from "../office-layout";
import { Heap } from "./heap";
import { STREET, seeded, type Rect, type Town } from "./town";
import type { Planted } from "./trees";

/**
 * The tower's own compound (PRD §12.12.7a), after satellite pictures of 2018 to July 2025: the garden in front, between the
 * tower and Jl. Kapten Tendean (a row of small round trees along the road, two rows of dark ones behind, planting under
 * them, a pale path that bends round the tower's curve, a clipped bed along that curve, a round paved spot), the white-roofed
 * house west of it, the driveway east of it with its gate, the brick-red strip beside the tower, and the forecourt to the
 * south. The scene's tower is slimmer than the real one and stands nearer to the road, so east to west everything keeps its
 * measured place and north to south it is drawn in by the same share. Kinds of plants are not known: none is claimed.
 */
/** Where the garden's planting lies: from the path at the tower to the pavement. */
export const GARDEN = { x0: 23.2, x1: 31.4, z0: -17, z1: 19.2 } as const;
export const DRIVE: Rect = [-62, 32, 20.2, 28.8];
/** Buildings of the compound and next to it, too low to matter to the office: footprint and height. */
export const LOW = {
  whiteHouse: { at: [22.6, 30.8, -40, -23.4], h: 4.6 }, westShed: { at: [21, 30.8, -67, -58.4], h: 4 },
  redHouse: { at: [6, 20, -84, -65], h: 5 }, mosque: { at: [-18.5, 1.5, -88, -63.5], h: 5.4 }, tent: { at: [-46, -35, 5.5, 15], h: 4.2 },
} as const satisfies Record<string, { at: Rect; h: number }>;
/** The clipped bed along the tower's curve, and the path outside it: `out` metres in front of the glass. */
export const offFront = (x: number, out: number): { x: number; z: number } => {
  const k = (frontZ(x + 0.01) - frontZ(x - 0.01)) / 0.02, n = Math.hypot(k, 1);
  return { x: x - (k / n) * out, z: frontZ(x) + out / n };
};

/** Every tree of the compound. */
export function gardenTrees(): Planted[] {
  const rnd = seeded(19), out: Planted[] = [];
  const add = (kind: Planted["kind"], x: number, z: number, h: number, tone: number, by = 0.3) => { out.push({ kind, x: x + (rnd() - 0.5) * by, z: z + (rnd() - 0.5) * by, h: h * (0.92 + rnd() * 0.16), tone: tone + (rnd() - 0.5) * 0.3 }); };
  // Along the road: one even row of seventeen.
  for (let i = 0; i < 17; i++) add("round", 30.3, -15.8 + i * 2.11, 4.4, 0.3, 0.2);
  // Behind it two rows, larger, darker and closed; they give way to the path at the west end.
  for (let i = 0; i < 9; i++) add("round", 27.5, -12.6 + i * 3.6, 6.2, 0.75, 0.9);
  for (let i = 0; i < 7; i++) add("round", 25.2, -9.4 + i * 3.8, 5.2, 0.9, 0.8);
  // Low shrubs at the path's edge, and at the garden's east end.
  for (let i = 0; i < 11; i++) add("shrub", 23.6 + (i % 3) * 0.3, -11 + i * 2.4, 1.25, 0.6, 0.5);
  for (let i = 0; i < 5; i++) add("shrub", 24.6 + i * 1.5, 18.3, 1.3, 0.5, 0.5);
  // The big ones: along the west wall, and one at the turning circle's side.
  for (const [x, z, h, t] of [[28, -46, 10.5, 0.7], [21, -49, 12, 0.85], [13.5, -46.5, 11, 0.75], [6, -48.5, 9.5, 0.6], [25, -54.5, 9, 0.6], [-2, -47, 9, 0.8], [-14, -56.5, 8, 0.7], [18, -60.5, 8.5, 0.7], [2.5, -58, 9, 0.8]] as const) add("shade", x, z, h, t);
  // Along the driveway's far side.
  for (const [x, z, h] of [[-7, 31, 6.5], [-24, 31, 7], [-41, 31, 6], [-56, 31, 7.5]] as const) add("shade", x, z, h, 0.55);
  return out;
}
/** Palms the pictures show: by the white-roofed house and before the Trans building. */
export const PALMS = [[21.2, -41.6, 7.5], [-20.4, -56.8, 6.5], [-20.4, -21.4, 6.5]] as const;

const CAR_PAINT = [0xeceef0, 0x1b2f6b, 0x1d2026, 0xeceef0, 0xb9bec3, 0x1b2f6b, 0x7b1f22, 0x1d2026, 0x6a7077, 0x1b2f6b] as const;
/** A parked car seen from outside: a body with a curved bonnet and roof, dark glass, wheels and lamps. */
function parked(paint: Heap, glass: Heap, x: number, z: number, turn: number, c: number, night: boolean): void {
  const long = 4.3, half = 0.86, tall = 1.52, at = { x, y: STREET + 0.08, z, ry: turn };
  const slice = (pts: readonly (readonly [number, number])[], w: number) => new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([u, v]) => new THREE.Vector2(u, v))), { depth: w * 2 - 0.16, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 1, curveSegments: 1 }).translate(0, 0, -w + 0.08);
  paint.add(slice([[-long / 2, 0.36], [long / 2, 0.36], [long / 2, 0.72], [long / 2 - 0.25, 0.84], [0.95, 0.93], [-1.75, 0.95], [-long / 2, 0.86]], half), { ...at, c });
  paint.add(slice([[-1.62, tall - 0.12], [-1.3, tall], [0.05, tall], [0.3, tall - 0.08], [-0.2, tall - 0.14]], half - 0.14), { ...at, c });
  glass.add(slice([[-1.86, 0.93], [1.02, 0.91], [0.24, tall - 0.08], [-1.52, tall - 0.06]], half - 0.1), { ...at, c: night ? 0x05070a : 0x141a20 });
  for (const u of [-1.35, 1.35]) for (const sd of [-1, 1]) glass.add(new THREE.CylinderGeometry(0.33, 0.33, 0.2, 10).rotateX(Math.PI / 2).translate(u, 0.33, sd * (half - 0.08)), { ...at, c: 0x15161a });
  for (const sd of [-1, 1]) { paint.add(new THREE.BoxGeometry(0.08, 0.13, 0.34).translate(long / 2 + 0.03, 0.7, sd * 0.6), { ...at, c: night ? 0x4a4a48 : 0xf2f2ea }); paint.add(new THREE.BoxGeometry(0.08, 0.16, 0.3).translate(-long / 2 - 0.03, 0.76, sd * 0.64), { ...at, c: night ? 0x2a0808 : 0xa01c1c }); }
}
/** Where cars stand: along the driveway, on the yard south of the tower and by the red-roofed house. */
export const PARKING: readonly (readonly [x: number, z: number, turn: number])[] = [
  ...Array.from({ length: 9 }, (_, i) => [3 - i * 2.75, 17.9, Math.PI / 2 + 0.14] as const),
  ...Array.from({ length: 6 }, (_, i) => [17 - i * 5.1, 27.6, 0.02 * (i % 2)] as const),
  ...Array.from({ length: 5 }, (_, i) => [-20.5 - i * 2.7, 8.5, Math.PI / 2] as const),
  [2, -53.6, 0.2], [-5.5, -53, 1.4], [11, -62, Math.PI / 2], [8, -62, Math.PI / 2],
];

export function buildGarden(town: Town): void {
  const { c, of, dark } = town, Y = STREET, rnd = seeded(5);
  const slabs = new Heap(), drive = new Heap(), grass = new Heap(), soil = new Heap(), hedge = new Heap(), wall = new Heap(), plain = new Heap(), metal = new Heap(), zinc = new Heap(), glass = new Heap();
  const pale = c(0xd6cfc0), grey = c(0xa9a8a4), brick = c(0xa9654f), dirt = c(0x6b5a45), green = c(0x7d9850), leaf = c(0xa7bd6e), white = c(0xf0efeb), stone = c(0xc9c6be), dim = c(0x55585e), steel = c(0xb5babf);
  /** A flat piece of ground with this outline, `h` above the street. */
  const patch = (to: Heap, line: readonly { x: number; z: number }[], h: number, col: number) => {
    const g = new THREE.ShapeGeometry(new THREE.Shape(line.map((p) => new THREE.Vector2(p.x, -p.z)))).rotateX(-Math.PI / 2);
    to.add(g, { y: Y + h, c: col });
  };
  const flat = (to: Heap, [x0, x1, z0, z1]: Rect, h: number, col: number) => to.box(x0, x1, Y - 0.2, Y + h, z0, z1, col);

  // The compound's ground: asphalt where cars go, slabs where people walk.
  drive.field(-68, 31.9, Y + 0.05, -61, 29.6, c(0x8b8c8e), 0.12, 6);
  flat(drive, DRIVE, 0.07, c(0x76787c));
  for (const z of [DRIVE[2], DRIVE[3]]) plain.box(DRIVE[0], 26, Y, Y + 0.18, z - 0.1, z + 0.1, c(0xd8d6cf));
  for (let i = 0; i < 9; i++) plain.box(-46 + i * 8, -43 + i * 8, Y + 0.07, Y + 0.085, 24.45, 24.55, c(0xe6e4dc));
  // The path: pale paving from the west end round the tower's curve, wide where the bed leaves room, to the driveway.
  const outer = [{ x: 31.6, z: -23 }, { x: 31.6, z: GARDEN.z0 }, { x: 24.4, z: GARDEN.z0 + 1.5 }, { x: 22.9, z: -9 }, { x: 22.7, z: 14 }, { x: 23.4, z: 20.1 }];
  patch(slabs, [outer[0]!, outer[1]!, outer[2]!, outer[3]!, outer[4]!, outer[5]!, { x: 8, z: 20.1 }, ...Array.from({ length: 13 }, (_, i) => offFront(6 + i * 0.65, 0.1)), { x: 14, z: 1.4 }, { x: 20.6, z: 1.6 }, { x: 20.6, z: -5.5 }, { x: 16.2, z: -5.5 }, { x: 14.6, z: -23 }], 0.12, pale);
  // The garden: earth and low planting, held by a kerb.
  const bed = [{ x: 31.4, z: GARDEN.z0 }, { x: 31.4, z: GARDEN.z1 }, { x: 23.7, z: GARDEN.z1 }, { x: 22.9, z: 14 }, { x: 23.1, z: -9 }, { x: 24.6, z: GARDEN.z0 + 1.5 }];
  patch(soil, bed, 0.17, dirt);
  for (let i = 0; i < bed.length; i++) { const a = bed[i]!, b = bed[(i + 1) % bed.length]!, l = Math.hypot(b.x - a.x, b.z - a.z); plain.add(new THREE.BoxGeometry(l + 0.1, 0.3, 0.16), { x: (a.x + b.x) / 2, y: Y + 0.12, z: (a.z + b.z) / 2, ry: Math.atan2(-(b.z - a.z), b.x - a.x), c: stone }); }
  patch(grass, [{ x: 31.2, z: -16.6 }, { x: 31.2, z: 19 }, { x: 28.9, z: 19 }, { x: 28.9, z: -16.6 }], 0.19, green);
  // Ground planting under the trees: tufts by the hundred, in drifts of a few greens.
  const tuft = new THREE.BufferGeometry(), tp: number[] = [], tn: number[] = [];
  for (let i = 0; i < 9; i++) { const a = i * 2.4, l = 0.3 + (i % 3) * 0.1, w = 0.05, x = Math.cos(a), z = Math.sin(a); tp.push(-z * w, 0, x * w, z * w, 0, -x * w, x * l, 0.38 + (i % 2) * 0.14, z * l); for (let k = 0; k < 3; k++) tn.push(x * 0.4, 0.9, z * 0.4); }
  tuft.setAttribute("position", new THREE.Float32BufferAttribute(tp, 3)); tuft.setAttribute("normal", new THREE.Float32BufferAttribute(tn, 3)); tuft.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(tp.length / 3 * 2), 2));
  const blade = of("plain").clone(); blade.side = THREE.DoubleSide; blade.onBeforeCompile = of("plain").onBeforeCompile; blade.customProgramCacheKey = of("plain").customProgramCacheKey;
  town.many(tuft, blade, 520, (o, i, k) => {
    const x = 23.6 + rnd() * 5.6, z = -14 + rnd() * 32.4, s = 0.8 + rnd() * 0.9;
    o.position.set(x, Y + 0.16, z); o.rotation.y = i; o.scale.set(s, s * (0.7 + rnd() * 0.5), s);
    const drift = Math.sin(z * 0.55) + Math.sin(x * 1.3 + 2); k.setHex(c(drift > 0.7 ? 0x9bb15a : drift < -0.6 ? 0x5d7f45 : 0x77964c));
  }, false);
  // The clipped bed along the tower's curve, and a smaller one across the path's bend.
  for (const [from, to, near, far, h] of [[8.6, 12.6, 3.1, 4.5, 0.95], [3.4, 7.6, 1.3, 2.3, 0.8]] as const) for (let i = 0; i < 10; i++) {
    const a = from + ((to - from) * i) / 10, b = from + ((to - from) * (i + 1)) / 10, m = offFront((a + b) / 2, (near + far) / 2), p = offFront(a, far), q = offFront(b, far);
    hedge.add(new THREE.BoxGeometry(Math.hypot(q.x - p.x, q.z - p.z) + 0.05, h, far - near), { x: m.x, y: Y + 0.1 + h / 2, z: m.z, ry: Math.atan2(-(q.z - p.z), q.x - p.x), c: leaf });
  }
  for (const [x0, x1, z0, z1, h] of [[23.1, 23.7, -8, 13, 0.7], [30.9, 31.3, -16.8, 19, 0.65], [-22, -20.6, -59.6, -47, 0.9], [-22, -20.6, -31, -18.5, 0.9]] as const) hedge.box(x0, x1, Y, Y + h, z0, z1, leaf, 0.55);
  // The round paved spot at the garden's west end: rings of stone round a drain.
  for (const [r, h, col] of [[3.05, 0.17, stone], [2.7, 0.19, c(0xe3ddd0)], [1.5, 0.2, c(0xc4b8a4)], [0.5, 0.21, stone]] as const) slabs.add(new THREE.CylinderGeometry(r, r, 0.08, 40), { x: 18.6, y: Y + h, z: -20.4, c: col });
  // The little white frame beside it, open over its planting.
  for (const x of [26.2, 30.2]) for (const z of [-22.6, -18.6]) wall.box(x - 0.12, x + 0.12, Y, Y + 2.7, z - 0.12, z + 0.12, white);
  wall.box(25.9, 30.5, Y + 2.7, Y + 2.95, -22.9, -22.4, white).box(25.9, 30.5, Y + 2.7, Y + 2.95, -18.8, -18.3, white).box(25.9, 26.4, Y + 2.7, Y + 2.95, -22.4, -18.8, white).box(30, 30.5, Y + 2.7, Y + 2.95, -22.4, -18.8, white);
  for (let i = 0; i < 6; i++) wall.box(26.6 + i * 0.62, 26.68 + i * 0.62, Y + 2.76, Y + 2.92, -22.4, -18.8, white);
  soil.box(26.9, 29.5, Y, Y + 0.35, -21.9, -19.3, dirt); hedge.box(27.1, 29.3, Y + 0.3, Y + 0.95, -21.7, -19.5, leaf, 0.6);
  // The strip of frames between the garden and the driveway, and the brick-red strip along the tower's side.
  slabs.box(12.6, 23.4, Y, Y + 0.2, 13.2, 15.6, grey);
  for (let i = 0; i < 6; i++) metal.box(13.4 + i * 1.9, 13.52 + i * 1.9, Y + 0.2, Y + 1.15, 13.3, 13.42, white).box(13.4 + i * 1.9, 13.52 + i * 1.9, Y + 0.2, Y + 1.15, 15.4, 15.52, white);
  for (const z of [13.36, 15.46]) for (const y of [0.65, 1.1]) metal.box(13.4, 23, Y + y, Y + y + 0.07, z - 0.04, z + 0.04, white);
  slabs.box(-9.5, 6.4, Y, Y + 0.42, 10.6, 15.4, brick);
  for (const [x0, x1, z0, z1] of [[-9.7, 6.6, 15.3, 15.6], [-9.7, 6.6, 10.4, 10.7], [6.4, 6.7, 10.4, 15.6], [-9.8, -9.5, 10.4, 15.6]] as const) wall.box(x0, x1, Y, Y + 0.75, z0, z1, white, 0.75);

  // Along the road: striped bollards, and the wall that closes the lot west of the white-roofed house.
  town.many(new THREE.CylinderGeometry(0.11, 0.13, 0.75, 8).translate(0, 0.37, 0), of("plain"), 26, (o, i, k) => { o.position.set(31.75, Y, -21.8 + i * 1.62); k.setHex(c(0xf1efe9)); });
  town.many(new THREE.CylinderGeometry(0.118, 0.122, 0.2, 8, 1, true).translate(0, 0.46, 0), of("plain"), 26, (o, i, k) => { o.position.set(31.75, Y, -21.8 + i * 1.62); k.setHex(c(0x23252b)); }, false);
  wall.box(31.4, 31.7, Y, Y + 1.7, -61, -40.6, c(0xdcd6c8), 0.6).box(-10, 31.4, Y, Y + 2.2, -61.2, -60.9, c(0xd9d3c6), 0.6);
  for (let i = 0; i < 9; i++) wall.box(31.35, 31.75, Y, Y + 2, -60.8 + i * 2.5, -60.4 + i * 2.5, white, 0.7);
  
  // The white-roofed house west of the garden: two low roofs of metal sheet, walls, a dark shop front on the road side.
  const shed = ([x0, x1, z0, z1]: Rect, h: number, roof: number, body = white) => {
    const m = (x0 + x1) / 2, w = (x1 - x0) / 2 + 0.7, lean = 0.11;
    wall.box(x0, x1, Y, Y + h, z0, z1, body, 0.72);
    for (const sd of [-1, 1]) zinc.add(new THREE.BoxGeometry(w / Math.cos(lean), 0.09, z1 - z0 + 1.2), { x: m + (sd * w) / 2, y: Y + h + 0.1 + (w * Math.tan(lean)) / 2, z: (z0 + z1) / 2, rz: -sd * lean, c: roof });
    for (const z of [z0, z1]) wall.add(new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4), { x: m, y: Y + h + 0.3, z: z + (z === z0 ? 0.1 : -0.1), sx: (x1 - x0) / Math.SQRT2, sy: w * Math.tan(lean) + 0.1, sz: 0.05, c: body });
  };
  const { whiteHouse, westShed, redHouse, mosque, tent } = LOW;
  shed([whiteHouse.at[0] + 3, whiteHouse.at[1], whiteHouse.at[2], whiteHouse.at[3]], whiteHouse.h, c(0xf1f2f2)); shed([whiteHouse.at[0] - 2.4, whiteHouse.at[0] + 3.4, whiteHouse.at[2], -30.4], 3.8, c(0xe9ebeb));
  shed(westShed.at, westShed.h, c(0xc9cdce));
  glass.box(whiteHouse.at[1], whiteHouse.at[1] + 0.05, Y + 0.5, Y + 2.7, -38.6, -25, dark ? 0x39424c : 0x4d5f6b); for (let i = 0; i < 6; i++) plain.box(whiteHouse.at[1], whiteHouse.at[1] + 0.1, Y + 0.3, Y + 2.8, -38.7 + i * 2.72, -38.55 + i * 2.72, white);

  // The gate at the road: a white flat roof over both lanes, its posts, the guards' booth between them and the barriers.
  wall.box(26.6, 30.4, Y + 4.7, Y + 5.25, 19.8, 29.4, white); plain.box(26.5, 30.5, Y + 5.25, Y + 5.36, 19.7, 29.5, c(0xd4d6d6));
  for (const x of [27, 30]) for (const z of [20, 29.2]) metal.box(x - 0.14, x + 0.14, Y, Y + 4.7, z - 0.14, z + 0.14, steel);
  wall.box(27.3, 29.7, Y, Y + 0.95, 23.6, 25.4, white, 0.8).box(27.2, 29.8, Y + 2.5, Y + 2.72, 23.4, 25.6, white); glass.box(27.35, 29.65, Y + 0.95, Y + 2.5, 23.65, 25.35, dark ? 0x4a4436 : 0x3b4c55);
  for (const x of [27.35, 29.55]) for (const z of [23.6, 25.3]) metal.box(x, x + 0.1, Y + 0.95, Y + 2.5, z, z + 0.1, dim);
  for (const [z, sd] of [[23.2, -1], [25.8, 1]] as const) { metal.box(28.3, 28.6, Y, Y + 1.1, z - 0.15, z + 0.15, c(0xd9a21f)); for (let i = 0; i < 6; i++) plain.box(28.42, 28.5, Y + 0.92, Y + 1.02, Math.min(z + sd * i * 0.5, z + sd * (i + 1) * 0.5), Math.max(z + sd * i * 0.5, z + sd * (i + 1) * 0.5), i % 2 ? c(0xc23b2e) : white); }
  // The second roof over the driveway's south end, and the white tent beside the Trans building.
  wall.box(-61, -57.4, Y + 4.2, Y + 4.6, 19.8, 29.2, white); for (const x of [-60.6, -57.8]) for (const z of [20, 29]) metal.box(x - 0.12, x + 0.12, Y, Y + 4.2, z - 0.12, z + 0.12, steel);
  wall.box(tent.at[0], tent.at[1], Y, Y + tent.h, tent.at[2], tent.at[3], white, 0.85); plain.box(tent.at[0] - 0.3, tent.at[1] + 0.3, Y + tent.h, Y + tent.h + 0.18, tent.at[2] - 0.3, tent.at[3] + 0.3, c(0xf6f6f3));

  // The forecourt before the Trans building: red paving round a planter in the turning circle.
  slabs.add(new THREE.CylinderGeometry(8.6, 8.6, 0.1, 48), { x: -10, y: Y + 0.05, z: -37.5, c: brick });
  drive.add(new THREE.RingGeometry(3.6, 7.2, 48, 1).rotateX(-Math.PI / 2), { x: -10, y: Y + 0.115, z: -37.5, c: c(0x8b8c8e) });
  wall.add(new THREE.CylinderGeometry(3.2, 3.3, 0.6, 40), { x: -10, y: Y + 0.3, z: -37.5, c: stone }); hedge.add(new THREE.SphereGeometry(2.9, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2), { x: -10, y: Y + 0.5, z: -37.5, sy: 0.42, c: leaf });

  // The red-tiled house: two hipped roofs across each other. The mosque: a cream block with arches, a terrace and a blue dome.
  const tiles = new Heap(), red = c(0xb8473a, 0x2c1512);
  {
    const [x0, x1, z0, z1] = redHouse.at, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    for (const [a0, a1, b0, b1] of [[x0, x1, mz - 3.6, mz + 3.6], [mx - 3.4, mx + 3.4, z0, z1]] as const) { wall.box(a0, a1, Y, Y + redHouse.h, b0, b1, c(0xe9e0d2), 0.7); hipped(tiles, [a0 - 0.8, a1 + 0.8, b0 - 0.8, b1 + 0.8], Y + redHouse.h, 2.6, red); }
  }
  {
    const [x0, x1, z0, z1] = mosque.at, h = mosque.h, cream = c(0xeae0ca), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    wall.box(x0, x1, Y, Y + h, z0, z1, cream, 0.75); slabs.box(x0 + 0.3, x1 - 0.3, Y + h, Y + h + 0.06, z0 + 0.3, z1 - 0.3, c(0xefe6d2));
    for (const [a0, a1, b0, b1] of [[x0, x1, z0, z0 + 0.3], [x0, x1, z1 - 0.3, z1], [x0, x0 + 0.3, z0, z1], [x1 - 0.3, x1, z0, z1]] as const) wall.box(a0, a1, Y + h, Y + h + 0.85, b0, b1, cream);
    const arch = new THREE.Shape(); arch.moveTo(-0.9, 0); arch.lineTo(-0.9, 2.2); arch.quadraticCurveTo(-0.85, 3, 0, 3.7); arch.quadraticCurveTo(0.85, 3, 0.9, 2.2); arch.lineTo(0.9, 0);
    const pane = () => new THREE.ShapeGeometry(arch, 6), ink = dark ? 0x6a5630 : 0x39505a;
    for (let i = 0; i < 7; i++) glass.add(pane(), { x: x0 + 1.8 + i * 2.73, y: Y + 0.3, z: z1 + 0.03, c: ink });
    for (let i = 0; i < 8; i++) glass.add(pane(), { x: x1 + 0.03, y: Y + 0.3, z: z0 + 2 + i * 2.93, ry: Math.PI / 2, c: ink });
    wall.add(new THREE.CylinderGeometry(4.9, 5.1, 1.7, 32), { x: mx, y: Y + h + 0.85, z: mz, c: cream });
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; glass.add(new THREE.BoxGeometry(0.7, 1, 0.1), { x: mx + Math.cos(a) * 5.02, y: Y + h + 0.95, z: mz + Math.sin(a) * 5.02, ry: Math.PI / 2 - a, c: ink }); }
  }
  tiles.into(town.root, of("tiles"));
  const dome = town.mesh(new THREE.SphereGeometry(4.8, 40, 18, 0, Math.PI * 2, 0, Math.PI / 2), of("metal"), (mosque.at[0] + mosque.at[1]) / 2, Y + mosque.h + 1.7, (mosque.at[2] + mosque.at[3]) / 2);
  { const p = dome.geometry.getAttribute("position"), k = dome.geometry.getAttribute("color"), col = new THREE.Color(); for (let i = 0; i < p.count; i++) { const rib = Math.abs(((Math.atan2(p.getZ(i), p.getX(i)) / Math.PI) * 10) % 1); col.setHex(c(0x2b57a8, 0x14264c)).multiplyScalar(rib < 0.12 ? 0.72 : 1); k.setXYZ(i, col.r, col.g, col.b); } }
  dome.scale.y = 1.12;
  metal.add(new THREE.CylinderGeometry(0.05, 0.12, 1.5, 6), { x: dome.position.x, y: Y + mosque.h + 7.7, z: dome.position.z, c: c(0xd8c27a) });

  for (const [i, [x, z, turn]] of PARKING.entries()) parked(plain, glass, x, z, turn, dark ? ([0x3a3c40, 0x0b1228, 0x0c0d10] as const)[i % 3]! : CAR_PAINT[(i * 7 + 3) % CAR_PAINT.length]!, dark);
  // The motorbikes' rows at the driveway's far side, by the dozen.
  town.many(bike(), of("plain"), 96, (o, i, k) => { o.position.set(-30 - (i % 24) * 0.92, Y + 0.07, 24.6 + Math.floor(i / 24) * 1.2 - (i % 2) * 0.05); o.rotation.y = Math.PI / 2 + 0.12; k.setHex(c([0x24262c, 0x8c2f2f, 0x2f4f8a, 0x3a3d44, 0xc9ccd0][(i * 7) % 5]!)); });

  for (const [h, m] of [[slabs, "slabs"], [drive, "drive"], [grass, "grass"], [soil, "soil"], [hedge, "hedge"], [wall, "plaster"], [plain, "plain"], [metal, "metal"], [zinc, "zinc"]] as const) h.into(town.root, of(m), m !== "slabs" && m !== "drive" && m !== "grass" && m !== "soil");
  const panes = of("metal").clone(); panes.onBeforeCompile = of("metal").onBeforeCompile; panes.customProgramCacheKey = of("metal").customProgramCacheKey; panes.setValues({ roughness: 0.12, metalness: 0.3 });
  glass.into(town.root, panes);
  if (dark) {
    // The compound at night: lamps on short posts along the path, and the light of the gate's roof.
    const lamps = Array.from({ length: 9 }, (_, i) => [22.9, -14 + i * 3.8] as const);
    town.many(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6).translate(0, 0.45, 0), of("metal"), lamps.length, (o, i, k) => { o.position.set(lamps[i]![0], Y, lamps[i]![1]); k.setHex(dim); });
    town.many(new THREE.SphereGeometry(0.13, 10, 8), town.glow(0xffd9a0, 3), lamps.length, (o, i) => o.position.set(lamps[i]![0], Y + 0.98, lamps[i]![1]), false);
    town.mesh(new THREE.BoxGeometry(2.6, 0.05, 9), town.glow(0xffe9c8, 2), 28.5, Y + 4.68, 24.5).castShadow = false;
    pools(town, [...lamps.map(([x, z]) => [x, z, 2.6] as const), [28.5, 24.5, 7]]);
  }
}

/** A hipped roof over a footprint: four slopes up to a ridge along its longer side, tiles laid across each slope. */
export function hipped(to: Heap, [x0, x1, z0, z1]: Rect, y: number, h: number, c: number): void {
  const w = x1 - x0, d = z1 - z0, along = w >= d, run = Math.min(w, d) / 2, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, slope = Math.hypot(run, h);
  const a = along ? [x0 + run, mz] as const : [mx, z0 + run] as const, b = along ? [x1 - run, mz] as const : [mx, z1 - run] as const;
  const face = (p: readonly (readonly [number, number, number])[], out: readonly [number, number]) => {
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], n = [out[0] * h, run, out[1] * h] as const, l = Math.hypot(...n);
    for (const i of p.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) { const q = p[i]!; pos.push(...q); nor.push(n[0] / l, n[1] / l, n[2] / l); uv.push(out[0] ? q[2] : q[0], ((q[1] - y) / h) * slope); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    to.add(g, { c });
  };
  const A = [a[0], y + h, a[1]] as const, B = [b[0], y + h, b[1]] as const, sw = [x0, y, z1] as const, se = [x1, y, z1] as const, ne = [x1, y, z0] as const, nw = [x0, y, z0] as const;
  if (along) { face([sw, se, B, A], [0, 1]); face([ne, nw, A, B], [0, -1]); face([nw, sw, A], [-1, 0]); face([se, ne, B], [1, 0]); }
  else { face([se, ne, A, B], [1, 0]); face([nw, sw, B, A], [-1, 0]); face([sw, se, B], [0, 1]); face([ne, nw, A], [0, -1]); }
}

const bike = (): THREE.BufferGeometry => new Heap().add(new THREE.CylinderGeometry(0.27, 0.27, 0.1, 9).rotateX(Math.PI / 2), { x: -0.6, y: 0.27, c: 0x303030 }).add(new THREE.CylinderGeometry(0.27, 0.27, 0.1, 9).rotateX(Math.PI / 2), { x: 0.6, y: 0.27, c: 0x303030 })
  .add(new THREE.BoxGeometry(0.8, 0.34, 0.2), { x: -0.1, y: 0.52 }).add(new THREE.BoxGeometry(0.7, 0.1, 0.24), { x: -0.28, y: 0.76, c: 0x303030 }).add(new THREE.BoxGeometry(0.16, 0.6, 0.12), { x: 0.48, y: 0.7, rz: 0.35 }).add(new THREE.BoxGeometry(0.05, 0.05, 0.6), { x: 0.38, y: 1, c: 0x404040 }).geometry();

/** Light on the ground under a lamp, painted: no lamp outside is a real one. */
export function pools(town: Town, at: readonly (readonly [x: number, z: number, r: number])[], c = 0xffc27a): void {
  const g = new THREE.RingGeometry(0, 1, 28, 7).rotateX(-Math.PI / 2), at0 = g.getAttribute("position"), k = Float32Array.from({ length: at0.count * 3 }, (_, i) => { const j = Math.floor(i / 3); return Math.max(0, 1 - Math.hypot(at0.getX(j), at0.getZ(j))) ** 2; });
  g.setAttribute("color", new THREE.BufferAttribute(k, 3));
  town.many(g, new THREE.MeshBasicMaterial({ color: c, vertexColors: true, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }), at.length, (o, i) => { const [x, z, r] = at[i]!; o.position.set(x, STREET + 0.26, z); o.scale.setScalar(r); }, false);
}
