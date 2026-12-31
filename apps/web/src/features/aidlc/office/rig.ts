import * as THREE from "three";
import { HIP_X, dress, legSeat, shoe, slight, under, type Molds } from "./clothes";
import { EYE, brow, coif, eye, eyeAt, faceZ, mouth, sculpt, skull, type Face, type Hair } from "./face";
import { STEPS, handShapes, hands } from "./hand";
import { creases, layer, solve, type Layer, type Stance } from "./limbs";
import { Mold, bump, clamp, flesh, ink, mix as part, noise, smooth, stuffs, through, tint, type P3, type Stuff } from "./mold";
import type { Kit } from "./outside";
import type { Shapes } from "./shapes";

/**
 * The office's people (PRD §12.12.6): clay figures with big round heads (2.23 tall, between five and six heads, against a desk 0.96 high),
 * a round clay face, hands of their own shape, smart casual in real cloth, agents in their role's colour with an ID badge, people
 * neutral. Trunk and clothes are clothes.ts, the head face.ts, the hands hand.ts, arms and legs limbs.ts. Poses are pure
 * functions of time (`pose`), so a still frame is always the same picture; the rig keeps the bones' lengths wherever a pose can be reached.
 */
type V3 = [number, number, number];
type Side = -1 | 1;
const SIDES: readonly Side[] = [-1, 1];
export interface Joints {
  hipY: number; knee: Record<Side, V3>; ank: Record<Side, V3>; el: Record<Side, V3>; wr: Record<Side, V3>;
  toe?: Record<Side, number>; pitch?: number; yaw?: number; roll?: number; mouth?: number;
  blink?: boolean; lookX?: number; lookY?: number; breath?: number; brow?: number;
  /** How far the trunk leans forward from the hips, in radians; the head keeps looking where `pitch` says. */
  lean?: number;
  /** How far each hand is closed (0 flat, 1 a fist), and how far it is turned from palm down to thumb up (a quarter turn) and palm up. */
  grip?: Record<Side, number>; turn?: Record<Side, number>;
}
export interface Look {
  skin: number; shirt: number; collar: "shirt" | "polo" | "crew"; pants: number; shoes: number; kind: "loafer" | "sneaker"; hair: number;
  style: Hair; jacket?: number; sleeve?: number; long?: boolean; placket?: boolean; knit?: boolean;
  knitJ?: boolean; belt?: number; glasses?: number; phones?: number; badge?: boolean;
  /** Their own features (face.ts). */
  face?: Face;
  /** Works with a handle: the right hand is closed whatever the pose. */
  handle?: boolean;
  /** Under a cap: the hair lies flat. */
  capped?: boolean;
}
export type CastKey = "owner" | "approver" | "sa" | "arch" | "design" | "se" | "security" | "ob" | "qa";
/** The mockup's cast (§12.12.6): humans in a blazer or oxford shirt, agents in their role colour as polo, oxford, knit or cardigan. */
export const CAST: Record<CastKey, Look> = {
  owner: { skin: 0xf1c6a2, shirt: 0xf3ede2, collar: "shirt", jacket: 0x707684, sleeve: 0x707684, long: true, pants: 0x3e4350, shoes: 0x4a2e1f, kind: "loafer", hair: 0x4a2e1f, style: "bun", face: { wide: 0.97, jaw: 0.94, nose: 0.94, brow: 0.78 } },
  approver: { skin: 0xc8946c, shirt: 0xcfe0f3, collar: "shirt", placket: true, long: true, pants: 0x2f3a52, shoes: 0x6a3f22, kind: "loafer", belt: 0x3a2618, hair: 0x1d1714, style: "short", face: { wide: 1.02, jaw: 1.08, nose: 1.08, brow: 1.2 } },
  sa: { skin: 0xe2b38e, shirt: 0x8a7cf2, collar: "shirt", placket: true, long: true, pants: 0x34363f, shoes: 0x2a2220, kind: "loafer", belt: 0x1e1a18, hair: 0x231a1a, style: "long", glasses: 0x1d1a1a, badge: true, face: { wide: 0.96, jaw: 0.92, nose: 0.92, brow: 0.8 } },
  arch: { skin: 0xb98563, shirt: 0x2fa3a3, collar: "polo", pants: 0xc4b089, shoes: 0x6a3f22, kind: "loafer", belt: 0x3a2618, hair: 0x3a3a3a, style: "short", glasses: 0x6a6a6a, badge: true, face: { wide: 1, jaw: 1.03, nose: 1.12, brow: 1.1 } },
  design: { skin: 0xf3d0b4, shirt: 0xf4f1ec, collar: "crew", jacket: 0xe86fa8, sleeve: 0xe86fa8, knitJ: true, long: true, pants: 0x3e4350, shoes: 0xf4f4f2, kind: "sneaker", hair: 0x2a1a2a, style: "bangs", badge: true, face: { wide: 0.98, jaw: 0.9, nose: 0.88, brow: 0.78 } },
  se: { skin: 0xd09a72, shirt: 0x3fae74, collar: "polo", pants: 0xbfae8c, shoes: 0xf4f4f2, kind: "sneaker", belt: 0x3a2618, hair: 0x2a1a12, style: "quiff", glasses: 0x111111, phones: 0x2a2630, badge: true, face: { wide: 0.98, jaw: 1, nose: 1.02, brow: 1.1 } },
  security: { skin: 0xa8754f, shirt: 0xc2413a, collar: "crew", long: true, knit: true, pants: 0x3a3d46, shoes: 0x2a2220, kind: "loafer", hair: 0x111111, style: "crop", badge: true, face: { wide: 1.03, jaw: 1.1, nose: 1.14, brow: 1.2 } },
  ob: { skin: 0xb98563, shirt: 0x5d7f9e, collar: "polo", pants: 0x343c4a, shoes: 0x2a2a2e, kind: "sneaker", belt: 0x222222, hair: 0x1a1410, style: "crop", face: { wide: 1.01, jaw: 1.02, nose: 1.1, brow: 1.05 }, handle: true },
  qa: { skin: 0xf3d0b4, shirt: 0x4a86e0, collar: "shirt", placket: true, pants: 0xc9b894, shoes: 0x6a3f22, kind: "loafer", belt: 0x3a2618, hair: 0xb8642e, style: "waves", badge: true, face: { wide: 0.99, jaw: 1, nose: 0.98, brow: 1.05 } },
};

