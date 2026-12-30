import * as THREE from "three";
import { EASTBOUND, FLYOVER, GATSU, GROUND, JOINED, KERB, LINK, LOOP, Path, STATION, TOP, WESTBOUND, WIDTH } from "./road-plan";
import { Solid, noise, sweep, tint, type Edge, type Tint, type V } from "./solid";
import { ROUTES, SIZE, drive, startTraffic, type Mover } from "./traffic";
import { buildModels, type Look, type Part } from "./vehicles";

/**
 * Jl. Kapten Tendean and what stands and drives on it (PRD §12.12.7a): the road, the busway's concrete ramps, the cars' flyover,
 * Tegal Mampang station, the lamps, the traffic. Looks after photos of 2022 and 2024 and satellite pictures of 2023 and 2025;
 * the places are in road-plan.ts, who drives how in traffic.ts, the vehicles in vehicles.ts. Everything that shares a look is
 * one shape, so the whole road is a few draws. The sun's own shadow reaches only the office, so shade here is laid on the ground.
 */
const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** The whole road as a straight way east, so that metres to its left are the scene's x. */
const MAIN = new Path([[0, 0, -900], [0, 0, 0], [0, 0, 900]], 10);
/** Where the sun's shadow of something one metre high falls (the scene's key light, office-scene.ts). */
const SUN = { x: -0.625, z: -0.75 };
const FAR = -470;

function picture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = true): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
/** A grey picture made point by point: `at` gives the brightness, 0 to 255, warm by `warm`. */
const grain = (size: number, warm: number, at: (i: number, x: number, y: number) => number, over?: (g: CanvasRenderingContext2D) => void) => picture(size, size, (g) => {
  const d = g.createImageData(size, size);
  for (let i = 0; i < size * size; i++) { const v = at(i, i % size, (i / size) | 0); d.data[i * 4] = v + warm; d.data[i * 4 + 1] = v + warm * 0.4; d.data[i * 4 + 2] = v - warm; d.data[i * 4 + 3] = 255; }
  g.putImageData(d, 0, 0);
  over?.(g);
});

