import * as THREE from "three";
import { Solid, tint, type Tint, type V } from "./solid";
import { SIZE, type Kind } from "./traffic";

/**
 * What drives on Jl. Kapten Tendean (road.ts), made in code and of no make: the cars, scooters and corridor 13 buses that the
 * photos of the street show. A model points to z+ and stands on y 0; its right side, where the driver sits and where a bus
 * opens to the station, is x-. The parts of a model that share a look are one shape each, so a whole kind of car is a few draws:
 * `paint` takes the vehicle's own colour, the others keep theirs.
 */
export type Part = "paint" | "glass" | "trim" | "lamp" | "shade" | "beam" | "coat" | "helmet" | "sign";
export type Model = Partial<Record<Part, Solid>>;

const BLACK = tint(0x1b1c1f), RUBBER = tint(0x17181a), DARK = tint(0x0d0e10), STEEL = tint(0x9a9ea3), GREY = tint(0x5a5d62), PLATE = tint(0xe9e9e4), INK = tint(0x33353a), WHITE = tint(0xf2f3f4);
const HEAD = tint(0xb4bec6), TAIL = tint(0xb3161a), AMBER = tint(0xe58a1e);
const M = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

/** A wheel standing on the ground: tyre, rim, five openings. `side`: the way its outer face looks. */
function wheel(out: Solid, x: number, z: number, r: number, w: number, side: 1 | -1, around = 12, spokes = 5): void {
  const rim = r * 0.64, ring = (rad: number, y: number) => Array.from({ length: around + 1 }, (_, i): V => { const a = (i / around) * Math.PI * 2 * side; return [x + side * y, r + Math.cos(a) * rad, z + Math.sin(a) * rad]; });
  const rings: [V[], Tint][] = [[ring(r, -w), RUBBER], [ring(r, -w * 0.12), RUBBER], [ring(rim, 0), STEEL], [ring(0.001, -0.03), STEEL]];
  for (let k = 1; k < rings.length; k++) for (let i = 0; i < around; i++) out.quad(rings[k - 1]![0][i]!, rings[k - 1]![0][i + 1]!, rings[k]![0][i + 1]!, rings[k]![0][i]!, rings[k - 1]![1]);
  for (let i = 0; i < spokes; i++) {
    const p = (rad: number, t: number): V => { const a = ((i + t) / spokes) * Math.PI * 2 * side; return [x - side * (0.026 - (rad / rim) * 0.03), r + Math.cos(a) * rad, z + Math.sin(a) * rad]; };
    out.quad(p(rim * 0.36, 0.3), p(rim * 0.84, 0.16), p(rim * 0.84, 0.84), p(rim * 0.36, 0.7), DARK);
  }
}

/** Shade on the ground under a vehicle, and at night the light its lamps throw ahead of it. */
function ground(m: Model, l: number, w: number, reach = 9): void {
  m.shade = new Solid().pool(-w / 2 - 0.35, w / 2 + 0.35, 0.03, -l / 2 - 0.3, l / 2 + 0.3, tint(0x05060a, 0.62), 0.5);
  const beam = (m.beam = new Solid()), warm = tint(0xffe2b0, 0.62), none = tint(0xffe2b0, 0), z0 = l / 2 + 0.1;
  beam.pool(-w * 0.55, w * 0.55, 0.05, -l / 2 - 1.8, -l / 2 + 0.2, tint(0xff2a18, 0.3), 0.9);
  for (const [z, d, a0, a1] of [[z0, 2.2, none, warm], [z0 + 2.2, reach - 2.2, warm, none]] as const) {
    const h = (v: number) => w * 0.4 + (v - z0) * 0.16;
    beam.quad([-h(z), 0.05, z], [0, 0.05, z], [0, 0.05, z + d], [-h(z + d), 0.05, z + d], [none, a0, a1, none].reverse() as unknown as [Tint, Tint, Tint, Tint]);
    beam.quad([0, 0.05, z], [h(z), 0.05, z], [h(z + d), 0.05, z + d], [0, 0.05, z + d], [a0, none, none, a1]);
  }
}
/** A number plate: white with a row of dark letters, as the new ones are. */
function plate(out: Solid, y: number, z: number, dir: 1 | -1): void {
  out.box(0.44, 0.14, 0.02, [0, y, z], PLATE);
  for (const [x, w] of [[-0.16, 0.05], [0, 0.17], [0.155, 0.08]] as const) out.box(w, 0.055, 0.005, [x, y + 0.015, z + dir * 0.012], INK);
}

/** The body at one place along the car: how low, how wide, where the windows begin, how high, how wide at the top. */
type Cut = readonly [z: number, low: number, half: number, belt: number, top: number, crown: number, /** From here back: side window, roof, lamp at the shoulder. */ side?: "g" | "p" | "b", over?: "g" | "p", lamp?: "h" | "t"];
interface Body { l: number; w: number; r: number; axles: readonly [number, number]; cuts: readonly Cut[]; clad?: boolean; rails?: boolean; mirror: readonly [y: number, z: number]; seams: readonly number[]; grille: readonly [y: number, h: number, w: number]; lampRoof?: boolean }

