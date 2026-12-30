import * as THREE from "three";
import { TOWER } from "../office-layout";
import { PALMS, buildGarden, gardenTrees } from "./garden";
import { buildHouses, type House } from "./houses";
import { LOWBLOCKS, NEIGHBOURS, buildNeighbours } from "./neighbours";
import { Heap } from "./heap";
import type { Kit } from "./outside";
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
export { NEIGHBOURS };
/** The road's strip, and the ground no house stands on. */
export const ROAD = { x0: 36, x1: 54 };
const OPEN: readonly Rect[] = [
  [-80, 34, -90, 30], [-62, 34, 28, 118], [ROAD.x0 - 6, 66, -900, 900], [-48, 36, 78, 205], [2, 36, -286, -165], [-98, -74, -56, 2],
  [-114, -60, -106, -58], [-126, -108, 36, 56], [66, 215, -90, 100], [62, 190, -184, -90],
];
const inside = (x: number, z: number, [x0, x1, z0, z1]: Rect, m = 0) => x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m;
const taken = (x: number, z: number, m: number) => OPEN.some((r) => inside(x, z, r, m)) || LOWBLOCKS.some(([r]) => inside(x, z, r, m)) || nearGatsu(x, z);
/** Gatot Subroto, the wide road that crosses behind the high-rises, as a line on the ground. */
const GATSU = [[620, -540], [290, -60], [168, 117], [85, 248], [26, 413], [-30, 640]] as const;
const nearGatsu = (x: number, z: number) => GATSU.slice(1).some(([bx, bz], i) => {
  const [ax, az] = GATSU[i]!, t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
  return Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az)) < 32;
});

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
  const add = (kind: Planted["kind"], x: number, z: number, h: number, y?: number) => { out.push({ kind, x, z, h, tone: 0.35 + rnd() * 0.6, y }); };
  for (let z = -300; z <= 320; z += 13) {
    if (z < -44 || (z > 29 && z < 44) || z > 104) add("shade", 33.4, z + rnd() * 4, 7.5 + rnd() * 3.5);
    if (z < -20 || z > 66) add("shade", 58.6 + rnd() * 2, z + rnd() * 5, 8 + rnd() * 4); else add("shade", 62 + rnd() * 4, z + rnd() * 5, 10 + rnd() * 5);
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
  const town = makeTown({ s: city, dark }), H = [...houses(rnd), ...(far ? houses(seeded(11), true) : [])], plain = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  const mat = (light: number, night: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color: dark ? night : light, roughness: 0.9, flatShading: true, ...o });
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], x: number, y: number, z: number, p: THREE.Object3D = city) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    p.add(o);
    return o;
  };
  /** A box standing on the ground (or `y` above it) over a footprint. */
  const block = ([x0, x1, z0, z1]: Rect, h: number, m: THREE.Material | THREE.Material[], y = 0) => mesh(new THREE.BoxGeometry(x1 - x0, h, z1 - z0), m, (x0 + x1) / 2, STREET + y + h / 2, (z0 + z1) / 2);
  const many = (g: THREE.BufferGeometry, m: THREE.Material, n: number, each: (o: THREE.Object3D, i: number, c: THREE.Color) => void) => {
    const im = new THREE.InstancedMesh(g, m, Math.max(1, n)), o = new THREE.Object3D(), c = new THREE.Color();
    im.count = n;
    for (let i = 0; i < n; i++) {
      o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); c.setHex(0xffffff);
      each(o, i, c); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, c);
    }
    im.computeBoundingSphere();
    city.add(im);
    return im;
  };
  const canvas = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    draw(c.getContext("2d")!);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    return t;
  };
  const font = getComputedStyle(document.body).fontFamily;
  const sign = (w: number, h: number, px: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) => {
    const ph = Math.round((px * h) / w), map = canvas(px, ph, (g) => { g.textBaseline = "middle"; draw(g, px, ph); });
    const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false }));
    city.add(o);
    return o;
  };

  // The ground: earth between the houses, their lanes, and the overgrown plots. The compound lays its own (garden.ts).
  const grass = mat(0xa5da72, 0x3a5a48), asphalt = mat(0x6d7077, 0x1d1f25), walk = mat(0xc9c5bc, 0x2a2c33);
  {
    const land = new Heap(), Y = STREET, lane = town.c(0xd3d6dc), wild = town.c(0xa5da72);
    land.floor(-4000, 4000, Y - 0.6, -4000, 4000, town.c(0xeed9b2)).floor(-330, 330, Y - 0.05, -330, 330, town.c(0xf2dfba));
    for (let i = -36; i <= 0; i += 6) land.floor(i * 8.6 - 2.5, i * 8.6 + 2.5, Y + 0.02, -320, 320, lane);
    for (let j = -35; j <= 35; j += 5) land.floor(-312, 32, Y + 0.015, j * 8.8 - 2.5, j * 8.8 + 2.5, lane);
    land.floor(57, 76, Y + 0.05, -60, 90, lane).floor(-60, 31.9, Y + 0.04, 29.6, 80, lane).floor(-14, 32, Y + 0.12, 92, 205, wild).floor(64, 186, Y + 0.12, -182, -94, wild).floor(4, 32, Y + 0.12, -284, -167, wild);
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
  const dash = mat(0xf1efe8, 0x6a6d76), kerbs = mat(0xffffff, 0x777a83);

  // Jl. Kapten Tendean: two carriageways with a median, pavements, lane dashes, the black and white kerb, a zebra crossing.
  block([ROAD.x0, ROAD.x1, -900, 900], 0.1, asphalt);
  block([ROAD.x0 - 4, ROAD.x0, -900, 900], 0.22, walk); block([ROAD.x1, ROAD.x1 + 3, -900, 900], 0.22, walk);
  many(new THREE.BoxGeometry(0.16, 0.04, 3), dash, 120, (o, i) => o.position.set(i % 2 ? 39.2 : 51.6, STREET + 0.12, -360 + Math.floor(i / 2) * 12));
  many(new THREE.BoxGeometry(0.35, 0.3, 1.2), kerbs, 320, (o, i, c) => { o.position.set(i % 2 ? 42.6 : 48.6, STREET + 0.2, -96 + Math.floor(i / 2) * 1.25); if (Math.floor(i / 2) % 2) c.setHex(0x23252b); });
  many(new THREE.BoxGeometry(0.6, 0.04, 4), dash, 6, (o, i) => o.position.set(36.9 + i * 1.05, STREET + 0.12, 38));
  // Gatot Subroto behind the high-rises, with its planted median.
  GATSU.slice(1).forEach(([bx, bz], i) => {
    const [ax, az] = GATSU[i]!, len = Math.hypot(bx - ax, bz - az) + 12;
    for (const [w, y, m] of [[44, 0.09, asphalt], [5, 0.3, grass]] as const) mesh(new THREE.BoxGeometry(w, 0.1, len), m, (ax + bx) / 2, STREET + y, (az + bz) / 2).rotation.y = Math.atan2(bx - ax, bz - az);
  });

  // Decks: the busway's two lanes coming down west of the tower, and the cars' concrete flyover rising east of the station.
  const concrete = mat(0xb9b8b2, 0x363942), rail = mat(0x8d8f92, 0x4a4d57), piers: [number, number, number][] = [];
  type P3 = readonly [x: number, h: number, z: number];
  const deck = (path: readonly P3[], w: number) => path.slice(1).forEach((b, i) => {
    const a = path[i]!, from = new THREE.Vector3(a[0], STREET + a[1], a[2]), to = new THREE.Vector3(b[0], STREET + b[1], b[2]), len = from.distanceTo(to), g = new THREE.Group();
    g.position.copy(from).add(to).multiplyScalar(0.5);
    g.lookAt(to);
    city.add(g);
    mesh(new THREE.BoxGeometry(w, 0.9, len + 0.6), concrete, 0, -0.35, 0, g);
    mesh(new THREE.BoxGeometry(w - 1, 0.06, len + 0.6), asphalt, 0, 0.13, 0, g);
    for (const sd of [-1, 1]) { mesh(new THREE.BoxGeometry(0.3, 0.8, len + 0.6), concrete, sd * (w / 2 - 0.15), 0.45, 0, g); mesh(new THREE.BoxGeometry(0.1, 0.1, len + 0.6), rail, sd * (w / 2 - 0.15), 1.15, 0, g); }
    for (let d = 14; d < len; d += 28) { const t = d / len, h = a[1] + (b[1] - a[1]) * t; if (h > 3) piers.push([a[0] + (b[0] - a[0]) * t, h, a[2] + (b[2] - a[2]) * t]); }
  });
  const westbound: P3[] = [[44.5, 0, 12], [44.5, 10.4, -205], [46, 12, -239], [57, 14, -288]], eastbound: P3[] = [[57.5, 0, -30], [59.5, 14, -288]];
  deck(westbound, 5); deck(eastbound, 5); deck([[58.5, 14, -288], [62, 14, -900]], 10);
  deck([[50.5, 0, 61], [51, 2, 97], [54, 4.6, 125], [63.5, 7, 161], [69.5, 7.6, 195], [69.5, 7.6, 241], [61.5, 7.2, 281], [37, 6, 337], [18, 5, 400]], 9);
  many(new THREE.BoxGeometry(2, 1, 1.6), concrete, piers.length, (o, i) => { const [x, h, z] = piers[i]!; o.position.set(x, STREET + h / 2 - 0.4, z); o.scale.y = h - 0.8; });

  // Tegal Mampang station, on the ground between the carriageways: a dark frame, silver panels, the orange roof edge.
  {
    const frame = mat(0x23262d, 0x15171c), panel = mat(0xd3d8dc, 0x4a505a, { roughness: 0.5 }), orange = mat(0xd9693f, 0x8f452a), glass = mat(0x5d7078, 0x2a3440, dark ? { emissive: 0xffd08a, emissiveIntensity: 0.35 } : {});
    block([43.4, 48, 47, 101], 0.9, frame);
    block([43.8, 47.6, 47.4, 100.6], 1.7, glass, 0.9); block([43.7, 47.7, 47.2, 100.8], 2, panel, 2.6);
    many(new THREE.BoxGeometry(4.3, 3.8, 0.16), frame, 14, (o, i) => o.position.set(45.7, STREET + 2.8, 47.4 + i * 4.09));
    block([42.6, 48.8, 46, 102], 0.3, orange, 4.7).rotation.z = 0.05; block([42.9, 48.5, 46.4, 101.6], 0.12, panel, 5.05).rotation.z = 0.05;
    const board = sign(5, 1.1, 512, (g, w, h) => {
      g.fillStyle = "#1d1f26"; g.fillRect(0, 0, w, h); g.fillStyle = "#7b5cd6"; g.beginPath(); g.arc(56, h / 2, 34, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#fff"; g.textAlign = "center"; g.font = `700 32px ${font}`; g.fillText("13", 56, h / 2 + 2); g.textAlign = "left"; g.font = `700 52px ${font}`; g.fillText("Tegal Mampang", 108, h / 2 + 2);
    });
    board.position.set(45.7, STREET + 3.9, 46.9); board.rotation.y = Math.PI;
  }

  buildHouses(town, H);
  buildNeighbours(town);
  buildGarden(town);
  plantTrees(town, [...gardenTrees(), ...streetTrees()]);
  plantPalms(town, PALMS);
  // Street lamps: white poles with an arm, lit at night.
  const pole = mat(0xe9ebec, 0x70747e), lamp = new THREE.MeshStandardMaterial({ color: 0xf4efe0, emissive: 0xffd9a0, emissiveIntensity: dark ? 2.4 : 0 });
  many(new THREE.CylinderGeometry(0.1, 0.16, 10, 6), pole, 22, (o, i) => o.position.set(35, STREET + 5, -300 + i * 28));
  many(new THREE.BoxGeometry(3, 0.12, 0.12), pole, 22, (o, i) => { o.position.set(36.4, STREET + 10.1, -300 + i * 28); o.rotation.z = 0.12; });
  many(new THREE.BoxGeometry(1, 0.14, 0.36), lamp, 22, (o, i) => o.position.set(37.7, STREET + 10.2, -300 + i * 28));

  // Traffic: cars and motorbikes keep left on both carriageways, buses use the busway down to the station.
  const LANES = [[38, 1], [40.8, 1], [50.2, -1], [53, -1]] as const, PAINT = [0xf4f5f7, 0x2a2c34, 0xb4b8bc, 0xd8343a, 0x2e6f9f, 0xe8e2d4], CARS = 64, BIKES = 48, SPAN = 720;
  const car = many(new THREE.BoxGeometry(1.8, 0.8, 4.2), plain, CARS, (_o, i, c) => c.setHex(PAINT[(i * 5) % 6]!)), cabin = many(new THREE.BoxGeometry(1.6, 0.7, 2.3), mat(0x2a3440, 0x14171d), CARS, () => {});
  const bike = many(new THREE.BoxGeometry(0.5, 0.9, 1.7), plain, BIKES, (_o, i, c) => c.setHex([0x2a2c34, 0xb03a34, 0x2f5f9f][i % 3]!)), rider = many(new THREE.BoxGeometry(0.55, 0.9, 0.5), plain, BIKES, (_o, i, c) => c.setHex([0x3fae4a, 0x3a4a66, 0x54585f, 0x3fae4a][i % 4]!));
  for (const m of [car, cabin, bike, rider]) m.frustumCulled = false;
  const wrap = (z: number) => ((((z + SPAN / 2) % SPAN) + SPAN) % SPAN) - SPAN / 2, o = new THREE.Object3D();
  const place = (m: THREE.InstancedMesh, i: number, x: number, y: number, z: number) => { o.position.set(x, STREET + y, z); o.updateMatrix(); m.setMatrixAt(i, o.matrix); };
  const gap = Array.from({ length: CARS + BIKES }, () => rnd());
  const line = (path: readonly P3[]) => new THREE.CurvePath<THREE.Vector3>().curves.concat(path.slice(1).map((b, i) => new THREE.LineCurve3(new THREE.Vector3(...path[i]!), new THREE.Vector3(...b))));
  const ROUTES = [line([[41.9, 0, 104], [42.2, 0, 44], ...westbound, [57.5, 14, -560]]), line([[59.5, 14, -560], [59.5, 14, -288], [57.5, 0, -30], [49.4, 0, 30], [49.2, 0, 104]])].map((cs) => ({ cs, len: cs.reduce((n, c) => n + c.getLength(), 0) }));
  const BUS = 9, busBlue = mat(0x1f63b0, 0x1b4d7a), busWhite = mat(0xf4f5f7, 0xc9ced6), busGlass = mat(0x26323f, 0x26323f, dark ? { emissive: 0xffdf90, emissiveIntensity: 0.9 } : {});
  const buses = [0, 1, 2, 3].map((i) => {
    const g = new THREE.Group();
    city.add(g);
    mesh(new THREE.BoxGeometry(2.5, 2.2, 12), busBlue, 0, 1.5, 0, g); mesh(new THREE.BoxGeometry(2.55, 0.85, 11.6), busGlass, 0, 1.95, 0, g); mesh(new THREE.BoxGeometry(2.4, 0.3, 11.8), busWhite, 0, 2.72, 0, g);
    return { g, route: ROUTES[i % 2]!, at: i < 2 ? 0.2 : 0.7 };
  });
  const p = new THREE.Vector3(), q = new THREE.Vector3();
  const point = (r: (typeof ROUTES)[number], d: number, out: THREE.Vector3) => {
    for (const c of r.cs) { const l = c.getLength(); if (d <= l) { c.getPoint(d / l, out); break; } d -= l; c.getPoint(1, out); }
    out.y += STREET + 0.15;
  };
  return (t) => {
    for (let i = 0; i < CARS; i++) {
      const [x, dir] = LANES[i % 4]!, n = Math.floor(i / 4), z = wrap(-SPAN / 2 + (n + gap[i]! * 0.5) * (SPAN / (CARS / 4)) + dir * t * (7 + (i % 4)));
      place(car, i, x, 0.75, z); place(cabin, i, x, 1.45, z - dir * 0.3);
    }
    for (let i = 0; i < BIKES; i++) {
      const left = i % 2, z = wrap((i / BIKES) * SPAN + gap[CARS + i]! * 9 + (left ? 1 : -1) * t * 9.5), x = (left ? 36.7 : 51.6) + (gap[CARS + i]! - 0.5) * 0.7;
      place(bike, i, x, 0.65, z); place(rider, i, x, 1.4, z);
    }
    for (const m of [car, cabin, bike, rider]) m.instanceMatrix.needsUpdate = true;
    for (const b of buses) {
      const d = (b.at * b.route.len + t * BUS) % (b.route.len - 1);
      point(b.route, d, p); point(b.route, d + 1, q);
      b.g.position.copy(p); b.g.lookAt(q);
    }
  };
}