/** `city`: the group everything is put into. */
export function buildRoad(city: THREE.Object3D, dark: boolean): (t: number) => void {
  const rnd = seeded(23), top = GROUND + TOP;
  // Night: every colour of the day, held back. The lamps bring some of it back.
  const by = (night: number) => (dark ? night : 0xffffff);

  const asphalt = new Solid(), plain = new Solid(), stained = new Solid(), blocks = new Solid(), trim = new Solid(), leaf = new Solid(), marks = new Solid(), glow = new Solid(), lit = new Solid();
  const YARD = 5, SLAB = 6, WALL = 16;

  /** A flat strip along a way, from `l` to `r` metres to its left. */
  const flat = (out: Solid, way: Path, s0: number, s1: number, l: number, r: number, y: number, tile: number, color: Tint | ((s: number) => Tint) = [1, 1, 1], every = 40) =>
    sweep(out, way, s0, s1, every, tile, (s) => { const c = typeof color === "function" ? color(s) : color; return [{ a: [l, y], b: [r, y], va: l / tile, vb: r / tile, color: c }]; }, GROUND);
  /** A worn track or stain along a way whose edges fade. */
  const trail = (way: Path, s0: number, s1: number, off: number, w: number, color: number, a: number, y = 0.012, every = 9) => {
    const none = tint(color, 0);
    sweep(marks, way, s0, s1, every, 1, () => { const mid = tint(color, a * (0.55 + rnd() * 0.45)); return [{ a: [off + w / 2, y], b: [off, y], color: none, color2: mid }, { a: [off, y], b: [off - w / 2, y], color: mid, color2: none }]; }, top);
  };
  const p = new THREE.Vector3(), q = new THREE.Vector3();
  /** A painted bar on a way: `len` metres along it, `w` across. */
  const bar = (way: Path, s: number, len: number, off: number, w: number, color: Tint, y = 0.016) => {
    const c = (d: number, o: number): V => { way.at(s + d, p, o); return [p.x, top + p.y + y, p.z]; };
    marks.quad(c(0, off + w / 2), c(0, off - w / 2), c(len, off - w / 2), c(len, off + w / 2), color);
  };
  const line = (way: Path, s0: number, s1: number, off: number, w = 0.12, every = 12) => { for (let s = s0; s < s1; s += every) bar(way, s, Math.min(every, s1 - s), off, w, PAINT(0.62 + rnd() * 0.3)); };
  const PAINT = (a: number) => tint(0xf0efe8, a);
  const z = (v: number) => v + 900;

  // ---- The carriageways: each lane in its own tone, wheel tracks, oil, mended patches, markings, gratings at the kerb.
  const tone = (base: number) => (s: number): Tint => { const k = base + 0.035 * Math.sin(s * 0.021 + base * 40) + 0.02 * Math.sin(s * 0.11); return [k, k, k]; };
  const mid = (KERB.s0 + KERB.s1) / 2 - 0.23, midN = (KERB.n0 + KERB.n1) / 2 - 0.1;
  flat(asphalt, MAIN, 0, z(112), mid, KERB.s0 + 0.3, TOP, YARD, tone(1.02), 30); flat(asphalt, MAIN, 0, z(112), KERB.s1, mid, TOP, YARD, tone(0.94), 30);
  // East of the station the westbound road is concrete (OpenStreetMap, and pale on the satellite picture).
  flat(plain, MAIN, z(112), 1800, KERB.s1, KERB.s0 + 0.3, TOP, SLAB, (s) => tone(0.82)(s), 30); for (let v = 112; v < 300; v += 6) bar(MAIN, z(v), 0.05, mid + 0.2, 5.6, tint(0x26272a, 0.6), 0.008);
  flat(asphalt, MAIN, 0, z(62), midN, KERB.n0, TOP, YARD, tone(0.95), 30); flat(asphalt, MAIN, 0, z(62), KERB.n1, midN, TOP, YARD, tone(1.03), 30);
  flat(asphalt, MAIN, z(12), z(122), KERB.n0, KERB.s1, TOP - 0.004, YARD, tone(0.9), 23);
  // The foot of the eastbound ramp widens the road until the way to Gatot Subroto leaves it.
  asphalt.quad([KERB.n1, top, -34], [KERB.n1, top, 40], [60.6, top, 40], [60.3, top, -34], [0.97, 0.97, 0.97], [KERB.n1 / YARD, -34 / YARD, KERB.n1 / YARD, 8, 60.6 / YARD, 8, 60.3 / YARD, -34 / YARD]);
  flat(asphalt, LINK, 20, LINK.len, WIDTH.link / 2, -WIDTH.link / 2, TOP + 0.004, YARD, tone(0.98), 4); flat(asphalt, LOOP, 0, LOOP.len, WIDTH.loop / 2, -WIDTH.loop / 2, TOP + 0.002, YARD, tone(1), 4);
  for (const [off, a, end] of [[36.55, 1, 300], [39.4, 1, 300], [49.9, 1, 58], [52.95, 1, 58]] as const) {
    for (const d of [-0.74, 0.74]) trail(MAIN, z(-900), z(end), off + d, 0.62, 0x17181b, 0.24 * a);
    trail(MAIN, z(-900), z(end), off, 0.8, 0x101113, 0.2 * a);
  }
  trail(MAIN, z(40), z(112), 41.97, 2.3, 0x141517, 0.3); trail(MAIN, z(-20), z(56), 53.3, 2.2, 0x141517, 0.18);
  for (let i = 0; i < 46; i++) {
    // Mended patches sit in one lane, squared off, a little darker or lighter than the road, sealed round the edge.
    const lane = [36.6, 39.4, 49.9, 52.9][i % 4]!, w = 0.7 + rnd() * 1.6, l = 1.4 + rnd() * 9, x0 = lane - w / 2 + (rnd() - 0.5) * 0.6, z0 = -440 + rnd() * 490, light = i % 5 === 3;
    marks.pool(x0, x0 + w, top + 0.009, z0, z0 + l, tint(light ? 0x8b8c8e : 0x222327, light ? 0.22 : 0.36), 0.05);
    for (const e of [x0, x0 + w]) marks.pool(e - 0.04, e + 0.04, top + 0.01, z0, z0 + l, tint(0x0e0f11, 0.4), 0.03);
  }
  for (let i = 0; i < 70; i++) {
    // Cracks wander along the lanes.
    let x = [36, 37.9, 40.6, 48.9, 51.3, 54][i % 6]! + (rnd() - 0.5), zz = -400 + rnd() * 450;
    for (let k = 0; k < 5; k++) { const nx = x + (rnd() - 0.5) * 0.7, nz = zz + 0.5 + rnd() * 1.1; marks.quad([x - 0.016, top + 0.011, zz], [nx - 0.016, top + 0.011, nz], [nx + 0.016, top + 0.011, nz], [x + 0.016, top + 0.011, zz], tint(0x0b0c0d, 0.55)); x = nx; zz = nz; }
  }
  line(MAIN, z(-900), z(300), KERB.s0 + 0.42); line(MAIN, z(-900), z(12), KERB.s1 - 0.28); line(MAIN, z(44), z(112), 40.52);
  line(MAIN, z(-900), z(58), KERB.n0 + 0.24); line(MAIN, z(-900), z(-34), KERB.n1 - 0.26);
  for (let v = -896; v < 300; v += 8) { bar(MAIN, z(v), 3, mid, 0.12, PAINT(0.7 + rnd() * 0.25)); if (v < 56) bar(MAIN, z(v), 3, midN, 0.12, PAINT(0.7 + rnd() * 0.25)); }
  // The crossings of OpenStreetMap: one west of the tower, one from the station under the flyover to the way north.
  for (const [from, to] of [[KERB.s0 + 0.6, KERB.s1 - 0.4], [KERB.n0 + 0.5, KERB.n1 - 0.4]] as const) for (let x = from; x < to; x += 0.9) bar(MAIN, z(-139), 3.6, x + 0.2, 0.45, PAINT(0.78));
  { const s = LINK.toZ(98.5); for (let o = -2.3; o < 2.5; o += 0.9) bar(LINK, s, 3, o, 0.45, PAINT(0.72), 0.02); }
  for (let v = -430; v < 60; v += 14) for (const x of [KERB.s0 + 0.2, KERB.n1 - 0.2]) if (x < 50 || v < -36) { bar(MAIN, z(v), 0.62, x, 0.3, tint(0x15161a, 0.9), 0.014); for (let k = 0; k < 4; k++) bar(MAIN, z(v) + 0.06 + k * 0.14, 0.05, x, 0.26, tint(0x8a8c8f, 0.8), 0.018); }
  for (const [x, v] of [[37.1, -62], [39.9, -21], [49.4, -88], [52.6, -12], [36.4, 22], [50.3, 30], [38.9, -150], [52.2, -190], [37.4, -240]] as const) { const c = [0x24262a, 0x3a3c41] as const; for (const [r, k] of [[0.4, 0], [0.3, 1]] as const) marks.pool(x - r, x + r, top + 0.013 + k * 0.003, v - r, v + r, tint(c[k], 0.85), 0.12); }

  // ---- Kerbs, gutters, pavements. Black and white along the garden and the median, plain concrete elsewhere.
  const CEMENT = tint(0xb4b2ab), GAPS: readonly [number, number][] = [[-33, -26], [28.5, 36.5]];
  /** A plain kerb whose road side is at `x`; `back`: which way the pavement lies. */
  const kerb = (x: number, z0: number, z1: number, back: 1 | -1) => { const l = Math.max(x, x + back * 0.18), r = Math.min(x, x + back * 0.18), E = (a: Edge["a"], b: Edge["b"]): Edge => ({ a, b, color: CEMENT }); sweep(trim, MAIN, z(z0), z(z1), 60, 1, () => [E([l, 0], [l, 0.27]), E([l, 0.27], [r, 0.27]), E([r, 0.27], [r, 0])], GROUND); };
  const painted = (x: number, z0: number, z1: number) => { for (let v = z0, i = 0; v < z1; v += 1, i++) trim.box(0.2, 0.24, 0.985, [x, GROUND + 0.18, v + 0.5], i % 2 ? tint(0x2a2b2e) : tint(0xe9e8e2)); };
  const pieces = (z0: number, z1: number) => { const out: [number, number][] = []; let at = z0; for (const [a, b] of GAPS) if (b > at && a < z1) { if (a > at) out.push([at, a]); at = b; } out.push([at, z1]); return out; };
  for (const [a, b] of pieces(-900, 300)) {
    flat(blocks, MAIN, z(a), z(b), KERB.s0 - 0.16, 32.6, 0.22, 1.2);
    if (a !== GAPS[0]![1]) kerb(KERB.s0, a, b, -1);
    sweep(trim, MAIN, z(a), z(b), 60, 1, () => [{ a: [32.6, 0.22], b: [32.6, 0], color: CEMENT }], GROUND);
  }
  kerb(KERB.s0, GAPS[0]![1], -14, -1); painted(KERB.s0 - 0.09, -14, 28);
  for (const [a, b] of GAPS) { flat(asphalt, MAIN, z(a), z(b), KERB.s0 + 0.3, 32.4, TOP - 0.002, YARD, [0.92, 0.92, 0.92]); trail(MAIN, z(a) + 1, z(b) - 1, 34, 1.6, 0x141517, 0.2); }
  // The gutter: a pale concrete channel between lane and kerb.
  flat(plain, MAIN, 0, z(300), KERB.s0 + 0.34, KERB.s0 + 0.02, TOP + 0.004, SLAB, [0.86, 0.86, 0.86]); flat(plain, MAIN, 0, z(-34), KERB.n1, KERB.n1 - 0.32, TOP + 0.004, SLAB, [0.86, 0.86, 0.86]);
  // The median under the busway: bare concrete between its kerbs.
  flat(plain, MAIN, 0, z(12), KERB.n0, KERB.s1, 0.2, SLAB, [0.5, 0.48, 0.45]); kerb(KERB.s1, -900, 12, 1); kerb(KERB.s1, 122, 300, 1); kerb(KERB.n0, -900, -290, -1); painted(KERB.n0 - 0.09, -290, 44);
  // North: under the ramp's outer side, then beside the way to Gatot Subroto.
  flat(plain, MAIN, 0, z(-34), 60.6, KERB.n1, 0.2, SLAB, [0.54, 0.52, 0.48]); flat(blocks, MAIN, 0, z(-34), 63, 60.6, 0.21, 1.2); kerb(KERB.n1, -900, -36, 1);
  flat(blocks, MAIN, z(-34), z(20), 63, 60.4, 0.21, 1.2);
  sweep(blocks, LINK, LINK.toZ(30), LINK.toZ(98), 4, 1.2, () => [{ a: [WIDTH.link / 2 + 2.4, 0.22], b: [WIDTH.link / 2, 0.22], va: 2, vb: 0 }], GROUND);
  sweep(trim, LINK, LINK.toZ(30), LINK.toZ(98), 4, 1, () => [{ a: [WIDTH.link / 2 + 0.16, 0.26], b: [WIDTH.link / 2, 0.26], color: CEMENT }, { a: [WIDTH.link / 2, 0.26], b: [WIDTH.link / 2, 0], color: CEMENT }], GROUND);
  flat(plain, MAIN, z(62), z(150), 55, 47.9, 0.07, SLAB, [0.6, 0.58, 0.55]);
  sweep(plain, LINK, LINK.toZ(40), LINK.toZ(97), 4, SLAB, (s) => { LINK.at(s, p); return [{ a: [-WIDTH.link / 2, 0.08], b: [54.8 - p.x, 0.08], va: 0, vb: (p.x - 58) / SLAB, color: tint(0xcbc8c0) }]; }, GROUND);

  // ---- Gatot Subroto: the toll road in the middle, a hedge between its ways, green strips, the ordinary road outside.
  {
    const end = GATSU.len;
    for (const [l, r, k] of [[22, 13, 1], [11, 1.2, 0.95], [-1.2, -11, 0.95], [-13, -22, 1]] as const) flat(asphalt, GATSU, 0, end, l, r, 0.09, YARD, tone(k), 14);
    for (const [l, r] of [[13, 11], [1.2, -1.2], [-11, -13]] as const) sweep(leaf, GATSU, 0, end, 14, 1, () => [{ a: [l, 0], b: [l, 0.7] }, { a: [l, 0.7], b: [r, 0.7] }, { a: [r, 0.7], b: [r, 0] }].map((e) => ({ ...e, a: e.a as [number, number], b: e.b as [number, number], color: tint(0x5d7f45) })), GROUND);
    for (const o of [21.6, 10.6, 1.6, -1.6, -10.6, -21.6]) line(GATSU, 0, end, o, 0.16, 14);
    for (let s = 4; s < end; s += 12) for (const o of [17.4, 7.7, 4.6, -4.6, -7.7, -17.4]) bar(GATSU, s, 5, o, 0.16, PAINT(0.7));
  }

  // ---- Concrete decks: a box girder with sloping underside, parapets, rails; on the ground a ramp between two walls.
  const vWall = (y: number) => (y + 3.1) / 4;
  const deck = (way: Path, w: number, o: { depth: number; road: boolean; rails: number; posts: number; from?: number; to?: number; skip?: (x: number, z: number) => boolean }) => {
    const half = w / 2, d = o.depth, inner = half - 0.27, at = new THREE.Vector3(), s0 = o.from ?? 0, s1 = o.to ?? way.len;
    // The surface itself.
    if (o.road) flat(asphalt, way, s0, s1, inner, -inner, TOP + 0.012, YARD, tone(0.97), 3); else flat(plain, way, s0, s1, inner, -inner, TOP + 0.012, SLAB, (s) => { const k = 0.98 + 0.05 * Math.sin(s * 0.09); return [k, k, k * 0.98]; }, 4);
    // Where it is high enough to stand on columns, walls close it below that.
    const high: boolean[] = [], N = Math.round((s1 - s0) / 2);
    for (let i = 0; i <= N; i++) { way.at(s0 + ((s1 - s0) * i) / N, at); high.push(at.y > 2.7); }
    const runs: [number, number, boolean][] = [];
    high.forEach((h, i) => { const s = s0 + ((s1 - s0) * i) / N, last = runs[runs.length - 1]; if (!last || last[2] !== h) { if (last) last[1] = s; runs.push([s, s, h]); } else last[1] = s; });
    for (const [a, b, up] of runs) {
      const every = Math.abs(a) > 1e6 ? 8 : 4;
      const side = (k: 1 | -1, h: number): Edge[] => { const low = up ? -0.34 : -h - 0.12, e: Edge = { a: [k * half, low], b: [k * half, 0.8], va: vWall(Math.max(-3.05, low)), vb: vWall(0.8) }; return [k > 0 ? e : { a: e.b, b: e.a, va: e.vb, vb: e.va }]; };
      sweep(stained, way, a, b, every, WALL, (_s, h) => [...side(1, h), ...side(-1, h)], top);
      const cope = tint(0xd6d4cc), wallIn = tint(0xe2e0d8);
      sweep(plain, way, a, b, every, SLAB, () => [
        { a: [half, 0.8], b: [half - 0.03, 0.88], color: cope }, { a: [half - 0.03, 0.88], b: [half - 0.24, 0.88], va: 0.04, vb: 0, color: cope }, { a: [half - 0.24, 0.88], b: [inner, 0], va: 0.2, vb: 0, color: wallIn },
        { a: [-inner, 0], b: [-half + 0.24, 0.88], va: 0, vb: 0.2, color: wallIn }, { a: [-half + 0.24, 0.88], b: [-half + 0.03, 0.88], va: 0, vb: 0.04, color: cope }, { a: [-half + 0.03, 0.88], b: [-half, 0.8], color: cope },
      ], top);
      if (up) {
        const web = half * 0.44, foot = tint(0xb9b7b0);
        const belly: [number, number][] = [[-half, -0.34], [-half + 0.14, -0.38], [-web - 0.35, -0.72], [-web, -d], [web, -d], [web + 0.35, -0.72], [half - 0.14, -0.38], [half, -0.34]];
        sweep(plain, way, a, b, every, SLAB, () => belly.slice(1).map((e, i): Edge => ({ a: belly[i]!, b: e, va: belly[i]![0] / SLAB, vb: e[0] / SLAB, color: foot })), top);
        // The wall that ends the ramp, seen from under the deck.
        for (const [s, dir] of [[a, 1], [b, -1]] as const) if (s > s0 + 1 && s < s1 - 1) {
          const c = (o2: number, y: number | null): V => { way.at(s + dir * 0.02, p, o2); return [p.x, y === null ? GROUND : top + p.y + y, p.z]; }, f = [c(half, null), c(-half, null), c(-half, -0.3), c(half, -0.3)] as const;
          if (dir > 0) plain.quad(f[0], f[1], f[2], f[3], cope, [0, 0, w / SLAB, 0, w / SLAB, 0.5, 0, 0.5]); else plain.quad(f[1], f[0], f[3], f[2], cope, [0, 0, w / SLAB, 0, w / SLAB, 0.5, 0, 0.5]);
        }
        // Columns with a widening head, a joint in the deck over each. Never in a lane below.
        for (let s = a + 13; s < b - 4; s += 27) {
          let k = s;
          for (const t of [0, 5, -5, 9, -9, 13, -13]) { way.at(s + t, p); k = s + t; if (!o.skip?.(p.x, p.z)) break; }
          way.at(k, p); way.at(k + 1, q);
          if (o.skip?.(p.x, p.z)) continue;
          const ry = Math.atan2(q.x - p.x, q.z - p.z), y1 = top + p.y - d, m = new THREE.Matrix4().makeRotationY(ry).setPosition(p.x, 0, p.z), put = (x: number, y: number, zz: number): V => { const v = new THREE.Vector3(x, y, zz).applyMatrix4(m); return [v.x, v.y, v.z]; };
          const col = new THREE.CylinderGeometry(0.86, 0.86, y1 - 1.3 - GROUND, 14, 1, true).scale(Math.min(1.15, web * 0.7), 1, 0.92);
          plain.add(col, new THREE.Matrix4().makeRotationY(ry).setPosition(p.x, (y1 - 1.3 + GROUND) / 2, p.z), tint(0xc9c7bf));
          const bx = 0.95 * Math.min(1.15, web * 0.7), tx = web + 0.25, za = 0.85, y0 = y1 - 1.35;
          const lo = [put(bx, y0, za), put(-bx, y0, za), put(-bx, y0, -za), put(bx, y0, -za)], md = [put(tx, y1 - 0.45, za), put(-tx, y1 - 0.45, za), put(-tx, y1 - 0.45, -za), put(tx, y1 - 0.45, -za)], hi = [put(tx, y1 + 0.02, za), put(-tx, y1 + 0.02, za), put(-tx, y1 + 0.02, -za), put(tx, y1 + 0.02, -za)];
          for (let i = 0; i < 4; i++) { const n = (i + 1) % 4; for (const [u, v] of [[lo, md], [md, hi]] as const) plain.quad(u[n]!, u[i]!, v[i]!, v[n]!, cope, [0, 0, 0.3, 0, 0.3, 0.2, 0, 0.2]); }
          bar(way, k - 0.09, 0.18, 0, inner * 2, tint(0x17181a, 0.85), 0.02);
        }
      }
    }
    // Steel rails on the parapet, on dark posts.
    const rail = tint(0xa4a8ab), post = tint(0x33363a), rEnd = Math.min(s1, way.len - 0.5);
    for (const k of [1, -1]) for (let r = 0; r < o.rails; r++) { const x = k * (half - 0.13), y = 1.52 - r * 0.33, c = 0.05; sweep(trim, way, s0 + 0.5, rEnd, 6, 1, () => [[c, 0, 0, c], [0, c, -c, 0], [-c, 0, 0, -c], [0, -c, c, 0]].map(([ax, ay, bx, by]): Edge => ({ a: [x + ax!, y + ay!], b: [x + bx!, y + by!], color: rail })), top); }
    if (o.rails) for (let s = s0 + 1; s < rEnd; s += o.posts) for (const k of [1, -1]) { way.at(s, p, k * (half - 0.13)); trim.box(0.08, 0.68, 0.08, [p.x, top + p.y + 1.2, p.z], post); }
  };
  const under = [...LOOP.points(0, 4).map(([a, , b]) => [a, b, 4.4] as const), ...GATSU.points(0, 10).map(([a, , b]) => [a, b, 23] as const)];
  const lanes = (x: number, v: number) => (x > KERB.n0 - 1.2 && x < KERB.n1 + 1) || (x > KERB.s0 - 1 && x < KERB.s1 + 1) || under.some(([a, b, r]) => Math.hypot(x - a, v - b) < r);
  const farEnd = JOINED.toZ(FAR);
  deck(WESTBOUND, WIDTH.ramp, { depth: 1.5, road: false, rails: 1, posts: 4, skip: lanes }); deck(EASTBOUND, WIDTH.ramp, { depth: 1.5, road: false, rails: 1, posts: 4, skip: lanes });
  deck(JOINED, WIDTH.joined, { depth: 2, road: false, rails: 1, posts: 4, to: farEnd }); deck(JOINED, WIDTH.joined, { depth: 2, road: false, rails: 0, posts: 0, from: farEnd });
  deck(FLYOVER, WIDTH.flyover, { depth: 1.5, road: true, rails: 2, posts: 2.4, skip: lanes });
  for (const [way, offs] of [[WESTBOUND, [0]], [EASTBOUND, [0]], [JOINED, [2.5, -2.5]]] as const) for (const o of offs) for (const d of [-0.95, 0.95]) trail(way, 0, Math.min(way.len, 300), o + d, 0.7, 0x2a2a2a, 0.26, 0.022, 6);
  for (const o of [-1.7, 1.35]) for (const d of [-0.74, 0.74]) trail(FLYOVER, 2, FLYOVER.len, o + d, 0.62, 0x17181b, 0.24, 0.022, 6);
  { const e = FLYOVER.toZ(97); for (const o of [-2.92, 2.92]) line(FLYOVER, 0, e, o, 0.12, 6); for (let s = 2; s < e; s += 8) bar(FLYOVER, s, 3, -0.18, 0.12, PAINT(0.8), 0.024); }
  // Their shade on the ground, softer the higher they are.
  const shade = (way: Path, w: number, s1 = way.len) => {
    if (dark) return;
    const ring = (s: number) => { way.at(s, p); const h = p.y + 0.7, f = 0.12 + p.y * 0.07, a = Math.max(0, Math.min(0.42, (p.y - 0.8) * 0.3)); return [w / 2 + f, w / 2 - f, -w / 2 + f, -w / 2 - f].map((o, i): [V, Tint] => { way.at(s, q, o); return [[q.x + SUN.x * h, GROUND + 0.285, q.z + SUN.z * h], tint(0x0a0c14, i % 3 ? a : 0)]; }); };
    const N = Math.ceil(s1 / 6);
    for (let i = 0; i < N; i++) { const a = ring((i / N) * s1), b = ring(((i + 1) / N) * s1); for (let j = 0; j < 3; j++) marks.quad(a[j]![0], a[j + 1]![0], b[j + 1]![0], b[j]![0], [a[j]![1], a[j + 1]![1], b[j + 1]![1], b[j]![1]]); }
  };
  shade(WESTBOUND, WIDTH.ramp); shade(EASTBOUND, WIDTH.ramp); shade(JOINED, WIDTH.joined, farEnd); shade(FLYOVER, WIDTH.flyover);

  // ---- Tegal Mampang station: louvred walls between posts, a dark band of panels, the rust red edge of the roof, the entrance
  // with its sign and railed ramp at the east end.
  const { x0, x1, z0, z1, floor, eaves } = STATION, cx = (x0 + x1) / 2, G = GROUND, long = z1 - z0, cz = (z0 + z1) / 2;
  const FRAME = tint(0x2a2d33), GLOW = tint(0x8d7650), RUST = tint(0xb4502f), SLAT = tint(0xc9cbca), PANEL = tint(0x565b63), ROOF = tint(0xcfc7b6), STEEL = tint(0xb9bdc0);
  {
    trim.box(x1 - x0, floor, long, [cx, G + floor / 2, cz], tint(0x8f8d87)).box(x1 - x0 + 0.1, 0.1, long + 0.1, [cx, G + floor - 0.05, cz], tint(0x44474c));
    trim.box(x1 - x0 - 0.5, 0.06, long, [cx, G + floor + 0.02, cz], tint(0xb7a78c)).box(x1 - x0 - 0.3, 0.06, long, [cx, G + eaves - 0.1, cz], tint(0x9a9da0));
    const bays = 13, bay = long / bays, doors = new Set([2, 3, 6]);
    for (const sd of [1, -1]) {
      const x = sd > 0 ? x1 : x0;
      for (let i = 0; i <= bays; i++) { const v = z0 + i * bay; trim.box(0.14, eaves - floor, 0.14, [x, G + (eaves + floor) / 2, v], SLAT).box(0.16, 0.86, 0.1, [x, G + eaves - 0.43, v], RUST); }
      for (let i = 0; i < bays; i++) {
        const v = z0 + (i + 0.5) * bay;
        trim.box(0.07, 0.8, bay - 0.14, [x, G + eaves - 0.45, v], PANEL);
        // The platform's sliding doors, on the side where the westbound bus stops (its own look is on no picture: plain glass).
        if (sd < 0 && doors.has(i)) { (dark ? lit : trim).box(0.05, eaves - floor - 0.95, bay - 0.3, [x + 0.06, G + (eaves - 0.9 + floor) / 2, v], dark ? tint(0xb39a6c) : tint(0x20272c)); for (const o of [-1.9, -0.95, 0, 0.95, 1.9]) trim.box(0.09, eaves - floor - 0.95, 0.06, [x, G + (eaves - 0.9 + floor) / 2, v + o], STEEL); continue; }
        (dark ? lit : trim).box(0.04, eaves - floor - 0.9, bay - 0.14, [x - sd * 0.09, G + (eaves - 0.9 + floor) / 2, v], dark ? GLOW : FRAME);
        for (let k = 0; k < 11; k++) trim.box(0.02, 0.17, bay - 0.14, new THREE.Matrix4().makeRotationZ(sd * 0.42).setPosition(x, G + floor + 0.16 + k * 0.235, v), SLAT);
      }
    }
    // The west end is closed; bushes and a small tree stand before it.
    trim.box(x1 - x0, eaves - floor, 0.08, [cx, G + (eaves + floor) / 2, z0], PANEL);
    for (let k = 0; k < 11; k++) trim.box(x1 - x0 - 0.3, 0.13, 0.03, [cx, G + floor + 0.2 + k * 0.235, z0 - 0.06], SLAT);
    // The roof: cream sheets falling to both sides, a raised strip along the middle, the rust edge all round.
    const rx0 = 42.75, rx1 = 48.12, rz0 = z0 - 0.7, rz1 = z1 + 3.2, ry = G + eaves + 0.3, ridge = 0.34;
    for (let v = rz0, i = 0; v < rz1 - 0.01; v += (rz1 - rz0) / 96, i++) {
      const e = v + (rz1 - rz0) / 96, k = (0.94 + (i % 2) * 0.06) * (0.93 + rnd() * 0.07), c: Tint = [ROOF[0] * k, ROOF[1] * k, ROOF[2] * k], l = i % 2 ? 0.035 : 0, n = i % 2 ? 0 : 0.035;
      trim.quad([rx0, ry + l, v], [rx0, ry + n, e], [cx, ry + ridge + n, e], [cx, ry + ridge + l, v], c); trim.quad([cx, ry + ridge + l, v], [cx, ry + ridge + n, e], [rx1, ry + n, e], [rx1, ry + l, v], c);
    }
    for (const x of [rx0, rx1]) trim.box(0.07, 0.36, rz1 - rz0, [x, ry - 0.13, (rz0 + rz1) / 2], RUST);
    for (const v of [rz0, rz1]) trim.box(rx1 - rx0, 0.36, 0.07, [(rx0 + rx1) / 2, ry - 0.13, v], RUST);
    trim.quad([rx0, ry - 0.28, rz0], [rx1, ry - 0.28, rz0], [rx1, ry - 0.28, rz1], [rx0, ry - 0.28, rz1], tint(0xa9acae));
    trim.box(2.6, 0.34, long - 1, [cx, ry + 0.42, cz], RUST);
    for (let v = z0 + 0.5, i = 0; v < z1 - 0.6; v += 0.6, i++) trim.quad([cx - 1.45, ry + 0.62 + (i % 2) * 0.03, v], [cx - 1.45, ry + 0.62 + ((i + 1) % 2) * 0.03, v + 0.6], [cx + 1.45, ry + 0.62 + ((i + 1) % 2) * 0.03, v + 0.6], [cx + 1.45, ry + 0.62 + (i % 2) * 0.03, v], i % 2 ? ROOF : tint(0xc3bbaa));
    // The entrance: dark posts, the two blue ticket machines, the lights in the ceiling, the ramp down to the crossing.
    for (const x of [x0 + 0.35, x1 - 0.35]) trim.box(0.24, eaves, 0.24, [x, G + eaves / 2, z1 + 2.5], FRAME).box(0.16, eaves - floor, 0.16, [x, G + (eaves + floor) / 2, z1], FRAME);
    trim.box(x1 - x0, floor, 2.7, [cx, G + floor / 2, z1 + 1.35], tint(0x8f8d87)).box(x1 - x0 - 0.3, 0.02, 2.6, [cx, G + floor + 0.03, z1 + 1.35], tint(0xb7a78c));
    trim.box(x1 - x0 - 0.3, 0.9, 0.08, [cx, G + eaves - 0.55, z1 + 0.05], tint(0xc7c9c8)).box(1.6, 0.34, 0.1, [x0 + 1.4, G + eaves - 1.1, z1 + 0.08], RUST);
    for (const x of [x0 + 1.05, x0 + 1.98]) { trim.box(0.86, 1.95, 0.6, [x, G + floor + 0.98, z1 + 0.35], tint(0x2a6fae)).box(0.6, 0.42, 0.02, [x, G + floor + 1.5, z1 + 0.66], tint(0x16202b)).box(0.66, 0.5, 0.02, [x, G + floor + 0.5, z1 + 0.66], tint(0x7fb4dc)); }
    trim.box(1.5, eaves - floor - 1, 0.06, [x1 - 1.3, G + (eaves - 1 + floor) / 2, z1 - 1], tint(0x15171a));
    for (const [x, v] of [[cx - 0.5, z1 + 1], [cx + 0.2, z1 + 2]] as const) (dark ? lit : trim).box(1.5, 0.05, 0.1, [x, G + eaves - 0.06, v], tint(0xf7f4ea));
    const down = z1 + 2.7, foot = z1 + 11.5, slope = (v: number) => G + floor + 0.04 - ((floor - TOP) * Math.max(0, v - down)) / (foot - down);
    trim.quad([x0 + 0.2, slope(down), down], [x0 + 0.2, slope(foot), foot], [x1 - 0.2, slope(foot), foot], [x1 - 0.2, slope(down), down], tint(0xa49a86));
    for (const [x, d] of [[x0 + 0.2, -1], [x1 - 0.2, 1]] as const) { const a: V[] = [[x, G, foot], [x, G, down], [x, slope(down), down], [x, slope(foot), foot]]; if (d < 0) trim.quad(a[1]!, a[0]!, a[3]!, a[2]!, tint(0x8f8d87)); else trim.quad(a[0]!, a[1]!, a[2]!, a[3]!, tint(0x8f8d87)); }
    for (const x of [x0 + 0.25, cx + 0.3, x1 - 0.25]) {
      for (const h of [1, 0.62]) { const y0 = slope(down) + h, y1 = slope(foot) + h, l = foot - down; trim.add(new THREE.CylinderGeometry(0.032, 0.032, Math.hypot(l, y1 - y0), 8).rotateX(Math.PI / 2), new THREE.Matrix4().makeRotationX(-Math.atan2(y1 - y0, l)).setPosition(x, (y0 + y1) / 2, (down + foot) / 2), STEEL); }
      for (let i = 0; i <= 6; i++) { const v = down + ((foot - down) * i) / 6; trim.add(new THREE.CylinderGeometry(0.026, 0.026, 1, 6), [x, slope(v) + 0.5, v], STEEL); }
    }
    if (!dark) marks.pool(x0 - 2.9, x1 - 2.6, GROUND + 0.12, z0 - 3.6, z1 - 0.5, tint(0x0a0c14, 0.34), 0.5);
    // The planted island at the west end, green on every satellite picture.
    trim.box(2.3, 0.22, 24, [46.9, G + 0.15, 33.6], CEMENT); leaf.box(2, 0.1, 23.7, [46.9, G + 0.24, 33.6], tint(0x6b7d43));
    for (let i = 0; i < 13; i++) leaf.add(new THREE.IcosahedronGeometry(0.62 + rnd() * 0.25, 1), new THREE.Matrix4().makeScale(1, 0.75 + rnd() * 0.3, 1.15).setPosition(46.7 + rnd() * 0.5, G + 0.6, 24 + i * 1.7), tint([0x4f7a38, 0x5d8a40, 0x44702f][i % 3]!));
  }

  // ---- Lamps: a tapering pole with a curved arm and a flat head; on the busway's parapet with an arm to each side.
  const POLE = tint(0xb7bbbe);
  const lamp = (x: number, y: number, v: number, h: number, arms: readonly number[]) => {
    trim.add(new THREE.CylinderGeometry(0.055, 0.1, h - 1.2, 7, 1, true), [x, y + (h - 1.2) / 2, v], POLE);
    for (const a of arms) {
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x, y + h - 1.25, v), new THREE.Vector3(x + a * 0.12, y + h + 0.05, v), new THREE.Vector3(x + a, y + h + 0.1, v));
      trim.add(new THREE.TubeGeometry(curve, 7, 0.045, 5), [0, 0, 0], POLE).box(0.75, 0.09, 0.27, [x + a + Math.sign(a) * 0.3, y + h + 0.1, v], tint(0x8f9396));
      (dark ? lit : trim).box(0.6, 0.02, 0.2, [x + a + Math.sign(a) * 0.3, y + h + 0.045, v], tint(dark ? 0xffe9c4 : 0xe9e9e2));
    }
  };
  /** Light on the ground under a lamp, on nights only. */
  const spot = (x: number, y: number, v: number, r: number, a: number) => { if (!dark) return; const c = tint(0xffc884, a), none = tint(0xffc884, 0), at = (k: number, rad: number): V => [x + Math.cos((k / 14) * Math.PI * 2) * rad, y, v - Math.sin((k / 14) * Math.PI * 2) * rad * 1.35], half = tint(0xffc884, a * 0.42); for (let k = 0; k < 14; k++) { glow.quad([x, y, v], at(k, r * 0.45), at(k + 1, r * 0.45), [x, y, v], [c, half, half, c]); glow.quad(at(k, r * 0.45), at(k, r), at(k + 1, r), at(k + 1, r * 0.45), [half, none, none, half]); } };
  for (let i = 0; i < 22; i++) { const v = -300 + i * 28; if (GAPS.some(([a, b]) => v > a - 1 && v < b + 1)) continue; lamp(34.55, GROUND + 0.2, v, 9.4, [2.5]); spot(37.6, GROUND + 0.29, v, 10, 0.62); }
  for (let s = 40; s < WESTBOUND.len; s += 36) { WESTBOUND.at(s, p, WIDTH.ramp / 2 - 0.13); lamp(p.x, top + p.y + 0.86, p.z, 8, [-2.1, 2.1]); const y = p.y, x = p.x; spot(x - 2.8, GROUND + 0.292, p.z, 9, 0.4); if (x < 45) spot(x + 8.6, GROUND + 0.29, p.z, 9.5, 0.5); if (y > 0.2) spot(x + 2.4, top + y + 0.05, p.z, 2.3, 0.4); }
  if (dark) for (const [x, v] of [[cx, z1 + 5]] as const) spot(x, G + floor + 0.09, v, 4, 0.6);

  // ---- Materials and the shapes themselves.
  const fine = noise(256, 32, 3, rnd), slab = noise(256, 6, 4, rnd);
  const asphaltMap = grain(512, -6, (i) => { const g = rnd(); return 104 + (fine[((i >> 9) & 255) * 256 + (i & 255)]! - 0.5) * 26 + (g > 0.97 ? 34 : g < 0.05 ? -26 : (g - 0.5) * 18); });
  const concreteMap = grain(256, -3, (i) => 178 + (slab[i]! - 0.5) * 48 + (rnd() - 0.5) * 11);
  const stainMap = picture(1024, 256, (g) => {
    for (let k = 0; k < 4; k++) g.drawImage(concreteMap.image as HTMLCanvasElement, k * 256, 0);
    // Rain runs down from the top edge and leaves dark streaks, thickest where a post stands; the picture's top is the parapet's.
    for (let k = 0; k < 230; k++) { const post = k % 3 === 0, x = post ? (Math.floor(rnd() * 7) * 146 + (rnd() - 0.5) * 34 + 1024) % 1024 : rnd() * 1024, w = 1 + rnd() * (post ? 7 : 5), l = 14 + rnd() ** 2 * (post ? 96 : 66), s = g.createLinearGradient(0, 18, 0, 18 + l); s.addColorStop(0, `rgba(38,38,34,${0.22 + rnd() * 0.42})`); s.addColorStop(1, "rgba(38,38,34,0)"); g.fillStyle = s; g.fillRect(x, 18, w, l); }
    g.fillStyle = "rgba(40,40,36,.42)"; g.fillRect(0, 17, 1024, 5);
    for (let k = 0; k < 26; k++) { const x = rnd() * 1024, l = 30 + rnd() * 60, s = g.createLinearGradient(0, 30, 0, 30 + l); s.addColorStop(0, "rgba(232,230,222,.35)"); s.addColorStop(1, "rgba(232,230,222,0)"); g.fillStyle = s; g.fillRect(x, 30, 2 + rnd() * 3, l); }
    g.fillStyle = "rgba(30,30,28,.5)"; g.fillRect(0, 0, 2.5, 256); g.fillRect(512, 0, 1.5, 256); g.fillStyle = "rgba(50,48,44,.3)"; g.fillRect(0, 92, 1024, 2);
  });
  const blockMap = picture(256, 256, (g) => { g.fillStyle = "#6f6c67"; g.fillRect(0, 0, 256, 256); const u = 256 / 12; for (let y = 0; y < 12; y++) for (let x = -1; x < 6; x++) { const v = 148 + Math.round(rnd() * 34), r = rnd() > 0.88 ? 10 : 0; g.fillStyle = `rgb(${v + r - 2},${v},${v + 1})`; g.fillRect(x * u * 2 + (y % 2) * u + 1, y * u + 1, u * 2 - 2, u - 2); } });
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.92, vertexColors: true, ...o });
  const put = (s: Solid, m: THREE.Material, crease?: number, order = 0) => { if (s.empty) return; const o = new THREE.Mesh(s.geometry(crease), m); o.renderOrder = order; city.add(o); };
  put(asphalt, std({ map: asphaltMap, color: by(0x6a6d7c) })); put(plain, std({ map: concreteMap, color: by(0x666977) })); put(stained, std({ map: stainMap, color: by(0x666977) })); put(blocks, std({ map: blockMap, color: by(0x6a6d7a) }));
  put(trim, std({ roughness: 0.62, metalness: 0.08, color: by(0x72778a) })); put(leaf, std({ color: by(0x62786a) }), 1.2);
  put(marks, std({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, color: by(0x8c8f9c) }), undefined, 1);
  const beamMat = () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
  put(glow, beamMat(), undefined, 2); put(lit, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));

  // The sign over the entrance, from the photo: the bus pictogram, the purple number, the name. No company's logo.
  const font = getComputedStyle(document.body).fontFamily;
  const name = new THREE.Mesh(new THREE.BoxGeometry(5.5, 1.12, 0.12), [0, 1, 2, 3, 4, 5].map((i) => (i === 4 ? new THREE.MeshBasicMaterial({ toneMapped: false, color: dark ? 0xffffff : 0xe4e4e4, map: picture(1024, 208, (g) => {
    g.fillStyle = "#16181d"; g.fillRect(0, 0, 1024, 208); g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "#f4f5f6"; g.beginPath(); g.roundRect(60, 40, 100, 128, 16); g.fill(); g.fillStyle = "#16181d"; g.beginPath(); g.roundRect(78, 54, 64, 58, 9); g.fill(); g.fillStyle = "#f4f5f6"; g.fillRect(85, 63, 50, 25); g.fillStyle = "#16181d"; g.fillRect(84, 112, 10, 8); g.fillRect(126, 112, 10, 8); g.font = `800 34px ${font}`; g.fillText("BRT", 110, 144);
    g.fillStyle = "#7a4fa3"; g.beginPath(); g.arc(246, 104, 62, 0, Math.PI * 2); g.fill(); g.strokeStyle = "#f4f5f6"; g.lineWidth = 5; g.stroke(); g.fillStyle = "#f4f5f6"; g.font = `700 44px ${font}`; g.fillText("13", 246, 82); g.fillText("01", 246, 130);
    g.textAlign = "left"; g.font = `600 96px ${font}`; g.fillText("Tegal Mampang", 334, 108, 650);
  }, false) }) : i === 0 ? new THREE.MeshStandardMaterial({ color: dark ? 0x101216 : 0x1a1c21, roughness: 0.4 }) : null)).map((m, _i, all) => m ?? all[0]!) as THREE.Material[]);
  name.position.set((x0 + x1) / 2, GROUND + eaves + 0.12, z1 + 3.32); city.add(name);

  // ---- The traffic: each look's parts are drawn once for all of its vehicles, and they share where these are.
  const traffic = startTraffic(rnd), movers = traffic.all, models = buildModels(), CARS = [0xf1f2f3, 0x17181b, 0xb9bdc1, 0xf1f2f3, 0x6b6f75, 0x17181b, 0xf1f2f3, 0x8d9196, 0x1c1d21, 0xd9dadb, 0xa52a2c, 0xf1f2f3, 0x2a4a7c, 0x3a3d42, 0xb9bdc1, 0x5b4a3e];
  const COLORS: Partial<Record<Look, readonly number[]>> = { taxi: [0x5fa9d6, 0x5fa9d6, 0xeff1f2], truck: [0x1b1c20, 0xf0f0ee, 0x2f5a94], bus: [0xf1f3f4, 0x2460ad, 0xf1f3f4, 0x2460ad, 0xe9ebec], solo: [0x1a1b1e, 0xa92c2c, 0x1a1b1e, 0xe8e8e6, 0x27497f, 0x55585d], duo: [0x1a1b1e, 0x27497f, 0xb7babd, 0xa92c2c] };
  const COATS = [0x2f9e4f, 0x3a4152, 0x2f9e4f, 0x8a7b62, 0x1f2126, 0x2f9e4f, 0x6b2f33, 0x55606b, 0x2f9e4f, 0xc7c4bb], HELMETS = [0x1c1d20, 0x1c1d20, 0xa3242a, 0x1c1d20, 0x2a4f94, 0xe5e5e2, 0x1c1d20];
  const glassy = dark ? { emissive: 0xffe3b0, emissiveIntensity: 0 } : {};
  const look: Record<Exclude<Part, "sign">, THREE.Material> = {
    paint: std({ roughness: 0.3, metalness: 0.2, color: by(0x767a88) }), glass: new THREE.MeshStandardMaterial({ color: dark ? 0x0b0d11 : 0x1a2128, roughness: 0.12, metalness: 0.35 }), trim: std({ roughness: 0.6, color: by(0x666a76) }),
    lamp: dark ? new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, color: new THREE.Color(2.2, 1.9, 1.5) }) : std({ roughness: 0.18, metalness: 0.1 }), coat: std({ roughness: 0.88, color: by(0x767a86) }), helmet: std({ roughness: 0.25, color: by(0x767a86) }),
    shade: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }), beam: beamMat(),
  };
  const cabin = new THREE.MeshStandardMaterial({ color: dark ? 0x3a3428 : 0x1d262d, roughness: 0.12, metalness: 0.3, ...glassy, ...(dark ? { emissiveIntensity: 0.4 } : {}) });
  const board = new THREE.MeshBasicMaterial({ toneMapped: false, map: picture(256, 64, (g) => { g.fillStyle = "#0b0b0c"; g.fillRect(0, 0, 256, 64); g.fillStyle = "#ffb340"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = `800 56px ${font}`; g.fillText("13", 128, 35); }, false) });
  const CREASE: Partial<Record<Part, number>> = { paint: 0.62, glass: 0.5, trim: 0.62, lamp: 0.62, coat: 1.1, helmet: 1.1 };
  const riders = movers.filter((m) => m.kind === "bike"), groups = new Map<Look, Mover[]>();
  for (const m of movers) { const l: Look = m.kind === "bike" ? (riders.indexOf(m) % 4 === 1 ? "duo" : "solo") : m.kind; groups.set(l, [...(groups.get(l) ?? []), m]); }
  const fleets = [...groups].map(([l, list]) => {
    const where = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 16), 16).setUsage(THREE.DynamicDrawUsage), c = new THREE.Color();
    for (const [part, solid] of Object.entries(models[l]) as [Part, Solid][]) {
      if ((part === "beam" && !dark) || solid.empty) continue;
      const im = new THREE.InstancedMesh(solid.geometry(CREASE[part]), part === "sign" ? board : part === "glass" && l === "bus" ? cabin : look[part], list.length);
      im.instanceMatrix = where; im.frustumCulled = false; im.renderOrder = part === "shade" ? 2 : part === "beam" ? 3 : 0;
      const own = part === "paint" ? (COLORS[l] ?? CARS) : part === "coat" ? COATS : part === "helmet" ? HELMETS : null;
      if (own) list.forEach((_, i) => im.setColorAt(i, c.setHex(own[(i * 7 + (part === "coat" ? 3 : 0) + (l === "duo" ? 2 : 0)) % own.length]!)));
      city.add(im);
    }
    return { list, where };
  });
  const a = new THREE.Vector3(), b = new THREE.Vector3(), ahead = new THREE.Vector3(), left = new THREE.Vector3(), up = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), m4 = new THREE.Matrix4();
  const place = () => {
    for (const { list, where } of fleets) {
      list.forEach((m, i) => {
        if (m.out) { m4.makeScale(0, 0, 0); m4.toArray(where.array, i * 16); return; }
        // Standing on its two axles, so it leans up a ramp and turns with a bend. A scooter sways a little in its lane.
        const way = ROUTES[m.route], r = SIZE[m.kind].l * 0.3, side = m.side + (m.kind === "bike" ? Math.sin(m.s * 0.045 + i * 2.1) * 0.08 : 0);
        way.at(m.s + r, a, side); way.at(m.s - r, b, side);
        ahead.subVectors(a, b).normalize(); left.crossVectors(UP, ahead).normalize(); up.crossVectors(ahead, left);
        m4.makeBasis(left, up, ahead).setPosition((a.x + b.x) / 2, (a.y + b.y) / 2 + top + 0.014, (a.z + b.z) / 2); m4.toArray(where.array, i * 16);
      });
      where.needsUpdate = true;
    }
  };
  place();
  let last: number | null = null;
  return (t) => {
    // Small steps, and none for the time the page was away.
    let dt = Math.min(0.1, Math.max(0, t - (last ?? t)));
    last = t;
    for (; dt > 0.0001; dt -= 0.05) drive(traffic, Math.min(0.05, dt));
    place();
  };
}
