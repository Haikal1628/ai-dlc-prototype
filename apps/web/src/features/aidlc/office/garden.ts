import * as THREE from "three";
import { frontZ } from "../office-layout";
import { blob, pad, rim, round, soft, softBox, sweep } from "./clay-city";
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

const CAR_PAINT = [0xffffff, 0x5f8fe8, 0x4a5163, 0xffffff, 0xd3dce3, 0xf26a5c, 0xffc94f, 0x5f8fe8] as const;
/** A parked car seen from outside: a plump body, a cabin of glass under a round roof, fat wheels. */
function parked(paint: Heap, glass: Heap, x: number, z: number, turn: number, c: number, town: Town): void {
  const at = { x, y: STREET + 0.1, z, ry: turn };
  paint.add(pad(4.1, 0.72, 1.85, 0.6, 0.3).translate(0, 0.28, 0), { ...at, c }).add(pad(1.75, 0.2, 1.4, 0.4, 0.09).translate(-0.3, 1.42, 0), { ...at, c });
  glass.add(softBox(2.3, 0.62, 1.55, 0.2, 0.78).translate(-0.3, 1.2, 0), { ...at, c: town.c(0x5b7286, 0x3c4a66) });
  for (const u of [-1.25, 1.25]) for (const sd of [-1, 1]) paint.add(new THREE.CapsuleGeometry(0.27, 0.1, 3, 12).rotateX(Math.PI / 2).scale(1.3, 1.3, 1).translate(u, 0.35, sd * 0.78), { ...at, c: town.c(0x3a3f4c) });
}
/** Where cars stand: along the driveway, on the yard south of the tower and by the red-roofed house. */
export const PARKING: readonly (readonly [x: number, z: number, turn: number])[] = [
  ...Array.from({ length: 9 }, (_, i) => [3 - i * 2.75, 17.9, Math.PI / 2 + 0.14] as const),
  ...Array.from({ length: 6 }, (_, i) => [17 - i * 5.1, 27.6, 0.02 * (i % 2)] as const),
  ...Array.from({ length: 5 }, (_, i) => [-20.5 - i * 2.7, 8.5, Math.PI / 2] as const),
  [2, -53.6, 0.2], [-5.5, -53, 1.4], [11, -62, Math.PI / 2], [8, -62, Math.PI / 2],
];

/** Where the garden's lamps stand: along its path, by the gate, on the yard. */
export const LAMPS: readonly (readonly [x: number, z: number])[] = [...Array.from({ length: 7 }, (_, i) => [22.45, -13.6 + i * 5] as const), [18.6, -16.6], [30.9, 20.2], [12, 17], [-1.4, 17], [-15, 17], [-3, -30], [-17, -30]];