const BODIES: Record<Exclude<Kind, "bike" | "bus" | "truck">, Body> = {
  mpv: {
    l: 4.55, w: 1.78, r: 0.32, axles: [1.4, -1.33], mirror: [1.04, 0.98], seams: [0.86, -0.12, -1.02], grille: [0.64, 0.2, 0.9], cuts: [
      [2.27, 0.3, 0.7, 0.78, 0.81, 0.62, "p", "p", "h"], [2.17, 0.22, 0.83, 0.86, 0.92, 0.72, "p", "p", "h"], [1.88, 0.2, 0.885, 0.93, 1.0, 0.77, "p", "p"], [1.2, 0.2, 0.89, 0.97, 1.05, 0.78, "g", "g"],
      [0.42, 0.2, 0.89, 0.99, 1.6, 0.67, "g", "p"], [0.1, 0.2, 0.89, 0.99, 1.67, 0.68, "g", "p"], [-0.16, 0.2, 0.89, 1, 1.69, 0.68, "b", "p"], [-0.24, 0.2, 0.89, 1, 1.69, 0.68, "g", "p"], [-1.06, 0.2, 0.89, 1.01, 1.69, 0.67, "b", "p"],
      [-1.14, 0.2, 0.89, 1.01, 1.69, 0.67, "g", "p"], [-1.86, 0.22, 0.88, 1.04, 1.65, 0.65, "p", "p", "t"], [-2.0, 0.24, 0.87, 1.05, 1.62, 0.64, "p", "g", "t"], [-2.2, 0.3, 0.82, 1.02, 1.1, 0.7, "p", "p", "t"], [-2.27, 0.38, 0.76, 0.86, 0.92, 0.66],
    ],
  },
  hatch: {
    l: 3.85, w: 1.7, r: 0.3, axles: [1.2, -1.2], mirror: [0.98, 0.78], seams: [0.68, -0.3], grille: [0.56, 0.17, 0.86], cuts: [
      [1.92, 0.28, 0.66, 0.7, 0.73, 0.58, "p", "p", "h"], [1.82, 0.2, 0.79, 0.79, 0.85, 0.68, "p", "p", "h"], [1.52, 0.18, 0.845, 0.87, 0.94, 0.73, "p", "p"], [0.98, 0.18, 0.85, 0.92, 0.99, 0.74, "g", "g"],
      [0.18, 0.18, 0.85, 0.94, 1.45, 0.62, "g", "p"], [-0.1, 0.18, 0.85, 0.95, 1.49, 0.62, "g", "p"], [-0.34, 0.18, 0.85, 0.96, 1.5, 0.62, "b", "p"], [-0.42, 0.18, 0.85, 0.96, 1.5, 0.62, "g", "p"], [-1.2, 0.2, 0.85, 1, 1.46, 0.6, "p", "p"],
      [-1.52, 0.22, 0.83, 1.02, 1.42, 0.59, "p", "g", "t"], [-1.82, 0.28, 0.78, 0.96, 1.03, 0.66, "p", "p", "t"], [-1.92, 0.36, 0.7, 0.8, 0.86, 0.6],
    ],
  },
  sedan: {
    l: 4.55, w: 1.76, r: 0.32, axles: [1.38, -1.32], mirror: [0.96, 0.72], seams: [0.62, -0.36], grille: [0.54, 0.16, 0.84], cuts: [
      [2.27, 0.28, 0.68, 0.68, 0.71, 0.6, "p", "p", "h"], [2.17, 0.2, 0.82, 0.76, 0.81, 0.7, "p", "p", "h"], [1.82, 0.18, 0.875, 0.83, 0.89, 0.76, "p", "p"], [1.0, 0.18, 0.88, 0.89, 0.95, 0.77, "g", "g"],
      [0.18, 0.18, 0.88, 0.91, 1.4, 0.61, "g", "p"], [-0.1, 0.18, 0.88, 0.92, 1.45, 0.61, "g", "p"], [-0.4, 0.18, 0.88, 0.92, 1.45, 0.61, "b", "p"], [-0.48, 0.18, 0.88, 0.92, 1.45, 0.61, "g", "p"], [-0.98, 0.18, 0.88, 0.94, 1.4, 0.6, "g", "g"],
      [-1.66, 0.2, 0.87, 0.96, 1.01, 0.74, "p", "p"], [-2.02, 0.24, 0.85, 0.95, 1, 0.72, "p", "p", "t"], [-2.2, 0.3, 0.79, 0.9, 0.95, 0.68, "p", "p", "t"], [-2.27, 0.38, 0.72, 0.74, 0.78, 0.6],
    ],
  },
  taxi: undefined as never,
  suv: {
    l: 4.7, w: 1.84, r: 0.37, axles: [1.42, -1.34], clad: true, rails: true, mirror: [1.16, 0.84], seams: [0.74, -0.24, -1.02], grille: [0.76, 0.26, 0.96], cuts: [
      [2.34, 0.42, 0.74, 0.92, 0.96, 0.66, "p", "p", "h"], [2.25, 0.32, 0.87, 1, 1.06, 0.76, "p", "p", "h"], [1.98, 0.3, 0.92, 1.04, 1.12, 0.8, "p", "p"], [1.08, 0.3, 0.92, 1.07, 1.15, 0.81, "g", "g"],
      [0.42, 0.3, 0.92, 1.08, 1.7, 0.7, "g", "p"], [0.1, 0.3, 0.92, 1.09, 1.77, 0.7, "g", "p"], [-0.28, 0.3, 0.92, 1.1, 1.79, 0.7, "b", "p"], [-0.36, 0.3, 0.92, 1.1, 1.79, 0.7, "g", "p"], [-1.06, 0.3, 0.92, 1.11, 1.79, 0.69, "b", "p"],
      [-1.14, 0.3, 0.92, 1.11, 1.79, 0.69, "g", "p"], [-1.8, 0.32, 0.91, 1.13, 1.76, 0.67, "p", "p", "t"], [-2.0, 0.34, 0.9, 1.13, 1.73, 0.66, "p", "g", "t"], [-2.26, 0.4, 0.85, 1.08, 1.15, 0.72, "p", "p", "t"], [-2.34, 0.48, 0.78, 0.9, 0.95, 0.66],
    ],
  },
};
BODIES.taxi = { ...BODIES.sedan, lampRoof: true };