export interface Rig { g: THREE.Group; /** The trunk, its origin where the hips turn. */ body: THREE.Group; head: THREE.Group; neck: THREE.Object3D; apply(J: Joints): void; hand: THREE.Group; handL: THREE.Group }

/** Where the limbs start on the trunk, and the length of their bones. */
const HIP = { x: HIP_X, y: 0.115 } as const, SHOULDER = 0.748;
const UPPER = 0.4, FORE = 0.345, THIGH = 0.512, SHANK = 0.498, ELBOW = UPPER / (UPPER + FORE), KNEE = THIGH / (THIGH + SHANK);
const HEAD = { y: 1.09, z: -0.012, nape: -0.13, back: 0.025 } as const;

const BARE = through([[0, 0.056], [0.15, 0.058], [0.3, 0.054], [0.45, 0.046], [0.54, 0.043], [0.63, 0.0475], [0.73, 0.045], [0.86, 0.0345], [0.94, 0.0302], [1, 0.0278]]);
const SLEEVE = through([[0, 0.07], [0.09, 0.076], [0.25, 0.071], [0.45, 0.063], [0.54, 0.061], [0.7, 0.058], [0.88, 0.05], [0.94, 0.044], [1, 0.042]]);
const SHORT = through([[0, 0.071], [0.1, 0.077], [0.24, 0.076], [0.35, 0.078]]);
const LEG = through([[0, 0.091], [0.06, 0.1], [0.12, 0.1055], [0.3, 0.096], [0.45, 0.083], [0.507, 0.079], [0.62, 0.077], [0.78, 0.072], [0.92, 0.069], [1.05, 0.07]]);

/** What covers the arms and the legs, by what it is made of. */
function covers(o: Look): { stuff: Stuff; arm: boolean; L: Layer }[] {
  const k = slight(o) ? 1.18 : 1.34, seed = (o.shirt % 89) / 5, skin = flesh(o.skin), shirt = ink(o.shirt), out: { stuff: Stuff; arm: boolean; L: Layer }[] = [], c = new THREE.Color();
  const pants = ink(o.pants), P = creases(KNEE, seed, 0.0042, 0.007), leg = slight(o) ? 1.24 : 1.3;
  out.push({ stuff: "twill", arm: false, L: {
    from: 0, to: 1.035, along: 27, around: 22, seat: { at: legSeat(o), to: 0.15, under: under(o) }, hem: true, uv: [6, 16],
    // The calf at the back, the crease pressed in front, the slack that lies on the shoe.
    r: (t, a) => LEG(t, 1) * leg + 0.004 * bump(t, 0.68, 0.1) * Math.max(0, -Math.cos(a)) + 0.016 * bump(t, 0.16, 0.1) * Math.max(0, -Math.cos(a)) + 0.016 * bump(t, 0.07, 0.11) * Math.max(0, Math.cos(a)) + 0.0028 * bump(Math.sin(a / 2), 0, 0.16) * smooth(0.12, 0.3, t) + P.still(t, a) * (0.8 + 1.4 * smooth(0.8, 1, t)) + 0.0035 * smooth(0.88, 0.95, t) * Math.cos(t * 150 + Math.cos(a)) * (t < 1.02 ? 1 : 0),
    fold: P.bent, colour: (t, a) => c.copy(pants).multiplyScalar(1 + 0.05 * noise(t * 9, Math.cos(a) * 2, seed) - (t > 1.02 ? 0.12 : 0)),
  } });
  const A = creases(ELBOW, seed + 2, 0.0036, 0.007), knit = !!(o.jacket ? o.knitJ : o.knit), cloth: Stuff = o.jacket ? (o.knitJ ? "knit" : "wool") : o.knit ? "knit" : o.collar === "polo" ? "pique" : "cotton";
  if (o.long) {
    const main = ink(o.sleeve ?? o.shirt), thick = o.jacket ? 0.012 : o.knit ? 0.005 : 0, end = o.jacket && !o.knitJ ? 0.94 : 0.985, cuffAt = end - (knit ? 0.085 : 0.075);
    out.push({ stuff: cloth, arm: true, L: {
      from: 0, to: end, along: 28, around: 18, cap: true, hem: true, uv: knit ? [9, 18] : [5.5, 11],
      r: (t, a) => {
        const cuff = o.jacket && !o.knitJ ? 0 : smooth(cuffAt - 0.006, cuffAt + 0.004, t), slack = 0.0055 * bump(t, cuffAt - 0.035, 0.03);
        return part(SLEEVE(t, 1) * k + thick + A.still(t, a) + slack, 0.0435 * part(k, 1, 0.4) + thick * 0.6 + (knit ? 0.0012 * Math.cos(a * 10) : 0), cuff);
      },
      fold: A.bent, colour: (t, a) => c.copy(main).multiplyScalar((1 + 0.045 * noise(t * 8, Math.cos(a) * 2, seed)) * (!o.jacket || o.knitJ ? (Math.abs(t - cuffAt) < 0.012 ? 0.78 : t > cuffAt && knit ? 0.88 : 1) : t > end - 0.008 ? 0.75 : 1)),
    } });
    if (o.jacket && !o.knitJ) out.push({ stuff: "cotton", arm: true, L: { from: 0.9, to: 0.972, along: 3, around: 18, hem: true, uv: [5, 1], r: () => 0.0415 * part(k, 1, 0.4), colour: () => shirt } });
  } else {
    out.push({ stuff: "skin", arm: true, L: {
      from: 0.2, to: 1, along: 26, around: 18, uv: [5, 12],
      r: (t, a) => BARE(t, 1) * k * (1 - 0.1 * smooth(0.8, 1, t) * Math.abs(Math.sin(a))) + 0.003 * bump(t, ELBOW, 0.03) * Math.max(0, Math.cos(a)) ** 3,
      fold: (t, a) => 0.012 * bump(t, ELBOW, 0.05) * Math.max(0, Math.cos(a)) ** 2 + 0.006 * bump(t, 0.36, 0.1) * Math.max(0, -Math.cos(a)), colour: (t, a) => c.copy(skin).multiplyScalar(0.97 + 0.05 * noise(t * 14, Math.cos(a) * 2, 5)),
    } });
    out.push({ stuff: cloth, arm: true, L: {
      from: 0, to: 0.35, along: 13, around: 22, cap: true, hem: true, uv: [6, 12],
      r: (t, a) => SHORT(t, 1) * k + A.still(t, a) * 1.1 + (o.collar === "polo" && t > 0.318 ? -0.0035 : 0), colour: (t) => c.copy(shirt).multiplyScalar(Math.abs(t - 0.318) < 0.012 ? 0.8 : 1),
    } });
  }
  return out;
}