export function buildGarden(town: Town): void {
  const { c, clay, glaze, many, dark } = town, Y = STREET, ground = new Heap(), body = new Heap(), glass = new Heap();
  const pale = c(0xf7e6cb), road = c(0xa9b0bf), brick = c(0xe58a6c), dirt = c(0xc99568), lawn = c(0xa5da72), leaf = c(0x7cc862), white = c(0xffffff), stone = c(0xeadfce), pane = c(0x7cc0dc, 0x8f7a58), steel = c(0xd5dde4), yellow = c(0xffc53d);
  /** A flat piece of ground with this outline, `h` above the street. */
  const patch = (line: readonly { x: number; z: number }[], h: number, col: number) => ground.add(new THREE.ShapeGeometry(new THREE.Shape(line.map((p) => new THREE.Vector2(p.x, -p.z)))).rotateX(-Math.PI / 2), { y: Y + h, c: col });
  /** A slab with round corners standing `y` above the street. */
  const slab = ([x0, x1, z0, z1]: Rect, y: number, h: number, col: number, r = 0.5) => body.add(pad(x1 - x0, h, z1 - z0, r), { x: (x0 + x1) / 2, y: Y + y, z: (z0 + z1) / 2, c: col });
  const hedge = (x0: number, x1: number, z0: number, z1: number, h: number, y = 0) => slab([x0, x1, z0, z1], y, h, leaf, Math.min(x1 - x0, z1 - z0) * 0.48);

  // The compound's ground: asphalt where cars go, pale paving where people walk.
  ground.floor(-68, 31.9, Y + 0.05, -61, 29.6, c(0xc3c8d2)).floor(DRIVE[0], DRIVE[1], Y + 0.09, DRIVE[2], DRIVE[3], road);
  for (const z of [DRIVE[2], DRIVE[3]]) body.box(DRIVE[0], 26, Y - 0.1, Y + 0.24, z - 0.16, z + 0.16, white);
  for (let i = 0; i < 9; i++) ground.floor(-46 + i * 8, -43 + i * 8, Y + 0.12, 24.36, 24.64, white);
  // The path: from the west end round the tower's curve, wide where the bed leaves room, to the driveway.
  patch([{ x: 31.6, z: -23 }, { x: 31.6, z: GARDEN.z0 }, { x: 24.4, z: GARDEN.z0 + 1.5 }, { x: 22.9, z: -9 }, { x: 22.7, z: 14 }, { x: 23.4, z: 20.1 }, { x: 8, z: 20.1 }, ...Array.from({ length: 13 }, (_, i) => offFront(6 + i * 0.65, 0.1)), { x: 14, z: 1.4 }, { x: 20.6, z: 1.6 }, { x: 20.6, z: -5.5 }, { x: 16.2, z: -5.5 }, { x: 14.6, z: -23 }], 0.14, pale);
  // The garden: earth and low planting inside a fat kerb, lawn along the road.
  const bed = [{ x: 31.4, z: GARDEN.z0 }, { x: 31.4, z: GARDEN.z1 }, { x: 23.7, z: GARDEN.z1 }, { x: 22.9, z: 14 }, { x: 23.1, z: -9 }, { x: 24.6, z: GARDEN.z0 + 1.5 }];
  patch(bed, 0.17, dirt); patch([{ x: 31.2, z: -16.6 }, { x: 31.2, z: 19 }, { x: 28.6, z: 19 }, { x: 28.6, z: -16.6 }], 0.2, lawn);
  for (let i = 0; i < bed.length; i++) { const a = bed[i]!, b = bed[(i + 1) % bed.length]!, l = Math.hypot(b.x - a.x, b.z - a.z); body.add(new THREE.CapsuleGeometry(0.2, l, 3, 10).rotateZ(Math.PI / 2), { x: (a.x + b.x) / 2, y: Y + 0.17, z: (a.z + b.z) / 2, ry: Math.atan2(-(b.z - a.z), b.x - a.x), c: stone }); }
  // Ground planting under the trees: low cushions in drifts of three greens.
  const rnd = seeded(5);
  many(blob([[0, 0.1, 0, 0.7], [0.35, 0, 0.1, 0.55], [-0.3, 0.05, 0.25, 0.5]], 2).scale(0.55, 0.45, 0.55), clay, 110, (o, i, k) => {
    const x = 23.8 + rnd() * 4.6, z = -13.8 + rnd() * 32, s = 0.9 + rnd() * 0.7, drift = Math.sin(z * 0.55) + Math.sin(x * 1.3 + 2);
    o.position.set(x, Y + 0.2, z); o.rotation.y = i; o.scale.setScalar(s); k.setHex(c(drift > 0.7 ? 0xb9e36f : drift < -0.6 ? 0x57b068 : 0x86cf6a));
  }, false);
  // The clipped bed along the tower's curve, and a smaller one across the path's bend: one bent roll each.
  for (const [from, to, near, far, h] of [[8.6, 12.6, 3.1, 4.5, 0.95], [3.4, 7.6, 1.3, 2.3, 0.8]] as const) for (let i = 0; i < 5; i++) {
    const a = from + ((to - from) * i) / 5, b = from + ((to - from) * (i + 1)) / 5, m = offFront((a + b) / 2, (near + far) / 2), p = offFront(a, far), q = offFront(b, far), d = far - near;
    body.add(pad(Math.hypot(q.x - p.x, q.z - p.z) + d * 0.7, h, d, d * 0.48), { x: m.x, y: Y + 0.1, z: m.z, ry: Math.atan2(-(q.z - p.z), q.x - p.x), c: leaf });
  }
  for (const [x0, x1, z0, z1, h] of [[23.1, 23.8, -8, 13, 0.7], [30.8, 31.35, -16.8, 19, 0.65], [-22, -20.6, -59.6, -47, 0.9], [-22, -20.6, -31, -18.5, 0.9]] as const) hedge(x0, x1, z0, z1, h);
  // The round paved spot at the garden's west end: rings of stone.
  for (const [r, h, col] of [[3.05, 0.18, stone], [2.6, 0.22, c(0xfff5e4)], [1.4, 0.26, brick]] as const) body.add(new THREE.CylinderGeometry(r, r, 0.12, 40), { x: 18.6, y: Y + h, z: -20.4, c: col });
  // The little white frame beside it, open over its planting.
  for (const x of [26.2, 30.2]) for (const z of [-22.6, -18.6]) body.add(new THREE.CapsuleGeometry(0.2, 2.5, 3, 10), { x, y: Y + 1.35, z, c: white });
  body.add(sweep(round(25.9, 30.5, -22.9, -18.3, 0.5), rim(2.55, 0.5, 0.5)), { y: Y, c: white });
  for (let i = 0; i < 3; i++) body.box(27.1 + i * 1.1 - 0.12, 27.1 + i * 1.1 + 0.12, Y + 2.65, Y + 2.95, -22.6, -18.6, white);
  slab([26.9, 29.5, -21.9, -19.3], 0, 0.45, dirt); hedge(27.1, 29.3, -21.7, -19.5, 0.7, 0.35);
  // The strip of frames between the garden and the driveway, and the brick-red strip along the tower's side.
  slab([12.6, 23.2, 13.2, 15.6], 0, 0.3, stone);
  for (const z of [13.4, 15.4]) { for (let i = 0; i < 4; i++) body.add(new THREE.CapsuleGeometry(0.16, 0.8, 3, 10), { x: 13.5 + i * 3.1, y: Y + 0.75, z, c: white }); body.add(new THREE.CapsuleGeometry(0.17, 9.3, 3, 10).rotateZ(Math.PI / 2), { x: 18.15, y: Y + 1.2, z, c: white }); }
  slab([-9.5, 6.4, 10.6, 15.4], 0, 0.5, brick); body.add(sweep(round(-9.8, 6.7, 10.3, 15.7, 0.7), rim(0, 0.8, 0.45)), { y: Y, c: white });

  // Along the road: striped bollards, and the wall that closes the lot west of the white-roofed house.
  many(new THREE.CapsuleGeometry(0.17, 0.5, 4, 10), clay, 20, (o, i, k) => { o.position.set(31.75, Y + 0.42, -21.8 + i * 2.13); k.setHex(white); });
  many(new THREE.CylinderGeometry(0.185, 0.185, 0.2, 10, 1, true), clay, 20, (o, i, k) => { o.position.set(31.75, Y + 0.48, -21.8 + i * 2.13); k.setHex(c(0xf26a5c)); }, false);
  body.box(31.3, 31.75, Y, Y + 1.8, -61, -40.6, c(0xffe9c9), 0.2).box(-10, 31.4, Y, Y + 2.2, -61.3, -60.85, c(0xffe9c9), 0.2);
  for (let i = 0; i < 5; i++) body.box(31.2, 31.85, Y, Y + 2.2, -60.9 + i * 5, -60.2 + i * 5, white, 0.2);

  // The white-roofed house west of the garden: low plump walls under thick roofs in two slopes, a shop front on the road side.
  const shed = ([x0, x1, z0, z1]: Rect, h: number, roof: number) => {
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2, a = (x1 - x0) / 2 + 0.7, b = (z1 - z0) / 2 + 0.7;
    body.box(x0, x1, Y, Y + h, z0, z1, white, 0.3).add(soft([[-a, 0, b], [a, 0, b], [a, 0.35, b], [0, 1.3, b], [-a, 0.35, b], [-a, 0, -b], [a, 0, -b], [a, 0.35, -b], [0, 1.3, -b], [-a, 0.35, -b]], [[0, 1, 2, 3, 4], [6, 5, 9, 8, 7], [1, 6, 7, 2], [5, 0, 4, 9], [2, 7, 8, 3], [3, 8, 9, 4], [5, 6, 1, 0]], 0.13), { x, y: Y + h - 0.1, z, c: roof });
  };
  const { whiteHouse, westShed, redHouse, mosque, tent } = LOW;
  shed([whiteHouse.at[0] + 3, whiteHouse.at[1], whiteHouse.at[2], whiteHouse.at[3]], whiteHouse.h, c(0xeef5fa)); shed([whiteHouse.at[0] - 2.4, whiteHouse.at[0] + 3.4, whiteHouse.at[2], -30.4], 3.8, c(0xe2edf4)); shed(westShed.at, westShed.h, c(0xc9dbe6));
  for (let i = 0; i < 4; i++) glass.box(whiteHouse.at[1] - 0.1, whiteHouse.at[1] + 0.12, Y + 0.5, Y + 2.9, -38.8 + i * 3.6, -35.8 + i * 3.6, pane, 0.1);

  // The gate at the road: a white flat roof over both lanes on fat posts, the guards' booth between them and the barriers.
  slab([26.5, 30.5, 19.7, 29.5], 4.6, 0.75, white, 0.8);
  for (const x of [27.2, 29.8]) for (const z of [20.4, 28.8]) body.add(new THREE.CylinderGeometry(0.24, 0.28, 4.8, 12), { x, y: Y + 2.4, z, c: steel });
  slab([27.3, 29.7, 23.6, 25.4], 0, 1, white, 0.4); slab([27.1, 29.9, 23.4, 25.6], 2.45, 0.4, yellow, 0.45); glass.add(pad(2.2, 1.6, 1.6, 0.35, 0.05), { x: 28.5, y: Y + 0.95, z: 24.5, c: pane });
  for (const [z, sd] of [[23, -1], [26, 1]] as const) { body.box(28.15, 28.65, Y, Y + 1.15, z - 0.25, z + 0.25, yellow); for (let i = 0; i < 4; i++) body.box(28.32, 28.52, Y + 0.85, Y + 1.05, Math.min(z + sd * i * 0.65, z + sd * (i + 1) * 0.65), Math.max(z + sd * i * 0.65, z + sd * (i + 1) * 0.65), i % 2 ? white : c(0xf26a5c), 0.05); }
  // The second roof over the driveway's south end, and the white tent beside the Trans building.
  slab([-61, -57.4, 19.8, 29.2], 4.1, 0.65, white, 0.7); for (const x of [-60.4, -58]) for (const z of [20.5, 28.5]) body.add(new THREE.CylinderGeometry(0.22, 0.26, 4.2, 10), { x, y: Y + 2.1, z, c: steel });
  { const [x0, x1, z0, z1] = tent.at; body.box(x0, x1, Y, Y + tent.h, z0, z1, white, 0.5).add(softBox(x1 - x0 + 0.8, 1.6, z1 - z0 + 0.8, 0.4, 0.55), { x: (x0 + x1) / 2, y: Y + tent.h + 0.6, z: (z0 + z1) / 2, c: c(0xf4fafd) }); }

  // The forecourt before the Trans building: red paving round a planter in the turning circle.
  for (const [r, h, col] of [[8.6, 0.09, brick], [7.2, 0.13, road], [3.6, 0.17, brick]] as const) ground.add(new THREE.CircleGeometry(r, 48).rotateX(-Math.PI / 2), { x: -10, y: Y + h, z: -37.5, c: col });
  body.add(sweep(round(-13.2, -6.8, -40.7, -34.3, 3.2, 10), rim(0, 0.75, 0.5)), { y: Y, c: stone }).add(blob([[0, 0, 0, 0.9], [0.3, 0.1, 0.1, 0.8], [-0.3, 0.05, -0.2, 0.75]], 5).scale(2.7, 1.5, 2.7), { x: -10, y: Y + 0.4, z: -37.5, c: leaf });

  // The red-tiled house: two hipped roofs across each other. The mosque: a cream block with arches, a terrace and a blue dome.
  {
    const [x0, x1, z0, z1] = redHouse.at, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    for (const [a0, a1, b0, b1] of [[x0, x1, mz - 3.6, mz + 3.6], [mx - 3.4, mx + 3.4, z0, z1]] as const) { body.box(a0, a1, Y, Y + redHouse.h, b0, b1, c(0xfff0d8), 0.3); hipped(body, [a0 - 0.9, a1 + 0.9, b0 - 0.9, b1 + 0.9], Y + redHouse.h - 0.3, 3, c(0xee6a52)); }
  }
  {
    const [x0, x1, z0, z1] = mosque.at, h = mosque.h, cream = c(0xfff0d0), blue = c(0x4f86e8), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    body.box(x0, x1, Y, Y + h, z0, z1, cream, 0.4).add(sweep(round(x0 - 0.1, x1 + 0.1, z0 - 0.1, z1 + 0.1, 0.9), rim(-0.4, 1.4, 0.7)), { y: Y + h, c: cream });
    const arch = new THREE.Shape(); arch.moveTo(-0.95, 0); arch.lineTo(-0.95, 2); arch.quadraticCurveTo(-0.9, 2.9, 0, 3.6); arch.quadraticCurveTo(0.9, 2.9, 0.95, 2); arch.lineTo(0.95, 0);
    const door = () => new THREE.ExtrudeGeometry(arch, { depth: 0.12, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.06, bevelSegments: 2, curveSegments: 6 });
    for (let i = 0; i < 6; i++) glass.add(door(), { x: x0 + 2.3 + i * 3.08, y: Y + 0.4, z: z1, c: pane });
    for (let i = 0; i < 7; i++) glass.add(door(), { x: x1, y: Y + 0.4, z: z0 + 2.3 + i * 3.3, ry: Math.PI / 2, c: pane });
    body.add(new THREE.CylinderGeometry(4.9, 5.1, 1.7, 36), { x: mx, y: Y + h + 0.85, z: mz, c: cream }).add(new THREE.TorusGeometry(4.95, 0.35, 8, 40).rotateX(Math.PI / 2), { x: mx, y: Y + h + 1.75, z: mz, c: white });
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; glass.add(softBox(0.9, 0.95, 0.3, 0.1), { x: mx + Math.cos(a) * 4.98, y: Y + h + 0.85, z: mz + Math.sin(a) * 4.98, ry: Math.PI / 2 - a, c: pane }); }
    body.add(new THREE.SphereGeometry(4.75, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2), { x: mx, y: Y + h + 1.8, z: mz, sy: 1.14, c: blue }).add(new THREE.SphereGeometry(0.42, 14, 10), { x: mx, y: Y + h + 7.6, z: mz, c: yellow }).add(new THREE.CapsuleGeometry(0.16, 1, 3, 8), { x: mx, y: Y + h + 8.3, z: mz, c: yellow });
  }

  for (const [i, [x, z, turn]] of PARKING.entries()) parked(body, glass, x, z, turn, c(CAR_PAINT[(i * 5 + 3) % CAR_PAINT.length]!), town);
  // The motorbikes' rows at the driveway's far side.
  many(bike(), clay, 52, (o, i, k) => { o.position.set(-30 - (i % 26) * 0.92, Y + 0.09, 24.9 + Math.floor(i / 26) * 1.9); o.rotation.y = Math.PI / 2 + 0.12; k.setHex(c([0x5f8fe8, 0xf26a5c, 0x63bd8f, 0xffc94f, 0xffffff][(i * 7) % 5]!)); });

  // Lamps on short posts: round heads, warm at night.
  many(new THREE.CapsuleGeometry(0.13, 1.2, 3, 8), clay, LAMPS.length, (o, i, k) => { o.position.set(LAMPS[i]![0], Y + 0.75, LAMPS[i]![1]); k.setHex(c(0x5f6b80)); });
  many(new THREE.SphereGeometry(0.3, 14, 10), town.glow(dark ? 0xffd28a : 0xfff3d6, 1.5), LAMPS.length, (o, i) => o.position.set(LAMPS[i]![0], Y + 1.65, LAMPS[i]![1]), false);
  if (dark) pools(town, LAMPS.map(([x, z]) => [x, z, 4.2] as const));
  ground.into(town.root, clay, false); body.into(town.root, clay); glass.into(town.root, glaze);
}