function car(b: Body): Model {
  const paint = new Solid(), glass = new Solid(), trim = new Solid(), lamp = new Solid(), m: Model = { paint, glass, trim, lamp }, arch = b.r + 0.065;
  // Where the wheels stand the body's lower edge follows their round.
  const zs = new Set(b.cuts.map((c) => c[0]));
  for (const a of b.axles) for (let i = 0; i <= 6; i++) zs.add(+(a + Math.cos((i / 6) * Math.PI) * arch).toFixed(3));
  const rings = [...zs].sort((p, q) => q - p).map((z) => {
    let k = b.cuts.findIndex((c, i) => i === b.cuts.length - 1 || (z <= c[0] && z > b.cuts[i + 1]![0]));
    if (k < 0) k = 0;
    const p = b.cuts[k]!, q = b.cuts[Math.min(k + 1, b.cuts.length - 1)]!, u = p === q ? 0 : (p[0] - z) / (p[0] - q[0]), v = (i: 1 | 2 | 3 | 4 | 5) => p[i] + (q[i] - p[i]) * u;
    let low = v(1);
    const half = v(2), belt = v(3), top = v(4), crown = v(5), rise = top - belt;
    for (const a of b.axles) if (Math.abs(z - a) < arch - 0.001) low = Math.max(low, b.r + Math.sqrt(arch ** 2 - (z - a) ** 2));
    const sill = Math.min(low + 0.1, belt - 0.16), waist = Math.max(sill + 0.04, belt - 0.2), eave = belt + Math.max(0.02, rise - 0.1);
    const pts: [number, number][] = [[half - 0.05, low], [half - 0.005, sill], [half, waist], [half - 0.035, belt], [half - 0.06, belt + 0.015], [crown, eave], [crown - Math.min(0.12, 0.05 + rise * 0.12), Math.max(eave + 0.005, top - 0.025)], [0, top]];
    return { z, pts, cut: p };
  });
  const skin = (j: number, c: Cut): [Solid, Tint] => {
    if (j === 0) return b.clad ? [trim, BLACK] : [paint, WHITE];
    if (j === 2 && c[8]) return [lamp, c[8] === "h" ? HEAD : TAIL];
    if (j === 3) return [trim, BLACK];
    if (j === 4) return c[6] === "g" ? [glass, WHITE] : c[6] === "b" ? [trim, BLACK] : c[8] === "t" && c[7] !== "g" && c[4] - c[3] > 0.4 ? [lamp, TAIL] : [paint, WHITE];
    return j === 6 && c[7] === "g" ? [glass, WHITE] : [paint, WHITE];
  };
  for (let i = 1; i < rings.length; i++) {
    const f = rings[i - 1]!, r = rings[i]!;
    for (let j = 0; j < 7; j++) {
      const [s, t] = skin(j, f.cut), a = f.pts[j]!, c = r.pts[j]!, d = r.pts[j + 1]!, e = f.pts[j + 1]!;
      s.quad([a[0], a[1], f.z], [c[0], c[1], r.z], [d[0], d[1], r.z], [e[0], e[1], f.z], t);
      s.quad([-e[0], e[1], f.z], [-d[0], d[1], r.z], [-c[0], c[1], r.z], [-a[0], a[1], f.z], t);
    }
  }
  for (const [g, dir] of [[rings[0]!, 1], [rings[rings.length - 1]!, -1]] as const) for (let j = 0; j < 7; j++) {
    const [x0, y0] = g.pts[j]!, [x1, y1] = g.pts[j + 1]!, z = g.z;
    if (j !== 2) { (j ? paint : trim).quad([-x0 * dir, y0, z], [x0 * dir, y0, z], [x1 * dir, y1, z], [-x1 * dir, y1, z], j ? WHITE : BLACK); continue; }
    // The lamps come round the corner to the front and the back.
    const cut = x0 * 0.68, e = x0 * dir, f = x1 * dir, c = cut * dir;
    lamp.quad([c, y0, z], [e, y0, z], [f, y1, z], [c, y1, z], dir > 0 ? HEAD : TAIL); lamp.quad([-e, y0, z], [-c, y0, z], [-c, y1, z], [-f, y1, z], dir > 0 ? HEAD : TAIL); paint.quad([-c, y0, z], [c, y0, z], [c, y1, z], [-c, y1, z]);
  }
  // Under and inside: dark, or one looks through the arches to the street.
  trim.box(b.w - 0.42, 0.5, b.l - 0.5, [0, 0.5, 0], DARK);
  for (const z of b.axles) for (const sd of [1, -1] as const) wheel(trim, sd * (b.w / 2 - 0.012), z, b.r, 0.2, sd);
  const nose = b.l / 2, [gy, gh, gw] = b.grille;
  trim.box(gw, gh, 0.05, [0, gy, nose - 0.02], BLACK).box(gw * 0.92, 0.018, 0.02, [0, gy + gh * 0.2, nose + 0.01], STEEL).box(gw * 1.1, 0.09, 0.05, [0, b.cuts[0]![1] + 0.06, nose - 0.02], BLACK);
  plate(trim, gy - gh / 2 - 0.02, nose + 0.012, 1); plate(trim, b.cuts[b.cuts.length - 1]![3] - 0.14, -nose - 0.012, -1);
  trim.box(b.w * 0.7, 0.14, 0.05, [0, b.cuts[b.cuts.length - 1]![1] + 0.08, -nose + 0.01], BLACK);
  const [my, mz] = b.mirror, half = b.w / 2;
  for (const sd of [1, -1]) {
    paint.add(new THREE.SphereGeometry(0.1, 8, 6), M(sd * (half + 0.09), my, mz, 0, 0, 0, 1.05, 0.72, 0.6)); trim.box(0.12, 0.03, 0.05, [sd * (half - 0.005), my - 0.05, mz], BLACK);
    for (const z of b.seams) { const base = b.cuts[3]![3]; trim.box(0.012, base - 0.34, 0.012, [sd * (half - 0.005), 0.32 + (base - 0.34) / 2, z], DARK); if (z !== b.seams[0]) trim.box(0.03, 0.025, 0.16, [sd * (half - 0.008), base - 0.1, z + 0.16], GREY); }
    if (b.rails) trim.box(0.04, 0.04, 1.9, [sd * 0.62, 1.83, -0.75], STEEL);
    lamp.box(0.12, 0.05, 0.03, [sd * (half - 0.26), b.cuts[0]![1] + 0.08, nose - 0.02], HEAD);
  }
  // A wiper, and the taxi's lamp on its roof.
  trim.add(new THREE.BoxGeometry(0.5, 0.012, 0.02), M(-0.2, b.cuts[3]![4] + 0.05, b.cuts[3]![0] - 0.06, 0, 0, 0.06), BLACK);
  if (b.lampRoof) lamp.box(0.42, 0.13, 0.16, [0, 1.53, -0.1], AMBER);
  ground(m, b.l, b.w);
  return m;
}

