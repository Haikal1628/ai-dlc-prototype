import * as THREE from "three";
import { EASTBOUND, FLYOVER, GATSU, GROUND, JOINED, KERB, LINK, LOOP, Path, STATION, TOP, WESTBOUND, WIDTH } from "./road-plan";
import { Solid, outline, sweep, tint, type Edge, type Tint, type V } from "./solid";
import { ROUTES, SIZE, drive, startTraffic, type Mover } from "./traffic";
import { buildModels, type Look, type Part } from "./vehicles";

/**
 * Jl. Kapten Tendean and what stands and drives on it (PRD §12.12.7a): the road, the busway's ramps, the cars' flyover, Tegal
 * Mampang station, the lamps, the traffic. What stands where follows photos of 2022 and 2024 and satellite pictures of 2023 and
 * 2025 (the places are in road-plan.ts, who drives how in traffic.ts); how it looks follows the office's people: soft clay in flat
 * colours, thick and rounded, nothing small. All clay is one shape, so the whole road is a few draws. The sun's own shadow
 * reaches only the office, so shade here is laid on the ground.
 */
const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** The whole road as a straight way east, so that metres to its left are the scene's x. */
const MAIN = new Path([[0, 0, -900], [0, 0, 0], [0, 0, 900]], 10);
/** Where the sun's shadow of something one metre high falls (the scene's key light, office-scene.ts). */
const SUN = { x: -0.625, z: -0.75 };
const FAR = -470;

const ASPHALT = tint(0x6c748c), BUSWAY = tint(0xb9b6bd), PAVE = tint(0xefdcc4), CEMENT = tint(0xfaf4ea), INK = tint(0x3a3d4d), CONCRETE = tint(0xe6e0d8), BELLY = tint(0xcfc8c2), STEEL = tint(0x5f7391), PAINT = tint(0xffffff);
const LEAF = [tint(0x7cc05a), tint(0x8fd06a), tint(0x6cb04e)] as const, RUST = tint(0xe2653f), CREAM = tint(0xfbeed6), DARK = tint(0x3b4152), GLASS = tint(0x35405a), BLUE = tint(0x3f86e0), SHADE = tint(0x1c2036, 0.24);