/** A hipped roof over a footprint: four plump slopes up to a ridge along its longer side. */
export function hipped(to: Heap, [x0, x1, z0, z1]: Rect, y: number, h: number, c: number): void {
  const w = x1 - x0, d = z1 - z0, a = Math.max(w, d) / 2, b = Math.min(w, d) / 2, e = Math.max(0.3, a - b), k = 0.35;
  to.add(soft([[-a, 0, b], [a, 0, b], [a, k, b], [-a, k, b], [-a, 0, -b], [a, 0, -b], [a, k, -b], [-a, k, -b], [-e, h, 0], [e, h, 0]], [[0, 1, 2, 3], [5, 4, 7, 6], [1, 5, 6, 2], [4, 0, 3, 7], [3, 2, 9, 8], [6, 7, 8, 9], [2, 6, 9], [7, 3, 8], [4, 5, 1, 0]], 0.14), { x: (x0 + x1) / 2, y, z: (z0 + z1) / 2, ry: w >= d ? 0 : Math.PI / 2, c });
}

const bike = (): THREE.BufferGeometry => {
  const h = new Heap();
  for (const x of [-0.6, 0.6]) h.add(new THREE.TorusGeometry(0.22, 0.11, 6, 12), { x, y: 0.33, c: 0x4a4f5c });
  return h.box(-0.65, 0.35, 0.4, 0.82, -0.17, 0.17, undefined, 0.12).box(-0.7, 0.05, 0.78, 0.95, -0.17, 0.17, 0x5a6070, 0.06).box(0.38, 0.62, 0.45, 1.1, -0.12, 0.12, undefined, 0.07).geometry();
};

/** Light on the ground under a lamp, painted: no lamp outside is a real one. */
function pools(town: Town, at: readonly (readonly [x: number, z: number, r: number])[]): void {
  const g = new THREE.RingGeometry(0, 1, 28, 7).rotateX(-Math.PI / 2), at0 = g.getAttribute("position"), k = Float32Array.from({ length: at0.count * 3 }, (_, i) => { const j = Math.floor(i / 3); return Math.max(0, 1 - Math.hypot(at0.getX(j), at0.getZ(j))) ** 1.6; });
  g.setAttribute("color", new THREE.BufferAttribute(k, 3));
  town.many(g, new THREE.MeshBasicMaterial({ color: 0xffb861, vertexColors: true, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }), at.length, (o, i) => { const [x, z, r] = at[i]!; o.position.set(x, STREET + 0.3, z); o.scale.setScalar(r); }, false);
}