/** A six-sided limb through points, thicker or thinner along the way. */
function limb(out: Solid, pts: readonly (readonly [x: number, y: number, z: number, r: number, flat?: number])[], color: Tint, around = 6): void {
  const up = new THREE.Vector3(0, 0, 1), side = new THREE.Vector3(), over = new THREE.Vector3();
  const rings = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(pts.length - 1, i + 1)]!, d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    side.crossVectors(d, up);
    if (side.lengthSq() < 0.01) side.set(1, 0, 0);
    side.normalize(); over.crossVectors(side, d);
    return Array.from({ length: around }, (_, k): V => { const t = (k / around) * Math.PI * 2, u = Math.cos(t) * p[3], v = Math.sin(t) * p[3] * (p[4] ?? 1); return [p[0] + side.x * u + over.x * v, p[1] + side.y * u + over.y * v, p[2] + side.z * u + over.z * v]; });
  });
  for (let i = 1; i < rings.length; i++) for (let k = 0; k < around; k++) { const n = (k + 1) % around; out.quad(rings[i - 1]![k]!, rings[i]![k]!, rings[i]![n]!, rings[i - 1]![n]!, color); }
  for (const [r, dir] of [[rings[0]!, 1], [rings[rings.length - 1]!, -1]] as const) for (let k = 1; k + 1 < around; k += 2) { const q = [r[0]!, r[k]!, r[k + 1]!, r[(k + 2) % around]!] as const; if (dir > 0) out.quad(q[0], q[1], q[2], q[3], color); else out.quad(q[3], q[2], q[1], q[0], color); }
}