/** What a head carries: glasses on the nose and the ears, headphones. */
function gear(o: Look, m: Mold) {
  const f = o.face ?? {};
  if (o.glasses !== undefined) {
    const c = ink(o.glasses), z = faceZ(EYE.x, EYE.y, f) - 0.016, rx = 0.047, ry = 0.042, y = EYE.y - 0.002;
    for (const s of [-1, 1] as const) {
      m.strand((t) => { const a = t * Math.PI * 2, x = Math.cos(a), q = Math.abs(x) ** 0.8 * Math.sign(x); return [s * (EYE.x + rx * q), y + ry * Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.85, z + 0.012 * q + 0.01 * Math.max(0, q) ** 2]; }, 32, 8, () => [0.0046, 0.0046], () => [0, 0, -1], c);
      const ear = skull(s * 1.5, EYE.y, f), hinge: P3 = [s * (EYE.x + rx), y + 0.008, z + 0.022];
      m.strand((t) => { const u = smooth(0, 0.3, t); return [part(hinge[0], ear[0] + s * 0.004, u), part(hinge[1], EYE.y + 0.02, u) - 0.02 * smooth(0.86, 1, t), part(hinge[2], 0.03, t)]; }, 14, 7, () => [0.0046, 0.0032], () => [s, 0, 0], c);
    }
    m.strand((t) => [part(-EYE.x + rx, EYE.x - rx, t), y + 0.004 + 0.004 * Math.sin(t * Math.PI), z - 0.011], 6, 7, () => [0.0042, 0.0042], () => [0, 0, -1], c);
  }
  if (o.phones !== undefined) {
    const c = ink(o.phones), soft = tint(c, 0.6), light = ink(0x8a8f9c);
    m.strand((t) => { const a = part(-0.12, Math.PI + 0.12, t); return [0.222 * Math.cos(a), EYE.y + 0.01 + 0.233 * Math.sin(a), 0.03]; }, 36, 10, (t) => [0.02 + 0.006 * Math.sin(t * Math.PI), 0.0105], (_t, p) => [p[0], p[1], 0], c);
    for (const s of [-1, 1] as const) {
      const x = 0.187, cup = (r: number, a: number, z: number): P3 => [s * (x + (z - x) * 1.7), EYE.y - 0.016 + r * 1.6 * Math.cos(a), 0.018 + r * 1.45 * Math.sin(a)];
      m.grid(28, 9, (u, v) => { const q = [[0.026, x - 0.004], [0.038, x - 0.006], [0.043, x + 0.004], [0.042, x + 0.013], [0.04, x + 0.0135], [0.0405, x + 0.021], [0.036, x + 0.029], [0.02, x + 0.0315], [0.012, x + 0.0318], [0, x + 0.0318]][Math.round(v * 9)]!; return cup(q[0]!, u * Math.PI * 2 * s, q[1]!); }, { wrap: true, colour: (_u, v) => (v < 0.4 ? soft : v > 0.86 ? light : c) });
    }
  }
}

const ready = new WeakMap<Shapes["sphere"], Map<Look, Rig>>();
/**
 * Everybody of an office made ahead, one to a turn of the page, so that no single wait is long: together they take most of a
 * second. `left` gives the page its turn and says whether nobody waits for the office any more; then this answers true too.
 */
