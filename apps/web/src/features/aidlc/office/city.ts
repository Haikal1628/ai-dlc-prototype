import * as THREE from "three";
import { TOWER } from "../office-layout";
import { PALMS, buildGarden, gardenTrees } from "./garden";
import { buildHouses, type House } from "./houses";
import { LOWBLOCKS, NEIGHBOURS, buildNeighbours } from "./neighbours";
import { Heap } from "./heap";
import type { Kit } from "./outside";
import { buildRoad } from "./road";
import { ROAD, onRoad } from "./road-plan";
import { makeTown, seeded, type Rect } from "./town";
import { plantPalms, plantTrees, type Planted } from "./trees";

/**
 * The neighbourhood of the tower on Jl. Kapten Tendean (PRD §12.12.7a), laid out from photos of 2024 and 2025 and distances
 * measured on OpenStreetMap, not copied map data: x runs north (the road), z runs east. The tower's own plan is slimmer
 * than the real one, so each neighbour keeps its real distance to the tower's nearest side. South: the Trans building,
 * joined by a bridge. East: two ten-storey offices. North, across the road: the only high-rises. Everywhere else: low
 * houses under tiles and zinc. The corridor 13 busway comes down to the ground in front of the tower, at its station.
 */
export const STREET = TOWER.street;
export { NEIGHBOURS, ROAD };
/** The ground no house stands on; the roads keep their own (road-plan.ts). */
const OPEN: readonly Rect[] = [
  [-80, 34, -90, 30], [-62, 34, 28, 118], [ROAD.x0 - 6, 66, -900, 900], [-48, 36, 78, 205], [2, 36, -286, -165], [-98, -74, -56, 2],
  [-114, -60, -106, -58], [-126, -108, 36, 56], [66, 215, -90, 100], [62, 190, -184, -90],
];
const inside = (x: number, z: number, [x0, x1, z0, z1]: Rect, m = 0) => x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m;
const taken = (x: number, z: number, m: number) => OPEN.some((r) => inside(x, z, r, m)) || LOWBLOCKS.some(([r]) => inside(x, z, r, m)) || onRoad(x, z, m);

/**
 * The low houses: tight blocks of one and two storeys along narrow lanes, thinner north of the road. Same every time.
 * `far`: the ones beyond, to the south-west, which only the drone looks out over (§12.12.7a).
 */
export function houses(rnd: () => number, far = false): House[] {
  const out: House[] = [];
  const [i0, i1, j0, j1] = far ? [-56, 4, -64, 0] : [-36, 30, -36, 36];
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const a = rnd(), b = rnd(), c = rnd(), d = rnd(), e = rnd();
    if (i % 6 === 0 || j % 5 === 0) continue;
    const x = i * 8.6 + (a - 0.5) * 1.6, z = j * 8.8 + (b - 0.5) * 1.6;
    if (Math.hypot(x, z) > 310 !== far || Math.hypot(x, z) > 540 || taken(x, z, 5) || (x > 60 && e < 0.55)) continue;
    out.push({ x, z, w: 6 + c * 2.4, d: 6 + d * 2.6, h: e > 0.86 ? 9 : e > 0.42 ? 6.2 : 3.4, zinc: (a + d) % 1 > 0.66 });
  }
  return out;
}

/**
 * The trees that are not the compound's: along the road, in the lanes, on the overgrown plots east of the tower and
 * north-west of it, and what has grown on the unfinished base across the road.
 */