/** A person sitting astride: jacket in the rider's own colour, trousers, shoes, hands, a helmet with a visor. */
function rider(m: Model, z: number, hands: boolean): void {
  const { coat, helmet, trim, glass } = m, SKIN = tint(0x9a6a48), JEANS = tint(0x2c3444), y = hands ? 0 : 0.07;
  limb(coat!, [[0, 0.8 + y, z - 0.06, 0.17, 0.8], [0, 1 + y, z - 0.05, 0.165, 0.72], [0, 1.22 + y, z + 0.01, 0.205, 0.62], [0, 1.36 + y, z + 0.04, 0.15, 0.62], [0, 1.41 + y, z + 0.05, 0.07]], WHITE, 8);
  limb(trim!, [[0, 1.38 + y, z + 0.05, 0.055], [0, 1.5 + y, z + 0.07, 0.055]], SKIN);
  helmet!.add(new THREE.SphereGeometry(0.142, 10, 7), M(0, 1.57 + y, z + 0.07, 0, 0, 0, 0.94, 1, 1.08));
  glass!.add(new THREE.SphereGeometry(0.147, 8, 3, Math.PI * 0.2, Math.PI * 0.6, Math.PI * 0.38, Math.PI * 0.24), M(0, 1.57 + y, z + 0.075, 0, 0, 0, 0.94, 1, 1.08));
  for (const sd of [1, -1]) {
    const grip: V = hands ? [sd * 0.29, 1.03, z + 0.6] : [sd * 0.17, 0.98, z + 0.34];
    limb(coat!, [[sd * 0.17, 1.3 + y, z + 0.03, 0.07], [sd * 0.25, 1.08 + y, z + (hands ? 0.16 : 0.05), 0.056], [grip[0], grip[1] + 0.01, grip[2] - 0.06, 0.042]], WHITE);
    trim!.add(new THREE.SphereGeometry(0.045, 5, 4), M(...grip), SKIN);
    limb(trim!, [[sd * 0.09, 0.82 + y, z - 0.02, 0.095], [sd * (hands ? 0.17 : 0.24), 0.78 + y, z + 0.38, 0.078], [sd * (hands ? 0.14 : 0.23), 0.4 + y, z + (hands ? 0.36 : 0.22), 0.05]], JEANS);
    trim!.box(0.09, 0.08, 0.25, [sd * (hands ? 0.14 : 0.23), 0.35 + y, z + (hands ? 0.42 : 0.28)], BLACK);
  }
}
/** The automatic scooter everybody rides here. `two`: with a passenger. */
function scooter(two: boolean): Model {
  const m: Model = { paint: new Solid(), glass: new Solid(), trim: new Solid(), lamp: new Solid(), coat: new Solid(), helmet: new Solid() }, { paint, trim, lamp } = m;
  for (const [z, w] of [[0.64, 0.045], [-0.62, 0.055]] as const) { trim!.add(new THREE.TorusGeometry(0.225, w, 5, 12).rotateY(Math.PI / 2), [0, 0.27, z], RUBBER).add(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 10).rotateZ(Math.PI / 2), [0, 0.27, z], GREY); }
  // The tail and the seat, the board for the feet, the shield, the front fender.
  limb(paint!, [[0, 0.72, -0.94, 0.05], [0, 0.66, -0.7, 0.14, 0.7], [0, 0.6, -0.4, 0.17, 0.95], [0, 0.52, -0.1, 0.15, 0.9], [0, 0.36, 0.06, 0.14, 0.5]], WHITE, 8);
  limb(trim!, [[0, 0.79, -0.82, 0.09, 0.5], [0, 0.78, -0.5, 0.15, 0.4], [0, 0.75, -0.2, 0.13, 0.42], [0, 0.71, -0.06, 0.07, 0.5]], BLACK, 8);
  trim!.box(0.32, 0.07, 0.42, [0, 0.31, 0.2], BLACK).box(0.14, 0.2, 0.5, [0.1, 0.32, -0.5], GREY).box(0.09, 0.1, 0.42, M(-0.15, 0.36, -0.62, 0.12), STEEL);
  limb(paint!, [[0, 0.32, 0.36, 0.16, 0.45], [0, 0.55, 0.42, 0.19, 0.4], [0, 0.82, 0.36, 0.17, 0.45], [0, 0.97, 0.32, 0.11, 0.6]], WHITE, 8);
  limb(paint!, [[0, 0.44, 0.86, 0.05, 0.5], [0, 0.55, 0.68, 0.075, 0.45], [0, 0.47, 0.44, 0.06, 0.5]], WHITE);
  limb(trim!, [[0, 0.8, 0.42, 0.035], [0, 0.28, 0.64, 0.035]], STEEL);
  trim!.add(new THREE.CylinderGeometry(0.016, 0.016, 0.62, 6).rotateZ(Math.PI / 2), [0, 1.02, 0.34], BLACK).box(0.17, 0.1, 0.012, [0, 0.6, -0.97], PLATE).box(0.12, 0.035, 0.006, [0, 0.6, -0.978], INK);
  lamp!.box(0.17, 0.1, 0.06, M(0, 0.96, 0.43, -0.25), HEAD).box(0.18, 0.07, 0.05, [0, 0.72, -0.95], TAIL);
  for (const sd of [1, -1]) { trim!.add(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 4), M(sd * 0.2, 1.12, 0.34, 0, 0, -sd * 0.35), BLACK).add(new THREE.SphereGeometry(0.055, 5, 4), M(sd * 0.25, 1.22, 0.34, 0, 0, 0, 1.15, 0.8, 0.35), BLACK); }
  rider(m, -0.26, true);
  if (two) rider(m, -0.66, false);
  ground(m, 1.8, 0.5, 6);
  return m;
}