export async function prepareRigs(shapes: Shapes, left: () => Promise<boolean>): Promise<boolean> {
  const done = new Map<Look, Rig>();
  ready.set(shapes.sphere, done);
  stuffs(shapes);
  if (await left()) return true;
  for (const shape of handShapes(shapes)) { shape(); if (await left()) return true; }
  for (const o of [...Object.values(CAST), GUARD_LOOK]) { done.set(o, build(o, shapes)); if (await left()) return true; }
  return false;
}
/** One person, or the one made ahead for this office, who is given out once. */
export function makeRig(o: Look, shapes: Shapes): Rig {
  const had = ready.get(shapes.sphere)?.get(o);
  ready.get(shapes.sphere)?.delete(o);
  return had ?? build(o, shapes);
}
function build(o: Look, shapes: Shapes): Rig {
  const S = stuffs(shapes), g = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group(), f = o.face ?? {}, skin = flesh(o.skin), hairC = ink(o.hair);
  g.add(body);
  const mesh = (p: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, cast = true) => { const x = new THREE.Mesh(geo, m); x.castShadow = cast; x.receiveShadow = true; p.add(x); return x; };
  const of = (p: THREE.Object3D, stuff: Stuff, cast: boolean, fill: (m: Mold) => void) => { const m = new Mold(); fill(m); return m.empty ? null : mesh(p, m.build(), S[stuff], cast); };

  // The trunk, one mesh for each thing it is made of.
  const molds = Object.fromEntries((Object.keys(S) as Stuff[]).map((k) => [k, new Mold()])) as Molds, throat = new Mold();
  dress(o, molds, throat);
  for (const k of Object.keys(molds) as Stuff[]) if (!molds[k].empty) mesh(body, molds[k].build(), S[k], k !== "plain" && k !== "leather");
  const neck = mesh(body, throat.build(), S.skin, false);

  body.add(head);
  const face = new Mold(), smile = new Mold(), inside = new Mold(), ball = new Mold();
  sculpt(face, skin, f, o.style !== "long" && o.style !== "bangs"); eye(ball);
  const speak = mouth(smile, inside, skin, f);
  mesh(head, face.build(), S.skin).name = "face";
  mesh(head, smile.build(), S.plain, false);
  const open = mesh(head, inside.build(), S.plain, false), eyes: { m: THREE.Mesh; at: P3 }[] = [], brows: { m: THREE.Mesh; at: P3; s: Side }[] = [], ballG = ball.build();
  // Measured wide open, as it is now.
  open.geometry.computeBoundingSphere(); open.visible = false;
  for (const s of SIDES) {
    const e = mesh(head, ballG, S.gloss, false), eAt = eyeAt(s, f);
    e.position.set(...eAt); e.rotation.y = -s * 0.3; eyes.push({ m: e, at: eAt });
    const m = new Mold(), at = brow(m, s, hairC, f), b = mesh(head, m.build(), S.hair, false);
    b.position.set(...at); brows.push({ m: b, at, s });
  }
  of(head, "hair", false, (m) => coif(m, o.style, hairC, f, o.capped));
  of(head, "plain", false, (m) => gear(o, m));

  // Limbs: each layer is one mesh for both sides.
  const arms: ReturnType<typeof layer>[] = [], legs: ReturnType<typeof layer>[] = [];
  for (const c of covers(o)) { const l = layer(c.L, c.arm ? ELBOW : KNEE); (c.arm ? arms : legs).push(l); mesh(g, l.geo, S[c.stuff]); }
  const palms = hands(shapes), hand = {} as Record<Side, THREE.Group>, worn = {} as Record<Side, THREE.Mesh>, feet = {} as Record<Side, THREE.Mesh>, handSkin = S.skin.clone(), size = slight(o) ? 1.12 : 1.24;
  handSkin.color.copy(skin);
  for (const s of SIDES) {
    hand[s] = new THREE.Group(); g.add(hand[s]);
    worn[s] = mesh(hand[s], palms[s][2]!, handSkin); worn[s].scale.setScalar(size);
    const m = new Mold(); shoe(o, m, s); feet[s] = mesh(g, m.build(), S.leather); feet[s].scale.setScalar(slight(o) ? 1.08 : 1.18);
  }

  const last: Partial<Record<string, string>> = {}, X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), basis = new THREE.Matrix4(), pivot = new THREE.Vector3();
  const wide = slight(o) ? 0.208 : 0.242;
  let said = 0;
  /** Lay a limb's layers along it, only when it moved. */
  const lay = (key: string, s: Side, ls: ReturnType<typeof layer>[], line: Parameters<ReturnType<typeof layer>["bend"]>[1], on: Stance) => {
    const now = [on.y, on.lean, ...line.root, ...line.joint, ...line.end].map((v) => v.toFixed(4)).join();
    if (last[key] === now) return;
    last[key] = now;
    for (const l of ls) l.bend(s, line, on);
  };
  function apply(J: Joints) {
    const lean = J.lean ?? 0, br = J.breath ?? 0, cl = Math.cos(lean), sl = Math.sin(lean);
    // The trunk turns at the hip joints, wherever its own origin is.
    body.rotation.x = -lean;
    body.position.set(0, J.hipY + HIP.y - HIP.y * cl, HIP.y * sl);
    const on: Stance = { y: body.position.y, z: body.position.z, lean };
    body.scale.set(1 + 0.005 * br, 1 + 0.002 * br, 1 + 0.011 * br);
    for (const s of SIDES) {
      const a = J.ank[s], tip = J.toe?.[s] ?? 0, down = tip < 0 ? 0.26 * Math.sin(-tip) : 0.08 * Math.sin(tip), ank: P3 = [a[0], Math.max(a[1], 0.1 * Math.cos(tip) + down), a[2]];
      lay(`leg${s}`, s, legs, solve([s * HIP.x, J.hipY + HIP.y, 0], ank, J.knee[s], [s * 0.12, 0, -1], THIGH, SHANK), on);
      feet[s].position.set(...ank); feet[s].rotation.set(tip, s * -0.09, 0);
      // The shoulder comes up with a raised arm and forward with a reaching one.
      const w = J.wr[s], e = J.el[s], sy = J.hipY + HIP.y + (SHOULDER - HIP.y) * cl, sz = -(SHOULDER - HIP.y) * sl, up = smooth(-0.1, 0.35, e[1] - sy), reach = smooth(0.25, 0.7, sz - w[2]);
      const root: P3 = [s * (wide - 0.03 * up - 0.012 * reach), sy + 0.065 * up, sz - 0.03 * reach], grip = J.grip?.[s] ?? 0.35, turn = o.handle && s > 0 ? 1.5 : J.turn?.[s] ?? 0, rest: P3 = [s * 0.35, -0.3, 1];
      let line = solve(root, w, e, rest, UPPER, FORE);
      const n = Math.hypot(w[0] - line.joint[0], w[1] - line.joint[1], w[2] - line.joint[2]) || 1;
      Y.set((w[0] - line.joint[0]) / n, (w[1] - line.joint[1]) / n, (w[2] - line.joint[2]) / n);
      // The back of the hand: up when it lies on something, outward when it hangs; then turned as the pose says.
      const flat = smooth(0.35, 0.85, Math.hypot(Y.x, Y.z));
      Z.set(s * (1 - flat), flat, 0.12 * (flat - 1)).addScaledVector(Y, -(Y.x * s * (1 - flat) + Y.y * flat + Y.z * 0.12 * (flat - 1))).normalize();
      X.crossVectors(Y, Z);
      Z.multiplyScalar(Math.cos(turn)).addScaledVector(X, s * Math.sin(turn)).normalize();
      X.crossVectors(Y, Z);
      const H = hand[s];
      H.quaternion.setFromRotationMatrix(basis.makeBasis(X, Y, Z));
      H.position.set(w[0] + Y.x * 0.05, w[1] + Y.y * 0.05, w[2] + Y.z * 0.05);
      // What is held is where the hand is said to be: the palm lies beside it.
      const off = 0.046 * smooth(0.25, 0.7, grip) + 0.02 * smooth(1.8, 2.4, turn);
      worn[s].position.set(0, 0, off); worn[s].geometry = palms[s][Math.round(clamp(o.handle && s > 0 ? Math.max(grip, 0.9) : grip) * STEPS)]!;
      if (off > 0) line = solve(root, [w[0] + Z.x * off, w[1] + Z.y * off, w[2] + Z.z * off], e, rest, UPPER, FORE);
      lay(`arm${s}`, s, arms, line, on);
    }
    // The head turns on the neck, not on its own middle.
    head.rotation.set(lean - (J.pitch ?? 0), J.yaw ?? 0, J.roll ?? 0, "YXZ");
    pivot.set(0, HEAD.nape, HEAD.back).applyEuler(head.rotation);
    head.position.set(-pivot.x, HEAD.y + HEAD.nape - pivot.y, HEAD.z + HEAD.back - pivot.z);
    const mo = clamp(J.mouth ?? 0);
    if (Math.abs(mo - said) > 0.02 || (mo === 0 && said !== 0)) { said = mo; open.visible = mo > 0.04; if (open.visible) speak(open.geometry.getAttribute("position") as THREE.BufferAttribute, mo); }
    // Closed, an eye is a thin line; it looks somewhere by moving a little.
    for (const { m, at } of eyes) { m.scale.y = J.blink ? 0.13 : 1; m.position.set(at[0] + (J.lookX ?? 0) * 0.007, at[1] + (J.lookY ?? 0) * 0.006, at[2]); }
    const bw = J.brow ?? 0;
    for (const { m, at, s } of brows) { m.position.set(at[0] - s * Math.max(0, -bw) * 0.005, at[1] + Math.max(0, bw) * 0.012 - Math.max(0, -bw) * 0.007, at[2]); m.rotation.z = s * (Math.max(0, -bw) * 0.16 - Math.max(0, bw) * 0.05); }
  }
  return { g, body, head, neck, apply, hand: hand[1], handL: hand[-1] };
}