export function streetTrees(): Planted[] {
  const rnd = seeded(23), out: Planted[] = [], [bx0, bx1, bz0, bz1] = NEIGHBOURS.base.at;
  // Its trunk clear of every kerb; what stands on the base stands over no road.
  const add = (kind: Planted["kind"], x: number, z: number, h: number, y?: number) => { if (y !== undefined || !onRoad(x, z, 1.2)) out.push({ kind, x, z, h, tone: 0.35 + rnd() * 0.6, y }); };
  for (let z = -300; z <= 320; z += 13) {
    if (z < -44 || (z > 29 && z < 44) || z > 104) add("shade", 33.4, z + rnd() * 4, 7.5 + rnd() * 3.5);
    // Beyond the pavement, which lies farther out where the ramp comes down.
    add("shade", (z < -20 ? 65 : 64) + rnd() * 3, z + rnd() * 5, 8 + rnd() * 5);
  }
  for (let i = 0; i < 330; i++) { const x = Math.round(((rnd() - 0.55) * 560) / 51.6) * 51.6 - 2.6, z = (rnd() - 0.5) * 580; if (!taken(x, z, 3)) add("shade", x, z, 5 + rnd() * 4.5); }
  const plot = ([x0, x1, z0, z1]: Rect, step: number, low: number, tall: number) => { for (let x = x0; x < x1; x += step) for (let z = z0; z < z1; z += step) if (rnd() > 0.18) { const h = low + rnd() * tall, at = [Math.min(x1, x + rnd() * step * 0.8), z + rnd() * step * 0.8] as const; if (!LOWBLOCKS.some(([b]) => inside(...at, b, 2.5))) add("shade", ...at, h); } };
  plot([-12, 32, 94, 203], 8.2, 7, 6); plot([68, 184, -180, -96], 10.5, 6, 7); plot([6, 32, -282, -169], 11, 6, 5);
  for (let i = 0; i < 46; i++) add(i % 3 ? "shrub" : "shade", bx0 + 1.5 + rnd() ** 1.7 * (bx1 - bx0 - 6), bz0 + 2 + rnd() * (bz1 - bz0 - 4), i % 3 ? 1 + rnd() * 1.6 : 2.6 + rnd() * 2.6, NEIGHBOURS.base.h);
  return out;
}

export function buildCity({ s, dark }: Pick<Kit, "s" | "dark">, far = false): (t: number) => void {
  const rnd = seeded(7);
  const city = new THREE.Group();
  s.add(city);
  const town = makeTown({ s: city, dark }), H = [...houses(rnd), ...(far ? houses(seeded(11), true) : [])];

  // The ground: earth between the houses, their lanes, and the overgrown plots. The compound lays its own (garden.ts).
  {
    const land = new Heap(), Y = STREET, lane = town.c(0xd3d6dc), wild = town.c(0xa5da72);
    land.floor(-4000, 4000, Y - 0.6, -4000, 4000, town.c(0xeed9b2)).floor(-330, 330, Y - 0.05, -330, 330, town.c(0xf2dfba));
    for (let i = -36; i <= 0; i += 6) land.floor(i * 8.6 - 2.5, i * 8.6 + 2.5, Y + 0.02, -320, 320, lane);
    for (let j = -35; j <= 35; j += 5) land.floor(-312, 32, Y + 0.015, j * 8.8 - 2.5, j * 8.8 + 2.5, lane);
    land.floor(57, 76, Y + 0.05, -60, 90, lane).floor(-60, 31.9, Y + 0.04, 29.6, 80, lane).floor(-14, 32, Y + 0.06, 92, 205, wild).floor(64, 186, Y + 0.06, -182, -94, wild).floor(4, 32, Y + 0.06, -284, -167, wild);
    land.into(town.root, town.clay, false);
  }
  // Past the last house that is built, one plump block stands for each.
  if (far) {
    const pick = seeded(131), out: (readonly [number, number])[] = [];
    for (let i = -40; i < 40; i++) for (let j = -40; j < 40; j++) {
      const x = i * 20 + pick() * 5, z = j * 20 + pick() * 5, d = Math.hypot(x, z);
      if (i % 5 && j % 4 && d > (x < 40 && z < 10 ? 545 : 318) && d < 800 && Math.abs(x - 45) > 26 && !taken(x, z, 8)) out.push([x, z]);
    }
    const lump = new THREE.CylinderGeometry(0.57, 0.71, 1, 4, 1).rotateY(Math.PI / 4).translate(0, 0.5, 0).toNonIndexed(); lump.computeVertexNormals();
    town.many(lump, town.clay, out.length, (o, i, k) => { const [x, z] = out[i]!; o.position.set(x, STREET, z); o.scale.set(11 + (i % 4), 5 + (i % 3) * 1.6, 11 + ((i * 3) % 5)); k.setHex(town.c([0xf2794f, 0xf59468, 0xe5633f, 0xf3e7cf, 0xa9d3e6][(i * 7) % 5]!)); }, false);
  }
  buildHouses(town, H);
  buildNeighbours(town);
  buildGarden(town);
  plantTrees(town, [...gardenTrees(), ...streetTrees()]);
  plantPalms(town, PALMS);
  return buildRoad(city, dark);
}