/** The small box truck: a black cab under a white box, as in the photo of the station. */
function truck(): Model {
  const paint = new Solid(), glass = new Solid(), trim = new Solid(), lamp = new Solid(), m: Model = { paint, glass, trim, lamp }, { l, w } = SIZE.truck, nose = l / 2;
  const cab = [[nose, 0.42, 0.78, 1.18, 1.2, 0.7], [nose - 0.08, 0.36, 0.86, 1.2, 1.24, 0.76], [nose - 0.36, 0.34, 0.88, 1.22, 1.98, 0.72], [nose - 0.5, 0.34, 0.88, 1.22, 2.04, 0.72], [nose - 1.35, 0.34, 0.88, 1.22, 2.06, 0.72], [nose - 1.52, 0.34, 0.86, 1.22, 2.02, 0.7]] as const;
  const pts = (c: (typeof cab)[number]) => [[c[2] - 0.03, c[1]], [c[2], 0.6], [c[2], c[3]], [c[5], c[4] - 0.08], [c[5] - 0.1, c[4]], [0, c[4] + 0.01]] as const;
  for (let i = 1; i < cab.length; i++) for (let j = 0; j < 5; j++) {
    const f = pts(cab[i - 1]!), r = pts(cab[i]!), zf = cab[i - 1]![0], zr = cab[i]![0], s = (j === 2 && i > 1 && i < 5) || (i === 2 && j === 4) ? glass : paint;
    s.quad([...f[j]!, zf], [...r[j]!, zr], [...r[j + 1]!, zr], [...f[j + 1]!, zf]);
    s.quad([-f[j + 1]![0], f[j + 1]![1], zf], [-r[j + 1]![0], r[j + 1]![1], zr], [-r[j]![0], r[j]![1], zr], [-f[j]![0], f[j]![1], zf]);
  }
  const f = pts(cab[0]!), b = pts(cab[5]!);
  for (let j = 0; j < 5; j++) { paint.quad([-f[j]![0], f[j]![1], nose], [f[j]![0], f[j]![1], nose], [f[j + 1]![0], f[j + 1]![1], nose], [-f[j + 1]![0], f[j + 1]![1], nose]); paint.quad([b[j]![0], b[j]![1], cab[5]![0]], [-b[j]![0], b[j]![1], cab[5]![0]], [-b[j + 1]![0], b[j + 1]![1], cab[5]![0]], [b[j + 1]![0], b[j + 1]![1], cab[5]![0]]); }
  // The box with its aluminium edges, yellow reflectors on the corners, the chassis.
  const box = tint(0xe6e8e8), h = 1.95, len = l - 1.68, zc = -nose + len / 2, y = 0.86 + h / 2;
  trim.box(w, h, len, [0, y, zc], box);
  for (const sx of [1, -1]) for (const sy of [1, -1]) trim.box(0.06, 0.06, len + 0.03, [sx * (w / 2 - 0.02), y + sy * (h / 2 - 0.02), zc], STEEL);
  for (const sx of [1, -1]) for (const z of [-nose, -nose + len]) { trim.box(0.06, h, 0.06, [sx * (w / 2 - 0.02), y, z], STEEL); for (const sy of [1, -1]) trim.box(0.2, 0.05, 0.02, [sx * (w / 2 - 0.16), y + sy * (h / 2 - 0.12), z - 0.03], AMBER); }
  trim.box(0.02, h - 0.1, 0.02, [0, y, -nose - 0.012], GREY).box(0.7, 0.24, l - 0.5, [0, 0.62, -0.1], DARK).box(w - 0.1, 0.1, 0.08, [0, 0.52, -nose + 0.05], BLACK).box(1.06, 0.2, 0.04, [0, 0.74, nose + 0.012], BLACK).box(1.7, 0.18, 0.1, [0, 0.46, nose - 0.02], GREY);
  for (const sd of [1, -1] as const) {
    wheel(trim, sd * 0.86, nose - 0.82, 0.37, 0.2, sd); wheel(trim, sd * 0.9, -nose + 1.25, 0.37, 0.36, sd);
    lamp.box(0.26, 0.17, 0.05, [sd * 0.66, 0.74, nose], HEAD).box(0.24, 0.1, 0.04, [sd * 0.72, 0.62, -nose - 0.005], TAIL);
    trim.box(0.05, 0.3, 0.16, [sd * 1.02, 1.42, nose - 0.3], BLACK).box(0.22, 0.02, 0.02, [sd * 0.92, 1.56, nose - 0.3], BLACK);
  }
  plate(trim, 0.48, nose + 0.04, 1); plate(trim, 0.62, -nose - 0.02, -1);
  ground(m, l, w);
  return m;
}