// Poses: forward is −z; t in seconds; k a per-character offset, so no two move in step.
export type PoseState = "walk" | "stand" | "give" | "console" | "arcade" | "coffeeStand" | "foos" | "pong" | "brew" | "reach" | "yawn" | "shrug" | "type" | "mouse" | "talk" | "coffee" | "eat" | "game" | "film" | "book" | "stretch" | "listen" | "read" | "sit";
const TOP = 0.96; // the desk's and the round table's top
/** From the hips up to a mug at the lips. */
const LIPS = 0.985;
const both = (l: V3, r: V3): Record<Side, V3> => ({ [-1]: l, 1: r }) as Record<Side, V3>;
const sitLegs = (J: Joints) => { J.hipY = 0.52; J.knee = both([-0.13, 0.54, -0.44], [0.13, 0.54, -0.44]); J.ank = both([-0.13, 0.09, -0.48], [0.13, 0.09, -0.48]); };
const restArms = (J: Joints) => { J.el = both([-0.33, TOP + 0.03, -0.3], [0.33, TOP + 0.03, -0.3]); J.wr = both([-0.2, TOP + 0.05, -0.62], [0.2, TOP + 0.05, -0.62]); };
const ease3 = (u: number) => u * u * (3 - 2 * u);
const glance = (t: number, k: number) => { const c = (t + k * 5) % 7; return c < 1.4 ? (Math.sin((k * 13) % 6.28) > 0 ? 0.4 : -0.4) * Math.sin(c / 1.4 * Math.PI) : 0; };
const lerp3 = (a: V3, b: V3, u: number): V3 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
function sip(J: Joints, c: number) {
  let u = c < 0.2 ? c / 0.2 : c < 0.42 ? 1 : c < 0.62 ? 1 - (c - 0.42) / 0.2 : 0;
  u = u * u * (3 - 2 * u);
  J.wr[1] = lerp3([0.22, J.hipY + 0.52, -0.36], [0.075, J.hipY + LIPS, -0.32], u);
  J.el[1] = lerp3([0.34, J.hipY + 0.4, -0.05], [0.42, J.hipY + 0.55, -0.16], u);
  return u;
}
const blink = (t: number, k: number) => ((t + k * 3.1) % 3.7) < 0.12;
const hash = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
function eyesBreath(J: Joints, t: number, k: number, state: PoseState): Joints {
  const f = Math.floor(t * 0.8 + k * 2.3);
  J.lookX = (hash(f + k) - 0.5) * 1.4; J.lookY = (hash(f * 1.7 + k) - 0.5) * 0.8;
  if (state === "type" || state === "read" || state === "book") J.lookY -= 0.5;
  if (state === "listen" || state === "talk") J.lookX *= 0.4;
  J.breath = Math.sin(t * (state === "walk" ? 3.2 : 1.6) + k); J.brow = 0;
  if (state === "talk") J.brow = Math.sin(t * 1.3 + k) > 0.55 ? 0.9 : 0.15;
  if (state === "listen") J.brow = Math.sin(t * 1.4 + k) > 0.92 ? 0.5 : 0;
  if (state === "type" || state === "read") J.brow = Math.sin(t * 0.37 + k) > 0.93 ? -0.7 : 0;
  return J;
}
/** `swing`: how far a bat has come through (0 to 1), or whether the rods are being worked; `since`: seconds into a shrug or a stretch. */
export interface PoseOpts { yaw?: number; carry?: boolean; /** What they carry is a mug, not something flat. */ mug?: boolean; typing?: boolean; speak?: boolean; swing?: number; since?: number }
/** What the hands do in each pose, left and right: how far closed, how far turned (0 palm down, 1.57 thumb up, more is palm up); and the trunk's lean. */
const HOLD: Partial<Record<PoseState, { grip?: [number, number]; turn?: [number, number]; lean?: number }>> = {
  walk: { grip: [0.42, 0.42], lean: 0.035 }, give: { grip: [0.35, 0.22], turn: [0, 2.7], lean: 0.04 }, console: { grip: [0.28, 0.28], lean: 0.1 },
  coffeeStand: { grip: [0.38, 0.78], turn: [0, 1.5] }, arcade: { grip: [0.8, 0.24], lean: 0.16 }, foos: { grip: [0.9, 0.9], lean: 0.3 }, pong: { grip: [0.3, 0.95], turn: [0.6, 1.4], lean: 0.17 },
  brew: { grip: [0.38, 0.5], turn: [0, 1.2], lean: 0.06 }, reach: { grip: [0.38, 0.6], turn: [0, 0.8], lean: 0.44 }, yawn: { grip: [0.5, 0.5] }, shrug: { grip: [0.2, 0.2], turn: [1.2, 1.2] },
  type: { grip: [0.24, 0.24], lean: 0.07 }, mouse: { grip: [0.24, 0.3], lean: 0.04 }, talk: { grip: [0.2, 0.18], turn: [0, 1.3], lean: 0.05 }, coffee: { grip: [0.3, 0.78], turn: [0, 1.5] },
  eat: { grip: [0.25, 0.75], turn: [0.5, 1.2], lean: 0.08 }, game: { grip: [0.6, 0.6], turn: [1.1, 1.1], lean: 0.06 }, film: { grip: [0.3, 0.3], lean: -0.05 }, book: { grip: [0.45, 0.45], turn: [1.5, 1.5], lean: 0.05 },
  stretch: { grip: [0.3, 0.3] }, listen: { grip: [0.25, 0.25], turn: [0.35, 0.35] }, read: { grip: [0.2, 0.2], lean: 0.08 }, sit: { grip: [0.25, 0.25] },
};
export function pose(state: PoseState, t: number, k = 0, o: PoseOpts = {}): Joints {
  const J = eyesBreath(pose0(state, t, k, o), t, k, state), h = HOLD[state], pair = ([l, r]: [number, number]): Record<Side, number> => ({ [-1]: l, 1: r }) as Record<Side, number>;
  J.grip ??= pair(h?.grip ?? [0.38, 0.38]); J.turn ??= pair(h?.turn ?? [0, 0]); J.lean ??= h?.lean ?? 0;
  if (state === "walk" && o.carry) { J.grip[1] = o.mug ? 0.78 : 0.22; J.turn[1] = o.mug ? 1.5 : 2.7; }
  return J;
}
function pose0(state: PoseState, t: number, k: number, o: PoseOpts): Joints {
  const zero: V3 = [0, 0, 0];
  const J: Joints = { hipY: 0, knee: both(zero, zero), ank: both(zero, zero), el: both(zero, zero), wr: both(zero, zero), blink: blink(t, k) };
  if (state === "walk") {
    const ph = t * Math.PI * 2 * 0.95, toe = {} as Record<Side, number>;
    let low = 9;
    for (const s of SIDES) {
      const off = s > 0 ? Math.PI : 0, sw = Math.sin(ph + off), a = 0.42 * sw, b = Math.max(0, Math.sin(ph + off + Math.PI / 2)) * 0.75;
      const kn: V3 = [s * 0.11, 0.98 - THIGH * Math.cos(a), -THIGH * Math.sin(a)], an: V3 = [s * 0.1, kn[1] - SHANK * Math.cos(a - b), kn[2] - SHANK * Math.sin(a - b)];
      J.knee[s] = kn; J.ank[s] = an; toe[s] = sw > 0 ? 0.24 * sw : 0.42 * sw; low = Math.min(low, an[1]);
    }
    J.toe = toe;
    const dy = 0.1 - low;
    J.hipY = 0.98 + dy - HIP.y;
    for (const s of SIDES) { J.knee[s][1] += dy; J.ank[s][1] += dy; }
    const sh = J.hipY + SHOULDER;
    for (const s of SIDES) {
      const c = -0.36 * Math.sin(ph + (s > 0 ? Math.PI : 0)), bent = 0.24 + 0.16 * Math.max(0, Math.sin(c));
      J.el[s] = [s * 0.27, sh - UPPER * 0.985 * Math.cos(c), -UPPER * Math.sin(c)];
      J.wr[s] = [s * 0.27, J.el[s][1] - FORE * Math.cos(c + bent), J.el[s][2] - FORE * Math.sin(c + bent)];
    }
    // Held in front at the waist, the elbow by the side.
    if (o.carry) { J.el[1] = [0.33, sh - 0.4, -0.02]; J.wr[1] = [0.22, sh - 0.42, -0.36]; }
    J.pitch = 0.05; J.yaw = o.yaw ?? 0;
    return J;
  }
  if (state === "coffeeStand") { const J2 = pose("stand", t, k, o); sip(J2, ((t + k) % 6) / 6); return J2; }
  if (state === "arcade" || state === "foos" || state === "pong" || state === "brew" || state === "reach" || state === "yawn" || state === "shrug") {
    // Standing at a corner (the approved mockup's poses).
    const J2 = pose0("stand", t, k, {}), r = o.swing ?? 0;
    if (state === "arcade") {
      // One hand round the stick's ball, going where it goes, the other over the buttons (corners.ts).
      const on = o.typing ? 1 : 0;
      J2.el = both([-0.4, 1.34, -0.1], [0.38, 1.34, -0.1]);
      J2.wr = both([-0.22 - on * 0.034 * Math.sin(t * 3.7), 1.166, -0.541 + on * 0.022 * Math.sin(t * 5.3)], [0.13, 1.17 + on * 0.014 * Math.max(0, Math.sin(t * 15 + k)) ** 3, -0.47]);
      J2.pitch = 0.22;
    } else if (state === "foos") {
      const a = r * 0.025 * Math.sin(t * 11 + k);
      J2.hipY = 0.95;
      for (const s of SIDES) { J2.knee[s] = [s * 0.14, 0.55, -0.1]; J2.el[s] = [s * 0.46, 1.28, -0.05]; }
      // On the handles of two of their own rods, the same two from either side of the table.
      J2.wr = both([-0.407, 1.008, -0.335 - a], [0.244, 1.008, -0.335 + a]);
      J2.pitch = 0.5;
    } else if (state === "pong") {
      J2.hipY = 0.93;
      for (const s of SIDES) { J2.knee[s] = [s * 0.16, 0.5, -0.09]; J2.ank[s] = [s * 0.19, 0.1, 0]; }
      J2.el[-1] = [-0.33, 1.28, -0.12]; J2.wr[-1] = [-0.2, 1.18, -0.38];
      J2.el[1] = lerp3([0.42, 1.24, 0.1], [0.26, 1.3, -0.26], r); J2.wr[1] = lerp3([0.55, 1.1, 0.05], [0.04, 1.24, -0.56], r);
      J2.pitch = 0.2; J2.yaw = 0.15 * Math.sin(t * 0.9 + k);
    } else if (state === "yawn") {
      const u = Math.sin(Math.min(1, Math.max(0, (o.since ?? 0) / 2.6)) * Math.PI);
      for (const s of SIDES) { J2.el[s] = lerp3(J2.el[s], [s * 0.42, 2.12, 0.04], u); J2.wr[s] = lerp3(J2.wr[s], [s * 0.12, 2.47, 0.02], u); }
      J2.pitch = -0.2 * u; J2.mouth = u > 0.6 ? 0.6 : 0;
    } else if (state === "shrug") {
      const u = Math.sin(Math.min(1, Math.max(0, (o.since ?? 0) / 1.2)) * Math.PI);
      for (const s of SIDES) { J2.el[s] = [s * (0.29 + 0.04 * u), 1.36, 0.04 - 0.02 * u]; J2.wr[s] = [s * (0.285 + 0.22 * u), 1.02 + 0.32 * u, -0.05 - 0.2 * u]; }
      J2.pitch = -0.1 * u;
    } else {
      const a = Math.max(0, Math.sin(t * 5 + k)) ** 4 * 0.03;
      J2.el[1] = [0.36, 1.32, -0.12]; J2.wr[1] = [0.14, (state === "reach" ? 1 : 1.3) - a, -0.55];
      J2.pitch = state === "reach" ? 0.6 : 0.25;
    }
    return J2;
  }
  if (state === "stand" || state === "give" || state === "console") {
    J.hipY = 0.98;
    for (const s of SIDES) { J.knee[s] = [s * 0.12, 0.58, -0.04]; J.ank[s] = [s * 0.115, 0.1, 0.01 * s]; J.el[s] = [s * 0.29, 1.36, 0.06]; J.wr[s] = [s * 0.285, 1.02, -0.05]; }
    J.yaw = o.yaw ?? 0; J.pitch = 0;
    if (state === "console") {
      const tap = (f: number, p: number) => (o.typing ? 0.014 * Math.max(0, Math.sin(t * f + p)) ** 3 : 0);
      for (const sd of SIDES) { J.el[sd] = [sd * 0.36, 1.3, -0.08]; J.wr[sd] = [sd * 0.12, 1.11 + tap(sd > 0 ? 15 : 17, sd > 0 ? 1.7 : 0), -0.4]; }
      J.pitch = 0.32;
    }
    if (state === "give") { const sh2 = 1.64; J.el[1] = [0.32, sh2 - 0.3, -0.16]; J.wr[1] = [0.2, sh2 - 0.32, -0.58]; }
    if (o.speak) J.mouth = Math.abs(Math.sin(t * 10 + k)) * (0.5 + 0.5 * Math.abs(Math.sin(t * 2.3)));
    return J;
  }
  sitLegs(J);
  restArms(J);
  if (state === "type") {
    const tap = (f: number, p: number) => 0.022 * Math.max(0, Math.sin(t * f + k + p)) ** 3, shift = 0.03 * Math.sin(t * 0.9 + k);
    J.el = both([-0.31, TOP + 0.02, -0.17], [0.31, TOP + 0.02, -0.17]);
    J.wr = both([-0.13 + shift, TOP + 0.06 + tap(17, 0), -0.49], [0.13 + shift, TOP + 0.06 + tap(15, 1.7), -0.49]);
    J.pitch = 0.12 + 0.03 * Math.sin(t * 0.7 + k); J.yaw = 0.12 * Math.sin(t * 0.4 + k);
  } else if (state === "mouse") {
    J.el[1] = [0.38, TOP + 0.02, -0.17]; J.wr[1] = [0.4 + 0.025 * Math.sin(t * 1.3 + k), TOP + 0.05, -0.47 + 0.02 * Math.cos(t * 1.7 + k)];
    J.el[-1] = [-0.31, TOP + 0.02, -0.17]; J.wr[-1] = [-0.13, TOP + 0.06 + 0.02 * Math.max(0, Math.sin(t * 3 + k)) ** 3, -0.49];
    J.pitch = 0.15; J.yaw = 0.08 * Math.sin(t * 0.5 + k);
  } else if (state === "talk") {
    const gx = Math.sin(t * 2.6 + k), gy = Math.sin(t * 3.4 + k);
    J.el[1] = [0.38, TOP + 0.04, -0.3]; J.wr[1] = [0.28 + 0.08 * gx, TOP + 0.24 + 0.07 * gy, -0.6];
    J.yaw = (o.yaw ?? 0) + 0.45 * Math.sin(t * 0.9 + k); J.pitch = -0.04 + 0.04 * Math.sin(t * 2.2);
    J.mouth = Math.abs(Math.sin(t * 10 + k)) * (0.5 + 0.5 * Math.abs(Math.sin(t * 2.3)));
  } else if (state === "coffee") {
    const c = ((t + k * 2) % 8) / 8;
    let u = c < 0.12 ? c / 0.12 : c < 0.3 ? 1 : c < 0.42 ? 1 - (c - 0.3) / 0.12 : 0;
    u = ease3(u);
    J.wr[1] = lerp3([0.24, TOP + 0.08, -0.47], [0.075, J.hipY + LIPS, -0.32], u); J.el[1] = lerp3([0.36, TOP + 0.04, -0.17], [0.42, J.hipY + 0.55, -0.17], u);
    J.el[-1] = [-0.38, TOP + 0.02, -0.17]; J.wr[-1] = [-0.4 + 0.02 * Math.sin(t * 1.1 + k), TOP + 0.05, -0.47];
    J.pitch = 0.06 - 0.16 * u; J.yaw = glance(t, k) * (1 - u);
  } else if (state === "eat") {
    const c = ((t + k) % 4) / 4;
    let u = c < 0.2 ? c / 0.2 : c < 0.32 ? 1 : c < 0.5 ? 1 - (c - 0.32) / 0.18 : 0;
    u = ease3(u);
    const scoop = c > 0.8 ? 0.03 * Math.sin((c - 0.8) / 0.2 * Math.PI * 2) : 0;
    J.wr[1] = lerp3([0.03, TOP + 0.12 + scoop, -0.45], [0.05, J.hipY + 0.96, -0.32], u); J.el[1] = lerp3([0.34, TOP + 0.05, -0.17], [0.42, J.hipY + 0.52, -0.17], u);
    J.el[-1] = [-0.33, TOP + 0.02, -0.22]; J.wr[-1] = [-0.17, TOP + 0.05, -0.5];
    J.pitch = c > 0.7 || c < 0.15 ? 0.38 : 0.08; J.mouth = c > 0.32 && c < 0.75 ? 0.18 * Math.abs(Math.sin(t * 8)) : 0; J.yaw = c > 0.5 && c < 0.7 ? glance(t, k) : 0;
  } else if (state === "game") {
    const turn = 0.1 * Math.sin(t * 0.9 + k) * (Math.sin(t * 0.37 + k) > 0.4 ? 1 : 0.3);
    for (const s of SIDES) { J.el[s] = [s * 0.27, J.hipY + 0.34, -0.2]; J.wr[s] = [s * 0.1 + turn * 0.3, J.hipY + 0.47 + 0.012 * Math.max(0, Math.sin(t * (13 + s * 4) + k)) ** 2, -0.44]; }
    J.pitch = 0.62; J.roll = -turn; J.yaw = 0.04 * Math.sin(t * 1.3 + k); J.mouth = ((t + k) % 9) < 0.5 ? 0.4 : 0;
  } else if (state === "film") {
    J.el[1] = [0.38, TOP + 0.02, -0.17]; J.wr[1] = [0.4, TOP + 0.05, -0.47];
    J.el[-1] = [-0.3, J.hipY + 0.34, -0.08]; J.wr[-1] = [-0.12, J.hipY + 0.25, -0.36];
    const laugh = ((t + k * 3) % 10) < 1.3;
    J.pitch = laugh ? -0.08 + 0.04 * Math.sin(t * 14) : 0.04; J.mouth = laugh ? 0.6 : 0; J.roll = laugh ? 0.05 : 0; J.yaw = 0.03 * Math.sin(t * 0.25 + k);
  } else if (state === "book") {
    const c = ((t + k) % 7) / 7, turn = c > 0.86 ? Math.sin((c - 0.86) / 0.14 * Math.PI) : 0;
    for (const s of SIDES) { J.el[s] = [s * 0.3, TOP + 0.02, -0.2]; J.wr[s] = [s * 0.13, TOP + 0.14, -0.44]; }
    J.wr[1] = [0.13 - 0.2 * turn, TOP + 0.14 + 0.05 * turn, -0.46];
    J.pitch = 0.3 + 0.12 * c; J.yaw = 0.04 * Math.sin(t * 2.2 + k) * (1 - turn);
  } else if (state === "stretch") {
    const c = ((t + k) % 9) / 9, u = c < 0.45 ? Math.sin(c / 0.45 * Math.PI) : 0;
    for (const s of SIDES) { J.el[s] = lerp3([s * 0.33, TOP + 0.03, -0.3], [s * 0.42, J.hipY + 1.14, 0.04], u); J.wr[s] = lerp3([s * 0.2, TOP + 0.05, -0.62], [s * 0.12, J.hipY + 1.49, 0.02], u); }
    J.pitch = -0.2 * u; J.mouth = u > 0.6 ? 0.6 : 0; J.roll = 0.15 * u * Math.sin(t * 1.5);
    if (!u) J.yaw = glance(t, k);
  } else if (state === "listen") {
    J.yaw = o.yaw ?? 0; J.pitch = 0.04 + (Math.sin(t * 1.4 + k) > 0.92 ? 0.12 : 0); J.roll = 0.05 * Math.sin(t * 0.5 + k);
  } else if (state === "read") {
    J.pitch = 0.32 + 0.03 * Math.sin(t * 0.6 + k); J.yaw = 0.05 * Math.sin(t * 0.3 + k);
  }
  return J;
}