/** `city`: the group everything is put into. */
export function buildRoad(city: THREE.Object3D, dark: boolean): (t: number) => void {
  const rnd = seeded(23), top = GROUND + TOP;
  const clay = new Solid(), marks = new Solid(), glow = new Solid(), lit = dark ? new Solid() : clay;
  const p = new THREE.Vector3(), q = new THREE.Vector3(), z = (v: number) => v + 900;

  /** A flat strip along a way, from `l` to `r` metres to its left. */
  const flat = (way: Path, s0: number, s1: number, l: number, r: number, y: number, color: Tint, every = 60) => sweep(clay, way, s0, s1, every, () => [{ a: [l, y], b: [r, y], color }], GROUND);
  /** A painted bar on a way: `len` metres along it, `w` across. */
  const bar = (way: Path, s: number, len: number, off: number, w: number, color = PAINT, y = 0.03) => {
    const c = (d: number, o: number): V => { way.at(s + d, p, o); return [p.x, top + p.y + y, p.z]; };
    marks.quad(c(0, off + w / 2), c(0, off - w / 2), c(len, off - w / 2), c(len, off + w / 2), color);
  };
  const line = (way: Path, s0: number, s1: number, off: number, every = 40) => { for (let s = s0; s < s1; s += every) bar(way, s, Math.min(every, s1 - s), off, 0.2); };

  // ---- The carriageways, with thick markings.
  const mid = (KERB.s0 + KERB.s1) / 2 - 0.23, midN = (KERB.n0 + KERB.n1) / 2 - 0.1;
  flat(MAIN, 0, 1800, KERB.s1, KERB.s0, TOP, ASPHALT); flat(MAIN, 0, z(62), KERB.n1, KERB.n0, TOP, ASPHALT); flat(MAIN, z(12), z(122), KERB.n0, KERB.s1, TOP - 0.004, ASPHALT);
  // The foot of the eastbound ramp widens the road until the way to Gatot Subroto leaves it.
  clay.quad([KERB.n1, top, -34], [KERB.n1, top, 40], [60.6, top, 40], [60.3, top, -34], ASPHALT);
  flat(LINK, 20, LINK.len, WIDTH.link / 2, -WIDTH.link / 2, TOP + 0.004, ASPHALT, 4); flat(LOOP, 0, LOOP.len, WIDTH.loop / 2, -WIDTH.loop / 2, TOP + 0.002, ASPHALT, 4);
  line(MAIN, 0, z(300), KERB.s0 + 0.4); line(MAIN, 0, z(12), KERB.s1 - 0.4); line(MAIN, 0, z(58), KERB.n0 + 0.3); line(MAIN, 0, z(-34), KERB.n1 - 0.36);
  for (let v = -896; v < 300; v += 9) { bar(MAIN, z(v), 3.6, mid, 0.24); if (v < 56) bar(MAIN, z(v), 3.6, midN, 0.24); }
  // The crossings of OpenStreetMap: one west of the tower, one from the station under the flyover to the way north.
  for (const [from, to] of [[KERB.s0 + 0.9, KERB.s1 - 0.7], [KERB.n0 + 0.9, KERB.n1 - 0.7]] as const) for (let x = from; x < to; x += 1.1) bar(MAIN, z(-139), 3.8, x + 0.1, 0.62);
  { const s = LINK.toZ(98.5); for (let o = -2.1; o < 2.5; o += 1.1) bar(LINK, s, 3.2, o, 0.62); }

  // ---- Kerbs as thick as a rolled edge, black and white along the garden and the median; pavements in one colour.
  // The way in lies between the garden and the office beside it, where the compound has its gate (garden.ts).
  const GAPS: readonly [number, number][] = [[20, 29.4]], ROLL = [[0, 0], [0, 0.17], [0.07, 0.29], [0.2, 0.34], [0.34, 0.29], [0.42, 0.18]] as const;
  /** A kerb whose road side is at `off`; `back`: which way the pavement lies. */
  const kerb = (way: Path, off: number, s0: number, s1: number, back: 1 | -1, color = CEMENT, every = 60) => { const e = ROLL.map(([d, y]) => [off + back * d, y] as const), edges = outline(back < 0 ? e : e.reverse(), color); sweep(clay, way, s0, s1, every, () => edges, GROUND); };
  const painted = (off: number, a: number, b: number, back: 1 | -1) => { for (let v = a, i = 0; v < b; v += 2, i++) kerb(MAIN, off, z(v), z(v + 2), back, i % 2 ? INK : CEMENT); };
  let from = -900;
  for (const [a, b] of [...GAPS, [300, 300]] as const) {
    flat(MAIN, z(from), z(a), KERB.s0 - 0.3, 32.6, 0.22, PAVE);
    kerb(MAIN, KERB.s0, z(from), z(from < -14 ? -14 : a), -1);
    if (b > a) flat(MAIN, z(a), z(b), KERB.s0, 32.4, TOP - 0.002, ASPHALT);
    from = b;
  }
  painted(KERB.s0, -14, GAPS[0]![0], -1);
  // The median under the busway, then the strip under the ramp's outer side and the pavement north of it.
  flat(MAIN, 0, z(12), KERB.n0, KERB.s1, 0.2, PAVE); kerb(MAIN, KERB.s1, 0, z(12), 1); kerb(MAIN, KERB.s1, z(122), z(300), 1); kerb(MAIN, KERB.n0, 0, z(-290), -1); painted(KERB.n0, -290, 44, -1);
  flat(MAIN, 0, z(-34), 63, KERB.n1, 0.2, PAVE); kerb(MAIN, KERB.n1, 0, z(-36), 1); flat(MAIN, z(-34), z(20), 63, 60.4, 0.2, PAVE);
  sweep(clay, LINK, LINK.toZ(30), LINK.toZ(98), 4, () => [{ a: [WIDTH.link / 2 + 2.4, 0.2], b: [WIDTH.link / 2, 0.2], color: PAVE }], GROUND); kerb(LINK, WIDTH.link / 2, LINK.toZ(30), LINK.toZ(98), 1, CEMENT, 4);
  flat(MAIN, z(62), z(150), 55, 47.9, 0.07, PAVE);
  sweep(clay, LINK, LINK.toZ(40), LINK.toZ(97), 4, () => [{ a: [-WIDTH.link / 2, 0.08], b: [-WIDTH.link / 2 - 3, 0.08], color: PAVE }], GROUND);

  // ---- Gatot Subroto: the toll road in the middle, round hedges between its ways, the ordinary road outside.
  for (const [l, r] of [[22, 13], [11, 1.2], [-1.2, -11], [-13, -22]] as const) flat(GATSU, 0, GATSU.len, l, r, 0.09, ASPHALT, 14);
  for (const [l, r] of [[13, 11], [1.2, -1.2], [-11, -13]] as const) sweep(clay, GATSU, 0, GATSU.len, 14, () => outline([[l, 0], [l + 0.1, 0.5], [l - 0.3, 0.9], [r + 0.3, 0.9], [r - 0.1, 0.5], [r, 0]], LEAF[0]), GROUND);
  for (let s = 4; s < GATSU.len; s += 14) for (const o of [17.4, 6.1, -6.1, -17.4]) bar(GATSU, s, 6, o, 0.3);

  // ---- Decks: one thick rounded trough on round columns; on the ground a ramp between two solid sides.
  const deck = (way: Path, w: number, o: { depth: number; color: Tint; from?: number; to?: number; skip?: (x: number, z: number) => boolean }) => {
    const half = w / 2, d = o.depth, inner = half - 0.36, s0 = o.from ?? 0, s1 = o.to ?? way.len, web = half * 0.5, N = Math.round((s1 - s0) / 2);
    const wall: [number, number][] = [[half, 0.62], [half - 0.05, 0.8], [half - 0.18, 0.88], [half - 0.31, 0.8], [inner, 0.62], [inner, 0.012]], under: [number, number][] = [[-half, -0.2], [-half + 0.14, -0.42], [-web - 0.4, -d + 0.36], [-web, -d], [web, -d], [web + 0.4, -d + 0.36], [half - 0.14, -0.42], [half, -0.2]];
    const across = (h: number, up: boolean): Edge[] => { const low = up ? -0.2 : -h - 0.12; return [...outline([[half, low], ...wall], CONCRETE), { a: [inner, 0.012], b: [-inner, 0.012], color: o.color }, ...outline([...[...wall].reverse().map(([a, y]) => [-a, y] as const), [-half, low]], CONCRETE), ...(up ? outline(under, BELLY) : [])]; };
    // Where it is high enough it stands on columns; below that its sides go down to the ground.
    const runs: [number, number, boolean][] = [];
    for (let i = 0; i <= N; i++) { const s = s0 + ((s1 - s0) * i) / N, up = way.at(s, p).y > 2.7, last = runs[runs.length - 1]; if (last) last[1] = s; if (!last || last[2] !== up) runs.push([s, s, up]); }
    for (const [a, b, up] of runs) {
      sweep(clay, way, a, b, 5, (h) => across(h, up), top);
      if (!up) continue;
      // The wall that ends the ramp, seen from under the deck.
      for (const [s, dir] of [[a, 1], [b, -1]] as const) if (s > s0 + 1 && s < s1 - 1) {
        const c = (k: number, y: number | null): V => { way.at(s + dir * 0.02, p, k); return [p.x, y === null ? GROUND : top + p.y + y, p.z]; };
        clay.quad(c(dir * half, null), c(-dir * half, null), c(-dir * half, -0.1), c(dir * half, -0.1), BELLY);
      }
      // Round columns that open into the deck like a mushroom. Never in a lane below.
      for (let s = a + 13; s < b - 4; s += 27) {
        const k = [0, 5, -5, 9, -9, 13, -13].map((t) => s + t).find((t) => { way.at(t, p); return !o.skip?.(p.x, p.z); });
        if (k === undefined) continue;
        way.at(k, p); way.at(k + 1, q);
        const h = p.y + TOP - d + 0.1, wide = Math.min(web + 0.2, 1.9);
        clay.add(new THREE.LatheGeometry([[1.02, 0], [0.95, h - 1.9], [1.05, h - 1.3], [wide * 0.8, h - 0.5], [wide, h]].map(([r, y]) => new THREE.Vector2(r, y)), 16), new THREE.Matrix4().makeRotationY(Math.atan2(q.x - p.x, q.z - p.z)).setPosition(p.x, GROUND, p.z), CONCRETE);
      }
    }
  };
  /** One thick rail along both sides of a deck, on round posts. */
  const rails = (way: Path, w: number, s1 = way.len) => {
    const r = 0.1, ring = Array.from({ length: 7 }, (_, i) => [Math.cos((i / 6) * Math.PI * 2) * r, Math.sin((i / 6) * Math.PI * 2) * r] as const);
    for (const k of [1, -1]) {
      const x = k * (w / 2 - 0.18);
      sweep(clay, way, 0.6, s1 - 0.6, 6, () => outline(ring.map(([a, y]) => [x + a, 1.4 + y] as const), STEEL), top);
      for (let s = 0.7; s < s1 - 0.4; s += 6) { way.at(s, p, x); clay.post(p.x, top + p.y + 0.84, top + p.y + 1.4, p.z, 0.12, 0.1, STEEL); }
    }
  };
  const below = [...LOOP.points(0, 4).map(([a, , b]) => [a, b, 4.4] as const), ...GATSU.points(0, 10).map(([a, , b]) => [a, b, 23] as const)];
  const lanes = (x: number, v: number) => (x > KERB.n0 - 1.2 && x < KERB.n1 + 1) || (x > KERB.s0 - 1 && x < KERB.s1 + 1) || below.some(([a, b, r]) => Math.hypot(x - a, v - b) < r);
  const farEnd = JOINED.toZ(FAR);
  deck(WESTBOUND, WIDTH.ramp, { depth: 1.5, color: BUSWAY, skip: lanes }); deck(EASTBOUND, WIDTH.ramp, { depth: 1.5, color: BUSWAY, skip: lanes }); deck(JOINED, WIDTH.joined, { depth: 2, color: BUSWAY }); deck(FLYOVER, WIDTH.flyover, { depth: 1.5, color: ASPHALT, skip: lanes });
  rails(WESTBOUND, WIDTH.ramp); rails(EASTBOUND, WIDTH.ramp); rails(JOINED, WIDTH.joined, farEnd); rails(FLYOVER, WIDTH.flyover);
  { const e = FLYOVER.toZ(97); for (let s = 2; s < e; s += 9) bar(FLYOVER, s, 3.6, -0.18, 0.24); }
  // Their shade on the ground, where they are high enough to have ground under them.
  const under = (way: Path, w: number, s1: number, y: number, lo: number, hi: number) => {
    const at = (s: number, o: number): V => { way.at(s, p); const h = p.y + 0.7; way.at(s, q, o); return [Math.max(lo, Math.min(hi, q.x + SUN.x * h)), GROUND + y, q.z + SUN.z * h]; };
    for (let s = 0; s < s1; s += 6) if (way.at(s, p).y > 1) { const e = Math.min(s1, s + 6), a = at(s, w / 2), b = at(s, -w / 2); if (Math.abs(a[0] - b[0]) > 0.01) marks.quad(a, b, at(e, -w / 2), at(e, w / 2), SHADE); }
  };
  if (!dark) {
    for (const [way, w, s1] of [[WESTBOUND, WIDTH.ramp, WESTBOUND.len], [EASTBOUND, WIDTH.ramp, EASTBOUND.len], [JOINED, WIDTH.joined, farEnd]] as const) {
      // On the road, on the median between its kerbs, on the strip north of the road.
      under(way, w, s1, 0.135, -999, 999); under(way, w, s1, 0.235, KERB.s1 + 0.42, KERB.n0 - 0.42); under(way, w, s1, 0.235, KERB.n1 + 0.42, 63);
    }
    under(FLYOVER, WIDTH.flyover, FLYOVER.len, 0.135, -999, 999);
  }

  // ---- Tegal Mampang station: thick louvres between round posts, a dark band, the rust red edge of the roof, the entrance with
  // its sign and railed ramp at the east end.
  const { x0, x1, z0, z1, floor, eaves } = STATION, cx = (x0 + x1) / 2, G = GROUND, long = z1 - z0, cz = (z0 + z1) / 2, wide = x1 - x0;
  {
    clay.puff(wide + 0.2, floor + 0.1, long + 3, 0.2, [cx, G + (floor - 0.1) / 2, cz + 1.4], CONCRETE);
    const bays = 13, bay = long / bays, wall = eaves - floor;
    // Inside it is dark by day; at night its light shows between the louvres.
    lit.puff(wide - 0.3, wall, long - 0.2, 0.1, [cx, G + floor + wall / 2, cz], dark ? tint(0xbf924e) : DARK, 1);
    for (const x of [x0, x1]) {
      clay.puff(0.2, 0.8, long, 0.1, [x, G + eaves - 0.4, cz], DARK, 1);
      for (let k = 0; k < 5; k++) clay.puff(0.16, 0.3, long, 0.08, [x, G + floor + 0.3 + k * 0.48, cz], CEMENT, 1);
      for (let i = 0; i <= bays; i++) clay.roll([x, G + floor, z0 + i * bay], [x, G + eaves, z0 + i * bay], 0.17, CEMENT, 8);
    }
    for (let k = 0; k < 5; k++) clay.puff(wide, 0.3, 0.16, 0.08, [cx, G + floor + 0.3 + k * 0.48, z0], CEMENT, 1);
    // The platform's doors, on the side where the westbound bus stops (their own look is on no picture: plain glass).
    for (const i of [2, 3, 6]) for (const d of [-0.98, 0.98]) lit.puff(0.42, wall - 0.9, 1.86, 0.12, [x0 - 0.02, G + floor + (wall - 0.9) / 2, z0 + (i + 0.5) * bay + d], dark ? tint(0xd9ab62) : GLASS);
    // The roof: a red cushion with a cream one on it, and the raised strip along the middle.
    const ry = G + eaves + 0.22, rz = (z0 - 0.7 + z1 + 3.2) / 2, rl = z1 - z0 + 3.9;
    clay.puff(5.6, 0.5, rl, 0.22, [cx, ry, rz], RUST).puff(5.2, 0.4, rl - 0.4, 0.2, [cx, ry + 0.2, rz], CREAM).puff(2.7, 0.5, long - 1, 0.2, [cx, ry + 0.52, cz], RUST).puff(2.4, 0.34, long - 1.3, 0.17, [cx, ry + 0.72, cz], CREAM);
    // The entrance: two posts, the two blue ticket machines, the ramp down to the crossing with thick handrails.
    for (const x of [x0 + 0.35, x1 - 0.35]) clay.roll([x, G + 0.2, z1 + 2.5], [x, G + eaves, z1 + 2.5], 0.2, DARK, 9);
    for (const x of [x0 + 1.05, x0 + 2.05]) { clay.puff(0.9, 1.9, 0.6, 0.2, [x, G + floor + 0.95, z1 + 0.45], BLUE); lit.puff(0.6, 0.5, 0.1, 0.05, [x, G + floor + 1.35, z1 + 0.76], dark ? tint(0xcfe6ff) : CREAM, 1); }
    const down = z1 + 2.7, foot = z1 + 11.5, slope = (v: number) => G + floor + 0.02 - ((floor - TOP) * Math.max(0, v - down)) / (foot - down);
    clay.quad([x0 + 0.1, slope(down), down], [x0 + 0.1, slope(foot), foot], [x1 - 0.1, slope(foot), foot], [x1 - 0.1, slope(down), down], PAVE);
    for (const [x, d] of [[x0 + 0.1, -1], [x1 - 0.1, 1]] as const) { const e: V[] = [[x, G, foot], [x, G, down], [x, slope(down), down], [x, slope(foot), foot]]; if (d < 0) clay.quad(e[1]!, e[0]!, e[3]!, e[2]!, CONCRETE); else clay.quad(e[0]!, e[1]!, e[2]!, e[3]!, CONCRETE); }
    for (const x of [x0 + 0.25, cx + 0.3, x1 - 0.25]) {
      clay.roll([x, slope(down) + 1.05, down], [x, slope(foot) + 1.05, foot], 0.085, STEEL, 8);
      for (let i = 0; i <= 4; i++) { const v = down + ((foot - down) * i) / 4; clay.roll([x, slope(v) + 0.05, v], [x, slope(v) + 1.05, v], 0.075, STEEL, 7); }
    }
    if (!dark) marks.quad([x0 - 2.8, top + 0.035, z0 - 3.4], [x0 - 2.8, top + 0.035, z1 - 0.6], [x0, top + 0.035, z1 - 0.6], [x0, top + 0.035, z0 - 3.4], SHADE);
    // The planted island at the west end, green on every satellite picture.
    clay.puff(2.4, 0.4, 24, 0.2, [46.9, G + 0.16, 33.6], CEMENT).puff(2, 0.3, 23.6, 0.15, [46.9, G + 0.26, 33.6], LEAF[1]);
    for (let i = 0; i < 9; i++) { const r = 0.72 + rnd() * 0.3; clay.ball(r, r * 0.92, r * 1.15, [46.7 + rnd() * 0.4, G + 0.8, 24.4 + i * 2.3], LEAF[i % 3]!, 12); }
  }
  // The sign over the entrance, from the photo: the bus pictogram, the purple number, the name. No company's logo.
  const c = document.createElement("canvas");
  c.width = 1024; c.height = 208;
  {
    const g = c.getContext("2d")!, font = getComputedStyle(document.body).fontFamily;
    g.fillStyle = "#3b4152"; g.fillRect(0, 0, 1024, 208); g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "#ffffff"; g.beginPath(); g.roundRect(60, 34, 108, 140, 26); g.fill(); g.fillStyle = "#3b4152"; g.beginPath(); g.roundRect(78, 52, 72, 66, 14); g.fill(); g.fillStyle = "#ffffff"; g.beginPath(); g.roundRect(88, 62, 52, 26, 6); g.fill(); g.fillStyle = "#3b4152"; g.font = `800 34px ${font}`; g.fillText("BRT", 114, 146);
    g.fillStyle = "#8b5cc4"; g.beginPath(); g.arc(256, 104, 66, 0, Math.PI * 2); g.fill(); g.fillStyle = "#ffffff"; g.font = `800 76px ${font}`; g.fillText("13", 256, 110);
    g.textAlign = "left"; g.font = `700 96px ${font}`; g.fillText("Tegal Mampang", 344, 110, 640);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  clay.puff(5.5, 1.24, 0.34, 0.16, [cx, G + eaves + 0.1, z1 + 3.2], DARK);
  const name = new THREE.Mesh(new THREE.PlaneGeometry(5.1, 1.036), new THREE.MeshBasicMaterial({ map, toneMapped: false, color: dark ? 0xffffff : 0xececec }));
  name.position.set(cx, G + eaves + 0.1, z1 + 3.39); city.add(name);

  // ---- Lamps: a thick pole with a curved arm and a round head; on the busway's side with an arm each way.
  const lamp = (h: number, arms: readonly number[]) => {
    const pole = new Solid(), light = new Solid().ball(0.4, 0.14, 0.24, [0, 0.02, 0], tint(0xffe6a8), 8), tips = arms.map((a): V => [a + Math.sign(a) * 0.2, h, 0]);
    pole.post(0, 0, h - 1.2, 0, 0.17, 0.1, CEMENT, 8);
    arms.forEach((a, i) => pole.add(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, h - 1.25, 0), new THREE.Vector3(a * 0.12, h + 0.05, 0), new THREE.Vector3(a, h + 0.1, 0)), 6, 0.1, 6), [0, 0, 0], CEMENT).ball(0.55, 0.2, 0.32, [tips[i]![0], h + 0.12, 0], CEMENT));
    return (x: number, y: number, v: number) => { clay.stamp(pole, x, y, v); for (const [tx, ty] of tips) lit.stamp(light, x + tx, y + ty, v); };
  };
  const single = lamp(9.4, [2.6]), double = lamp(8, [-2.1, 2.1]);
  /** Light on the ground under a lamp, on nights only. */
  const spot = (x: number, y: number, v: number, r: number) => { if (dark) glow.light(x, y, v, r * 1.15, r * 1.5, tint(0xffbe6a, 0.42), 28); };
  for (let i = 0; i < 22; i++) { const v = -300 + i * 28; if (GAPS.some(([a, b]) => v > a - 1 && v < b + 1)) continue; single(34.4, GROUND + 0.2, v); spot(37.4, GROUND + 0.32, v, 6.5); }
  for (let s = 40; s < WESTBOUND.len; s += 36) { WESTBOUND.at(s, p, WIDTH.ramp / 2 - 0.18); double(p.x, top + p.y + 0.8, p.z); if (p.x < 45) spot(p.x + 5.6, GROUND + 0.32, p.z, 6); }

  // ---- The clay itself, in one draw, and what lies on it.
  const matte = (night = 0x74757e) => new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, vertexColors: true, color: dark ? night : 0xffffff });
  const film = (factor: number, add = false) => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: factor, polygonOffsetUnits: factor * 2, ...(add ? { blending: THREE.AdditiveBlending } : {}) });
  const body = matte(), night = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const put = (s: Solid, m: THREE.Material, order = 0) => { if (s.empty) { m.dispose(); return; } const o = new THREE.Mesh(s.geometry(), m); o.renderOrder = order; city.add(o); };
  put(clay, body); put(marks, new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, color: dark ? 0x8f9098 : 0xffffff }), 1); put(glow, film(-3, true), 2);
  if (dark) put(lit, night);

  // ---- The traffic: each look's parts are drawn once for all of its vehicles, and they share where these are.
  const traffic = startTraffic(rnd), movers = traffic.all, models = buildModels(dark), CARS = [0xfbf8f2, 0xff7a5c, 0x5aa9f0, 0xffcf4a, 0xfbf8f2, 0x53c08c, 0x4a5578, 0xf59ab5, 0xfbf8f2, 0xf0923e, 0x8f7fe0, 0x3fb7c4, 0xe5484d];
  const COLORS: Partial<Record<Look, readonly number[]>> = { taxi: [0x4fb4ee], truck: [0xff7a5c, 0x53c08c, 0x5aa9f0], bus: [0xfbf8f2, 0x3f86e0, 0xfbf8f2, 0x3f86e0, 0xfbf8f2] };
  const COATS = [0x37b86a, 0xff7a5c, 0x37b86a, 0xffcf4a, 0x4a5578, 0x37b86a, 0xf59ab5, 0x5aa9f0, 0x37b86a, 0xfbf8f2], HELMETS = [0xfbf8f2, 0x4a5578, 0xe5484d, 0x37b86a, 0x3f86e0, 0xffcf4a, 0x4a5578];
  const shade = film(-3), beam = film(-3, true), LOOKS: [Part, THREE.Material, number][] = [["paint", body, 0], ["clay", body, 0], ["coat", body, 0], ["helmet", body, 0]];
  if (dark) LOOKS.push(["lamp", night, 0], ["beam", beam, 3]); else LOOKS.push(["shade", shade, 2]);
  (dark ? shade : beam).dispose();
  const riders = movers.filter((m) => m.kind === "bike"), groups = new Map<Look, Mover[]>();
  for (const m of movers) { const l: Look = m.kind === "bike" ? (riders.indexOf(m) % 4 === 1 ? "duo" : "solo") : m.kind; groups.set(l, [...(groups.get(l) ?? []), m]); }
  const tone = new THREE.Color(), fleets = [...groups].map(([l, list]) => {
    const where = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 16), 16).setUsage(THREE.DynamicDrawUsage);
    for (const [part, m, order] of LOOKS) {
      const s = models[l][part];
      if (s.empty) continue;
      const im = new THREE.InstancedMesh(s.geometry(), m, list.length);
      im.instanceMatrix = where; im.frustumCulled = false; im.renderOrder = order;
      const own = part === "paint" ? (COLORS[l] ?? CARS) : part === "coat" ? COATS : part === "helmet" ? HELMETS : null;
      if (own) list.forEach((_, i) => im.setColorAt(i, tone.setHex(own[(i * 7 + (part === "coat" ? 3 : 0) + (l === "duo" ? 2 : 0)) % own.length]!)));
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