/** A corridor 13 bus: high floor, doors to the platform on its right, the cooling units on its roof, "13" over the windscreen. */
function bus(): Model {
  const paint = new Solid(), glass = new Solid(), trim = new Solid(), lamp = new Solid(), sign = new Solid(), m: Model = { paint, glass, trim, lamp, sign }, { l, w } = SIZE.bus, nose = l / 2, half = w / 2;
  const BLUE = tint(0x1d55a8), ROOF = tint(0xeef0f1), axles = [3.4, -2.9], r = 0.48, arch = r + 0.08;
  // From the front back: how far in the sides are, how low the skirt; the ends are rounded, the sides are straight.
  const zs = new Set<number>([nose, nose - 0.06, nose - 0.2, nose - 0.5, nose - 1.3, -nose + 1.1, -nose + 0.4, -nose + 0.14, -nose]);
  for (const a of axles) for (let i = 0; i <= 6; i++) zs.add(+(a + Math.cos((i / 6) * Math.PI) * arch).toFixed(3));
  const rings = [...zs].sort((a, b) => b - a).map((z) => {
    const e = Math.min(nose - z, z + nose), k = e >= 0.5 ? 0 : (1 - e / 0.5) ** 2, x = half - k * (z > 0 ? 0.24 : 0.12), rake = z > 0 ? k * 0.1 : 0;
    let low = 0.34 + k * 0.05;
    for (const a of axles) if (Math.abs(z - a) < arch - 0.001) low = Math.max(low, r + Math.sqrt(arch ** 2 - (z - a) ** 2));
    return { z, pts: [[x - 0.03, low], [x, Math.max(low + 0.02, 0.62)], [x, 1.32], [x - 0.02, 1.36], [x - 0.05, 2.5], [x - 0.05, 2.62], [x - 0.09, 2.94], [x - 0.3, 3.08 - rake], [0, 3.12 - rake]] as [number, number][] };
  });
  const skin = (j: number, z: number): [Solid, Tint] => {
    const end = z > nose - 0.9 || z < -nose + 1;
    if (j === 3 || j === 2) return j === 2 ? [trim, BLACK] : [glass, WHITE];
    if (j === 4) return [trim, BLACK];
    if (j >= 5) return end ? [trim, BLUE] : [trim, ROOF];
    return end ? [trim, BLUE] : [paint, WHITE];
  };
  for (let i = 1; i < rings.length; i++) for (let j = 0; j < 8; j++) {
    const f = rings[i - 1]!, b = rings[i]!, [s, t] = skin(j, f.z), a = f.pts[j]!, c = b.pts[j]!, d = b.pts[j + 1]!, e = f.pts[j + 1]!;
    s.quad([a[0], a[1], f.z], [c[0], c[1], b.z], [d[0], d[1], b.z], [e[0], e[1], f.z], t);
    s.quad([-e[0], e[1], f.z], [-d[0], d[1], b.z], [-c[0], c[1], b.z], [-a[0], a[1], f.z], t);
  }
  // The ends: windscreen down to the driver's knees, the board above it; behind, a smaller window over the engine's grille.
  for (const [g, dir] of [[rings[0]!, 1], [rings[rings.length - 1]!, -1]] as const) for (let j = 0; j < 8; j++) {
    const [x0, y0] = g.pts[j]!, [x1, y1] = g.pts[j + 1]!, z = g.z, pane = j === 3 || j === 2;
    (pane ? glass : trim).quad([-x0 * dir, y0, z], [x0 * dir, y0, z], [x1 * dir, y1, z], [-x1 * dir, y1, z], pane ? WHITE : j === 4 || j === 5 ? BLACK : BLUE);
  }
  trim.box(1.94, 0.02, 0.02, [0, 1.36, nose + 0.005], BLACK).box(1.9, 0.44, 0.03, [0, 1.12, nose + 0.002], BLACK).box(1.5, 0.5, 0.03, [0, 0.95, -nose - 0.002], BLACK);
  for (let i = 0; i < 4; i++) trim.box(1.4, 0.03, 0.02, [0, 0.8 + i * 0.1, -nose - 0.02], GREY);
  for (const s of [-0.34, 0.34]) trim.add(new THREE.BoxGeometry(0.62, 0.015, 0.02), M(s, 1.5, nose + 0.02, 0, 0, 0.12), BLACK);
  sign.quad([-0.62, 2.62, nose - 0.005], [0.62, 2.62, nose - 0.005], [0.62, 2.88, nose - 0.03], [-0.62, 2.88, nose - 0.03], WHITE, [0, 0, 1, 0, 1, 1, 0, 1]);
  sign.quad([0.4, 2.6, -nose - 0.012], [-0.4, 2.6, -nose - 0.012], [-0.4, 2.8, -nose - 0.012], [0.4, 2.8, -nose - 0.012], WHITE, [0.18, 0, 0.82, 0, 0.82, 1, 0.18, 1]);
  // Window posts, the doors: two wide ones to the platform on the right, one low one by the driver on the left.
  for (let z = -4.9; z < 5; z += 1.42) for (const sd of [1, -1]) trim.box(0.02, 1.14, 0.07, M(sd * (half - 0.028), 1.93, z, 0, 0, sd * 0.026), BLACK);
  for (const z of [1.35, -1.05]) { glass.box(0.03, 1.72, 1.7, [-half + 0.005, 1.86, z]); for (const [dz, dy, sy, sz] of [[0, 0, 1.78, 0.05], [-0.87, 0, 1.78, 0.06], [0.87, 0, 1.78, 0.06], [0, 0.88, 0.06, 1.8], [0, -0.87, 0.07, 1.8]] as const) trim.box(0.05, sy, sz, [-half, 1.86 + dy, z + dz], STEEL); }
  glass.box(0.03, 1.95, 0.95, [half - 0.015, 1.5, nose - 1.35]); for (const dz of [-0.5, 0, 0.5]) trim.box(0.04, 2.02, 0.05, [half - 0.008, 1.5, nose - 1.35 + dz], BLACK);
  // On the roof: the cooling unit with its fans, a hatch.
  trim.box(1.7, 0.22, 2.7, [0, 3.2, 1.1], ROOF).box(1.5, 0.16, 1.5, [0, 3.18, -3.2], ROOF).box(0.7, 0.06, 0.7, [0, 3.14, -1.4], STEEL);
  for (const z of [0.25, 1.1, 1.95]) for (const x of [-0.42, 0.42]) trim.add(new THREE.CylinderGeometry(0.27, 0.27, 0.03, 10), [x, 3.32, z], GREY);
  trim.box(w - 0.4, 0.5, l - 0.7, [0, 0.72, 0], DARK);
  for (const sd of [1, -1] as const) {
    for (const z of axles) wheel(trim, sd * (half - 0.03), z, r, 0.3, sd, 14, 8);
    lamp.box(0.34, 0.16, 0.06, [sd * 0.84, 0.74, nose - 0.01], HEAD).box(0.13, 0.42, 0.05, [sd * 1.02, 1.1, -nose + 0.01], TAIL).box(0.2, 0.06, 0.04, [sd * 0.95, 2.9, -nose + 0.02], TAIL);
    trim.box(0.06, 0.42, 0.18, [sd * (half + 0.12), 2.1, nose + 0.12], BLACK).add(new THREE.BoxGeometry(0.05, 0.05, 0.42), M(sd * (half + 0.02), 2.42, nose - 0.02, 0, sd * 0.5), BLACK);
  }
  plate(trim, 0.5, nose + 0.01, 1); plate(trim, 0.55, -nose - 0.02, -1);
  ground(m, l, w, 11);
  return m;
}

export type Look = Exclude<Kind, "bike"> | "solo" | "duo";
export const buildModels = (): Record<Look, Model> => ({
  mpv: car(BODIES.mpv), hatch: car(BODIES.hatch), sedan: car(BODIES.sedan), taxi: car(BODIES.taxi), suv: car(BODIES.suv), truck: truck(), bus: bus(), solo: scooter(false), duo: scooter(true),
});