/** Part way (0 to 1) from one pose to another: standing up from a chair and sitting down in it. */
export function blendPose(a: Joints, b: Joints, u: number): Joints {
  if (u <= 0) return a;
  if (u >= 1) return b;
  const mix = (x = 0, y = 0) => x + (y - x) * u, pair = (k: "grip" | "turn") => ({ [-1]: mix(a[k]?.[-1], b[k]?.[-1]), 1: mix(a[k]?.[1], b[k]?.[1]) }) as Record<Side, number>, limb = (k: "knee" | "ank" | "el" | "wr") => both(lerp3(a[k][-1], b[k][-1], u), lerp3(a[k][1], b[k][1], u));
  return { ...b, hipY: mix(a.hipY, b.hipY), knee: limb("knee"), ank: limb("ank"), el: limb("el"), wr: limb("wr"), pitch: mix(a.pitch, b.pitch), yaw: mix(a.yaw, b.yaw), roll: mix(a.roll, b.roll), lean: mix(a.lean, b.lean), grip: pair("grip"), turn: pair("turn"), toe: undefined };
}

const GUARD_LOOK: Look = { skin: 0x9a6a48, shirt: 0x1f2a44, collar: "shirt", placket: true, long: true, pants: 0x1a2133, shoes: 0x16161a, kind: "loafer", belt: 0x101114, hair: 0x111111, style: "short", capped: true, face: { wide: 1.03, jaw: 1.08, nose: 1.1, brow: 1.2 } };
/** The guard: navy uniform, cap with a badge, a radio on the belt (the mockup's `is`). In the scene, not among the cast. */
export function makeGuard(k: Kit): Rig {
  const { s, M, put, rb } = k;
  const rig = makeRig(GUARD_LOOK, k);
  const brass = M(0xd9b45a, { metalness: 0.6, roughness: 0.35 }), blk = M(0x101114, { roughness: 0.4 });
  // The cap: a band, a crown wider than it that falls to the back, a peak.
  const cap = new Mold(), navy = ink(0x1a2338), band = ink(0x0f1218);
  cap.grid(48, 11, (u, v) => {
    const a = (u - 0.5) * Math.PI * 2, q = [[0.105, 0.063], [0.107, 0.066], [0.1065, 0.092], [0.105, 0.094], [0.112, 0.1], [0.131, 0.122], [0.134, 0.13], [0.129, 0.137], [0.1, 0.146], [0.06, 0.15], [0.02, 0.151], [0, 0.151]][Math.round(v * 11)]!, front = Math.cos(a);
    return [Math.sin(a) * q[0]! * 1.86, 0.186 + (q[1]! - 0.063) * 1.5 + front * 0.02 * smooth(0.3, 0.6, v), -front * q[0]! * 1.86 + 0.012];
  }, { wrap: true, flip: true, uv: [14, 4], colour: (_u, v) => (v < 0.24 ? band : navy) });
  const cloth = stuffs(k);
  rig.head.add(Object.assign(new THREE.Mesh(cap.build(), cloth.twill), { castShadow: true, receiveShadow: true }));
  const peak = new Mold();
  for (const under of [false, true]) peak.grid(20, 4, (u, v) => { const a = (u - 0.5) * 2.1, r = part(1, 1 + 0.5 * Math.cos(a * 0.75) ** 2, v); return [Math.sin(a) * 0.192 * part(1, 1.06, v), 0.196 - 0.034 * v * v - (under ? 0.006 : 0), -Math.cos(a) * 0.194 * r + 0.012]; }, { flip: under, colour: ink(0x0b0c0f) });
  rig.head.add(new THREE.Mesh(peak.build(), cloth.gloss));
  put(rig.head, rb(0.044, 0.046, 0.01, 0.008), brass, 0, 0.252, -0.212, -0.25);
  put(rig.body, rb(0.036, 0.044, 0.008, 0.007), brass, 0.095, 0.655, -0.19, 0.1, -0.3);
  put(rig.body, rb(0.05, 0.1, 0.032, 0.01), blk, 0.225, 0.27, -0.115, 0, -1.0);
  put(rig.body, new THREE.CylinderGeometry(0.005, 0.005, 0.07, 8), blk, 0.24, 0.35, -0.11);
  s.add(rig.g);
  return rig;
}
