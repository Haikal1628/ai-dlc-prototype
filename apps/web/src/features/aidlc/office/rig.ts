import * as THREE from "three";
import type { Kit } from "./outside";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/**
 * The office's people (PRD §12.12.6, the approved v2 mockup's rig.js): smooth low-poly figures without seams, each limb one
 * tube bent at the elbow or knee, rebuilt from joint positions; smart casual, agents in their role's colour with an ID
 * badge, people neutral. Poses are pure functions of time (`pose`), so a still frame is always the same picture.
 */
type V3 = [number, number, number];
type Side = -1 | 1;
const SIDES: readonly Side[] = [-1, 1];
export interface Joints {
  hipY: number; knee: Record<Side, V3>; ank: Record<Side, V3>; el: Record<Side, V3>; wr: Record<Side, V3>;
  toe?: Record<Side, number>; palm?: number; pitch?: number; yaw?: number; roll?: number; mouth?: number;
  blink?: boolean; lookX?: number; lookY?: number; breath?: number; brow?: number;
}
export interface Look {
  skin: number; shirt: number; collar: "shirt" | "polo" | "crew"; pants: number; shoes: number; kind: "loafer" | "sneaker"; hair: number;
  style: "bun" | "short" | "long" | "curly" | "quiff"; jacket?: number; sleeve?: number; long?: boolean; placket?: boolean; knit?: boolean;
  knitJ?: boolean; belt?: number; glasses?: number; phones?: number; badge?: boolean;
}
export type CastKey = "owner" | "approver" | "sa" | "arch" | "design" | "se" | "security" | "ob" | "qa";
/** The mockup's cast (§12.12.6): humans in a blazer or oxford shirt, agents in their role colour as polo, oxford, knit or cardigan. */
export const CAST: Record<CastKey, Look> = {
  owner: { skin: 0xf1c6a2, shirt: 0xf3ede2, collar: "shirt", jacket: 0x707684, sleeve: 0x707684, long: true, pants: 0x3e4350, shoes: 0x4a2e1f, kind: "loafer", hair: 0x4a2e1f, style: "bun" },
  approver: { skin: 0xc8946c, shirt: 0xcfe0f3, collar: "shirt", placket: true, long: true, pants: 0x2f3a52, shoes: 0x6a3f22, kind: "loafer", belt: 0x3a2618, hair: 0x1d1714, style: "short" },
  sa: { skin: 0xe2b38e, shirt: 0x8a7cf2, collar: "shirt", placket: true, long: true, pants: 0x34363f, shoes: 0x2a2220, kind: "loafer", belt: 0x1e1a18, hair: 0x231a1a, style: "long", glasses: 0x1d1a1a, badge: true },
  arch: { skin: 0xb98563, shirt: 0x2fa3a3, collar: "polo", pants: 0xc4b089, shoes: 0x6a3f22, kind: "loafer", belt: 0x3a2618, hair: 0x3a3a3a, style: "short", glasses: 0x6a6a6a, badge: true },
  design: { skin: 0xf3d0b4, shirt: 0xf4f1ec, collar: "crew", jacket: 0xe86fa8, sleeve: 0xe86fa8, knitJ: true, long: true, pants: 0x3e4350, shoes: 0xf4f4f2, kind: "sneaker", hair: 0x2a1a2a, style: "long", badge: true },
  se: { skin: 0xd09a72, shirt: 0x3fae74, collar: "polo", pants: 0xbfae8c, shoes: 0xf4f4f2, kind: "sneaker", belt: 0x3a2618, hair: 0x2a1a12, style: "quiff", glasses: 0x111111, phones: 0x2a2630, badge: true },
  security: { skin: 0xa8754f, shirt: 0xc2413a, collar: "crew", long: true, knit: true, pants: 0x3a3d46, shoes: 0x2a2220, kind: "loafer", hair: 0x111111, style: "short", badge: true },
  ob: { skin: 0xb98563, shirt: 0x5d7f9e, collar: "polo", pants: 0x343c4a, shoes: 0x2a2a2e, kind: "sneaker", belt: 0x222222, hair: 0x1a1410, style: "short" },
  qa: { skin: 0xf3d0b4, shirt: 0x4a86e0, collar: "shirt", placket: true, pants: 0xc9b894, shoes: 0x6a3f22, kind: "loafer", belt: 0x3a2618, hair: 0xb8642e, style: "curly", badge: true },
};

const F = (c: number, ex: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, ...ex });
const rbx = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 2, r);
const cylG = (a: number, b: number, h: number) => new THREE.CylinderGeometry(a, b, h, 32);
const shade = (c: number, k: number) => new THREE.Color(c).multiplyScalar(k).getHex();
class Seg extends THREE.Curve<THREE.Vector3> {
  constructor(private c: THREE.Curve<THREE.Vector3>, private a: number, private b: number) { super(); }
  override getPoint(u: number, t = new THREE.Vector3()) { return this.c.getPoint(this.a + (this.b - this.a) * u, t); }
}
const TS = 14, RS = 12;
function tubeGeo(pts: V3[], r0: number, r1: number, a: number, b: number) {
  const path = new Seg(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, "centripetal"), a, b);
  const geo = new THREE.TubeGeometry(path, TS, 1, RS, false), pos = geo.attributes.position!, c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= TS; i++) {
    path.getPoint(i / TS, c);
    const r = r0 + (r1 - r0) * (i / TS);
    for (let j = 0; j <= RS; j++) { const k = i * (RS + 1) + j; v.fromBufferAttribute(pos, k).sub(c).multiplyScalar(r).add(c); pos.setXYZ(k, v.x, v.y, v.z); }
  }
  geo.computeVertexNormals();
  return { geo, e0: path.getPoint(0), e1: path.getPoint(1) };
}

export interface Rig { g: THREE.Group; head: THREE.Group; neck: THREE.Object3D; apply(J: Joints): void; hand: THREE.Group; handL: THREE.Group }

export function makeRig(o: Look): Rig {
  const g = new THREE.Group(), body = new THREE.Group();
  g.add(body);
  const mesh = (p: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
    const k = new THREE.Mesh(geo, m);
    k.position.set(x, y, z); k.scale.set(sx, sy, sz); k.castShadow = k.receiveShadow = true;
    p.add(k);
    return k;
  };
  const skin = F(o.skin), shirt = F(o.shirt), pants = F(o.pants), shoe = F(o.shoes), hair = F(o.hair);
  const lathe = (prof: [number, number][], m: THREE.MeshStandardMaterial, y: number, sz: number) => mesh(body, new THREE.LatheGeometry(prof.map(([r, yy]) => new THREE.Vector2(r, yy)), 48), m, 0, y, 0, 1, 1, sz);
  lathe([[0, -0.07], [0.17, -0.07], [0.225, -0.01], [0.24, 0.14], [0, 0.16]], pants, -0.04, 0.62);
  lathe([[0, 0], [0.255, 0], [0.265, 0.12], [0.255, 0.3], [0.27, 0.48], [0.29, 0.6], [0.24, 0.7], [0.11, 0.76], [0, 0.77]], shirt, 0.06, 0.7);
  const neck = mesh(body, cylG(0.075, 0.085, 0.2), skin, 0, 0.84, 0.01);
  const dark = F(shade(o.shirt, 0.82));
  if (o.collar === "shirt" || o.collar === "polo") {
    mesh(body, cylG(0.098, 0.11, 0.06), shirt, 0, 0.8, 0);
    for (const s of SIDES) { const c = mesh(body, rbx(0.12, 0.07, 0.018, 0.008), shirt, s * 0.055, 0.765, -0.095); c.rotation.set(-0.55, s * 0.35, s * 0.65); }
    const pl = o.collar === "polo" ? 0.16 : 0.62;
    mesh(body, rbx(0.035, pl, 0.012, 0.005), dark, 0, 0.75 - pl / 2, -0.188);
    for (let i = 0; i < (o.collar === "polo" ? 2 : 5); i++) mesh(body, new THREE.SphereGeometry(0.011, 10, 8), F(0xf8f6f0), 0, 0.71 - i * 0.12, -0.196);
  }
  if (o.collar === "crew") mesh(body, new THREE.TorusGeometry(0.095, 0.022, 10, 32), o.knit ? dark : shirt, 0, 0.79, -0.005, 1, 1, 0.9).rotation.x = Math.PI / 2;
  if (o.knit) for (const y of [0.09, 0.13]) mesh(body, cylG(0.262, 0.262, 0.025), dark, 0, y, 0, 1, 1, 0.71);
  if (o.belt) { mesh(body, cylG(0.249, 0.249, 0.045), F(o.belt), 0, 0.09, 0, 1, 1, 0.75); mesh(body, rbx(0.06, 0.04, 0.014, 0.004), F(0xc9c2b0, { metalness: 0.6, roughness: 0.3 }), 0, 0.09, -0.19); }
  if (o.badge) {
    mesh(body, rbx(0.085, 0.115, 0.012, 0.005), F(0xffffff), -0.13, 0.5, -0.2);
    mesh(body, rbx(0.06, 0.02, 0.013, 0.004), F(0x5b4cf0), -0.13, 0.53, -0.207);
    mesh(body, new THREE.TorusGeometry(0.11, 0.004, 6, 24, Math.PI * 0.9), F(0x2a2c34), -0.06, 0.66, -0.15).rotation.set(0.2, 0, Math.PI * 1.25);
  }
  if (o.jacket) {
    const jm = F(o.jacket);
    jm.side = THREE.FrontSide;
    lathe([[0, 0], [0.272, 0], [0.282, 0.12], [0.272, 0.3], [0.287, 0.48], [0.305, 0.6], [0.255, 0.7], [0.12, 0.76], [0, 0.77]], jm, 0.05, 0.73);
    mesh(body, rbx(0.1, 0.62, 0.02, 0.01), shirt, 0, 0.44, -0.2);
    if (!o.knitJ) for (const s of SIDES) { const l = mesh(body, rbx(0.07, 0.26, 0.02, 0.008), jm, s * 0.1, 0.62, -0.215); l.rotation.set(0.05, 0, s * 0.35); }
    else for (let i = 0; i < 4; i++) mesh(body, new THREE.SphereGeometry(0.012, 10, 8), F(0xf8f6f0), -0.085, 0.58 - i * 0.12, -0.215);
  }
  const head = new THREE.Group();
  head.position.set(0, 1.09, 0); head.scale.setScalar(1.26); body.add(head);
  mesh(head, new THREE.SphereGeometry(0.21, 36, 26), skin, 0, 0, 0, 0.95, 1.12, 1);
  mesh(head, new THREE.SphereGeometry(0.035, 16, 12), skin, 0, -0.02, -0.21, 1, 1.3, 1);
  for (const s of SIDES) mesh(head, new THREE.SphereGeometry(0.05, 16, 12), skin, s * 0.205, -0.01, 0, 0.5, 1, 0.8);
  const lids: THREE.Mesh[] = [], eyes: THREE.Mesh[] = [], glints: THREE.Mesh[] = [], brows: [THREE.Mesh, Side][] = [];
  for (const s of SIDES) {
    mesh(head, new THREE.SphereGeometry(0.03, 16, 12), F(0xf6f3ee, { roughness: 0.35 }), s * 0.075, 0.03, -0.186, 1, 1, 0.55);
    eyes.push(mesh(head, new THREE.SphereGeometry(0.022, 16, 12), F(0x1d1a1a, { roughness: 0.25 }), s * 0.075, 0.03, -0.198));
    glints.push(mesh(head, new THREE.SphereGeometry(0.0055, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), s * 0.075 + 0.007, 0.038, -0.218));
    lids.push(mesh(head, new THREE.SphereGeometry(0.03, 16, 12), skin, s * 0.075, 0.035, -0.19, 1, 0.01, 1));
    const b = mesh(head, rbx(0.08, 0.018, 0.02, 0.008), hair, s * 0.075, 0.09, -0.2);
    b.rotation.z = s * -0.12;
    brows.push([b, s]);
  }
  const lip = mesh(head, new THREE.TorusGeometry(0.032, 0.0052, 10, 28, Math.PI * 0.62), F(0xa8574a, { roughness: 0.5 }), 0, -0.088, -0.208);
  lip.rotation.set(0.18, 0, Math.PI + Math.PI * 0.19);
  const mouth = mesh(head, new THREE.SphereGeometry(0.03, 24, 16), F(0x5a2420, { roughness: 0.6 }), 0, -0.112, -0.2, 1.0, 0.18, 0.5);
  if (o.style === "quiff") { mesh(head, new THREE.SphereGeometry(0.22, 32, 24), hair, 0, 0.09, 0.03, 1, 0.75, 1.05); mesh(head, new THREE.SphereGeometry(0.12, 24, 18), hair, 0, 0.23, -0.1, 1.3, 0.8, 1); }
  else if (o.style === "bun") { mesh(head, new THREE.SphereGeometry(0.225, 32, 24), hair, 0, 0.07, 0.04, 1.02, 0.8, 1.05); mesh(head, new THREE.SphereGeometry(0.1, 24, 18), hair, 0, 0.22, 0.16); }
  else if (o.style === "long") { mesh(head, new THREE.SphereGeometry(0.228, 32, 24), hair, 0, 0.05, 0.04, 1.04, 0.85, 1.06); mesh(head, rbx(0.44, 0.42, 0.16, 0.07), hair, 0, -0.17, 0.13); }
  else if (o.style === "short") mesh(head, new THREE.SphereGeometry(0.222, 32, 24), hair, 0, 0.08, 0.03, 1, 0.72, 1.03);
  else {
    for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; mesh(head, new THREE.SphereGeometry(0.09, 20, 16), hair, Math.cos(a) * 0.15, 0.16 + (i % 2) * 0.04, Math.sin(a) * 0.12 + 0.03); }
    mesh(head, new THREE.SphereGeometry(0.13, 24, 18), hair, 0, 0.22, 0.03);
    // The back of the head, which the table's camera looks at.
    mesh(head, new THREE.SphereGeometry(0.218, 32, 24), hair, 0, 0.06, 0.045, 1, 0.85, 1.02);
    for (let i = 0; i < 5; i++) { const a = (0.14 + i * 0.18) * Math.PI; mesh(head, new THREE.SphereGeometry(0.075, 20, 16), hair, Math.cos(a) * 0.17, 0.02 - (i % 2) * 0.03, Math.sin(a) * 0.17 + 0.03); }
  }
  if (o.glasses) {
    const gm = F(o.glasses);
    for (const s of SIDES) mesh(head, new THREE.TorusGeometry(0.058, 0.012, 12, 32), gm, s * 0.08, 0.03, -0.215);
    mesh(head, rbx(0.05, 0.014, 0.014, 0.005), gm, 0, 0.04, -0.215);
    for (const s of SIDES) mesh(head, rbx(0.014, 0.014, 0.2, 0.005), gm, s * 0.14, 0.04, -0.12);
  }
  if (o.phones) {
    mesh(head, new THREE.TorusGeometry(0.235, 0.025, 12, 40, Math.PI), F(o.phones), 0, 0.04, 0.02);
    for (const s of SIDES) { const p = mesh(head, new THREE.CylinderGeometry(0.07, 0.07, 0.06, 32), F(o.phones), s * 0.225, -0.01, 0.02); p.rotation.z = Math.PI / 2; }
  }
  // Limbs, rebuilt from the joints (one seamless surface per limb), only when a joint moved.
  interface Limb { side: Side; kind: "leg" | "arm"; r0: number; r1: number; a: number; b: number; m: THREE.Mesh; c0: THREE.Mesh | null; c1: THREE.Mesh | null; key?: string }
  const limbs: Limb[] = [];
  const limb = (side: Side, kind: Limb["kind"], mat: THREE.Material, r0: number, r1: number, a = 0, b = 1, caps = true) => {
    limbs.push({ side, kind, r0, r1, a, b, m: mesh(g, new THREE.BufferGeometry(), mat), c0: caps ? mesh(g, new THREE.SphereGeometry(r0, 24, 16), mat) : null, c1: caps ? mesh(g, new THREE.SphereGeometry(r1, 24, 16), mat) : null });
  };
  const sh: Partial<Record<Side, THREE.Mesh>> = {}, cuff: Partial<Record<Side, THREE.Mesh>> = {}, strap: Partial<Record<Side, THREE.Mesh>> = {};
  const hands = {} as Record<Side, THREE.Group>, shoes = {} as Record<Side, THREE.Mesh>, soles = {} as Record<Side, THREE.Mesh>;
  for (const s of SIDES) {
    limb(s, "leg", pants, 0.125, 0.098);
    if (o.long) {
      const sm = o.sleeve ? F(o.sleeve) : shirt;
      limb(s, "arm", sm, o.jacket ? 0.105 : 0.098, o.jacket ? 0.08 : 0.074);
      cuff[s] = mesh(g, cylG(0.078, 0.078, 0.04), o.knit ? F(shade(o.shirt, 0.82)) : o.jacket ? shirt : sm);
    } else {
      limb(s, "arm", skin, 0.078, 0.062, 0.25, 1);
      limb(s, "arm", shirt, 0.112, 0.098, 0, 0.5, false);
      sh[s] = mesh(g, new THREE.SphereGeometry(0.112, 24, 16), shirt);
    }
    const hand = new THREE.Group();
    g.add(hand);
    mesh(hand, new THREE.SphereGeometry(0.062, 24, 16), skin, 0, 0.02, 0, 0.95, 1.25, 0.6);
    mesh(hand, new THREE.CapsuleGeometry(0.02, 0.05, 4, 10), skin, -s * 0.055, -0.005, -0.01).rotation.z = s * 0.6;
    hands[s] = hand;
    shoes[s] = mesh(g, rbx(0.17, 0.1, 0.31, 0.05), shoe);
    soles[s] = mesh(g, rbx(0.175, 0.035, 0.32, 0.015), F(o.kind === "sneaker" ? 0xffffff : 0x2a1d14));
    if (o.kind === "loafer") strap[s] = mesh(g, rbx(0.12, 0.02, 0.05, 0.008), F(shade(o.shoes, 0.7)));
  }
  const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
  function apply(J: Joints) {
    body.position.y = J.hipY;
    const shY = J.hipY + 0.66, br = J.breath ?? 0;
    body.scale.set(1 + 0.007 * br, 1 + 0.004 * br, 1 + 0.014 * br);
    for (const L of limbs) {
      const s = L.side;
      const pts: V3[] = L.kind === "leg" ? [[s * 0.09, J.hipY + 0.12, 0.01], [s * 0.115, J.hipY - 0.02, 0], J.knee[s], J.ank[s]] : [[s * 0.2, shY - 0.02, 0], [s * 0.27, shY, 0], J.el[s], J.wr[s]];
      const key = pts.flat().map((v) => v.toFixed(3)).join();
      if (key === L.key) continue;
      L.key = key;
      const t = tubeGeo(pts, L.r0, L.r1, L.a, L.b);
      L.m.geometry.dispose(); L.m.geometry = t.geo;
      if (L.c0 && L.c1) { L.c0.position.copy(t.e0); L.c1.position.copy(t.e1); }
    }
    for (const s of SIDES) {
      sh[s]?.position.set(s * 0.24, shY - 0.03, 0);
      const w = J.wr[s], e = J.el[s], d: V3 = [w[0] - e[0], w[1] - e[1], w[2] - e[2]], n = Math.hypot(...d), H = hands[s];
      H.position.set(w[0] + d[0] / n * 0.05, w[1] + d[1] / n * 0.05, w[2] + d[2] / n * 0.05);
      H.quaternion.setFromUnitVectors(up, dir.set(d[0] / n, d[1] / n, d[2] / n));
      H.rotateY(s * (J.palm ?? 0));
      const c = cuff[s];
      if (c) { c.position.set(w[0] - d[0] / n * 0.03, w[1] - d[1] / n * 0.03, w[2] - d[2] / n * 0.03); c.quaternion.copy(H.quaternion); }
      const a = J.ank[s], shoeM = shoes[s];
      shoeM.position.set(a[0], Math.max(0.055, a[1] - 0.045), a[2] - 0.06);
      shoeM.rotation.x = J.toe ? J.toe[s] : 0;
      soles[s].position.set(shoeM.position.x, shoeM.position.y - 0.055, shoeM.position.z); soles[s].rotation.x = shoeM.rotation.x;
      const st = strap[s];
      if (st) { st.position.set(shoeM.position.x, shoeM.position.y + 0.045, shoeM.position.z - 0.07); st.rotation.x = shoeM.rotation.x; }
    }
    head.rotation.set(-(J.pitch ?? 0), J.yaw ?? 0, J.roll ?? 0);
    const mo = J.mouth ?? 0;
    mouth.scale.set(1.0 - mo * 0.2, 0.12 + mo * 0.85, 0.5); mouth.visible = mo > 0.04;
    for (const l of lids) l.scale.y = J.blink ? 1 : 0.01;
    const lx = J.lookX ?? 0, ly = J.lookY ?? 0;
    eyes.forEach((e, i) => { const sx = i ? 1 : -1; e.position.set(sx * 0.075 + lx * 0.012, 0.03 + ly * 0.009, -0.198); const gl = glints[i]!; gl.position.set(sx * 0.075 + 0.007 + lx * 0.012, 0.038 + ly * 0.009, -0.218); gl.visible = !J.blink; });
    const bw = J.brow ?? 0;
    for (const [b, sd] of brows) { b.position.y = 0.09 + Math.max(0, bw) * 0.018 + Math.min(0, bw) * 0.008; b.rotation.z = sd * (-0.12 + Math.min(0, bw) * 0.35 - Math.max(0, bw) * 0.1); b.position.x = sd * (0.075 + Math.min(0, bw) * 0.008); }
  }
  return { g, head, neck, apply, hand: hands[1], handL: hands[-1] };
}

// Poses: forward is −z; t in seconds; k a per-character offset, so no two move in step.
export type PoseState = "walk" | "stand" | "give" | "console" | "coffeeStand" | "foos" | "pong" | "brew" | "reach" | "yawn" | "shrug" | "type" | "mouse" | "talk" | "coffee" | "eat" | "game" | "film" | "book" | "stretch" | "listen" | "read" | "sit";
const TOP = 0.96; // the desk's and the round table's top
const both = (l: V3, r: V3): Record<Side, V3> => ({ [-1]: l, 1: r }) as Record<Side, V3>;
const sitLegs = (J: Joints) => { J.hipY = 0.52; J.knee = both([-0.13, 0.54, -0.44], [0.13, 0.54, -0.44]); J.ank = both([-0.13, 0.09, -0.48], [0.13, 0.09, -0.48]); };
const restArms = (J: Joints) => { J.el = both([-0.33, TOP + 0.03, -0.3], [0.33, TOP + 0.03, -0.3]); J.wr = both([-0.2, TOP + 0.05, -0.62], [0.2, TOP + 0.05, -0.62]); J.palm = 0; };
const ease3 = (u: number) => u * u * (3 - 2 * u);
const glance = (t: number, k: number) => { const c = (t + k * 5) % 7; return c < 1.4 ? (Math.sin((k * 13) % 6.28) > 0 ? 0.4 : -0.4) * Math.sin(c / 1.4 * Math.PI) : 0; };
const lerp3 = (a: V3, b: V3, u: number): V3 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
function sip(J: Joints, c: number) {
  let u = c < 0.2 ? c / 0.2 : c < 0.42 ? 1 : c < 0.62 ? 1 - (c - 0.42) / 0.2 : 0;
  u = u * u * (3 - 2 * u);
  J.wr[1] = lerp3([0.22, J.hipY + 0.52, -0.36], [0.07, J.hipY + 0.88, -0.3], u);
  J.el[1] = lerp3([0.34, J.hipY + 0.4, -0.12], [0.3, J.hipY + 0.52, -0.2], u);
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
export interface PoseOpts { yaw?: number; carry?: boolean; typing?: boolean; speak?: boolean; swing?: number; since?: number }
export function pose(state: PoseState, t: number, k = 0, o: PoseOpts = {}): Joints { return eyesBreath(pose0(state, t, k, o), t, k, state); }
function pose0(state: PoseState, t: number, k: number, o: PoseOpts): Joints {
  const zero: V3 = [0, 0, 0];
  const J: Joints = { hipY: 0, knee: both(zero, zero), ank: both(zero, zero), el: both(zero, zero), wr: both(zero, zero), blink: blink(t, k) };
  if (state === "walk") {
    const ph = t * Math.PI * 2 * 0.95, toe = {} as Record<Side, number>;
    let low = 9;
    for (const s of SIDES) {
      const off = s > 0 ? Math.PI : 0, sw = Math.sin(ph + off), a = 0.42 * sw, b = Math.max(0, Math.sin(ph + off + Math.PI / 2)) * 0.75;
      const kn: V3 = [s * 0.12, 0.98 - 0.45 * Math.cos(a), -0.45 * Math.sin(a)], an: V3 = [s * 0.12, kn[1] - 0.42 * Math.cos(a - b), kn[2] - 0.42 * Math.sin(a - b)];
      J.knee[s] = kn; J.ank[s] = an; toe[s] = -0.25 * sw; low = Math.min(low, an[1]);
    }
    J.toe = toe;
    const dy = 0.1 - low;
    J.hipY = 0.98 + dy;
    for (const s of SIDES) { J.knee[s][1] += dy; J.ank[s][1] += dy; }
    const sh = J.hipY + 0.66;
    for (const s of SIDES) {
      const c = -0.38 * Math.sin(ph + (s > 0 ? Math.PI : 0));
      J.el[s] = [s * 0.34, sh - 0.4 * Math.cos(c), -0.4 * Math.sin(c)];
      J.wr[s] = [s * 0.36, J.el[s][1] - 0.36 * Math.cos(c - 0.35), J.el[s][2] - 0.36 * Math.sin(c - 0.35)];
    }
    if (o.carry) { J.el[1] = [0.33, sh - 0.33, -0.1]; J.wr[1] = [0.24, sh - 0.36, -0.42]; }
    J.pitch = 0.05; J.yaw = o.yaw ?? 0;
    return J;
  }
  if (state === "coffeeStand") { const J2 = pose("stand", t, k, o); sip(J2, ((t + k) % 6) / 6); return J2; }
  if (state === "foos" || state === "pong" || state === "brew" || state === "reach" || state === "yawn" || state === "shrug") {
    // Standing at a corner (the approved mockup's poses).
    const J2 = pose0("stand", t, k, {}), r = o.swing ?? 0;
    if (state === "foos") {
      const a = r * 0.04 * Math.sin(t * 11 + k);
      for (const s of SIDES) { J2.el[s] = [s * 0.34, 1.12, -0.2]; J2.wr[s] = [s * 0.24 + a * s, 0.95, -0.5 + a]; }
      J2.pitch = 0.35;
    } else if (state === "pong") {
      J2.hipY = 0.93;
      for (const s of SIDES) { J2.knee[s] = [s * 0.16, 0.5, -0.09]; J2.ank[s] = [s * 0.19, 0.1, 0]; }
      J2.el[-1] = [-0.33, 1.28, -0.12]; J2.wr[-1] = [-0.2, 1.18, -0.38];
      J2.el[1] = lerp3([0.42, 1.24, 0.1], [0.26, 1.3, -0.26], r); J2.wr[1] = lerp3([0.55, 1.1, 0.05], [0.04, 1.24, -0.56], r);
      J2.pitch = 0.15; J2.yaw = 0.15 * Math.sin(t * 0.9 + k);
    } else if (state === "yawn") {
      const u = Math.sin(Math.min(1, Math.max(0, (o.since ?? 0) / 2.6)) * Math.PI);
      for (const s of SIDES) { J2.el[s] = lerp3(J2.el[s], [s * 0.34, 1.9, 0.02], u); J2.wr[s] = lerp3(J2.wr[s], [s * 0.1, 2.24, 0], u); }
      J2.pitch = -0.2 * u; J2.mouth = u > 0.6 ? 0.6 : 0;
    } else if (state === "shrug") {
      const u = Math.sin(Math.min(1, Math.max(0, (o.since ?? 0) / 1.2)) * Math.PI);
      for (const s of SIDES) { J2.el[s] = [s * 0.4, 1.24 + 0.06 * u, -0.08]; J2.wr[s] = [s * (0.39 + 0.16 * u), 0.9 + 0.3 * u, -0.03 - 0.25 * u]; }
      J2.pitch = -0.1 * u;
    } else {
      const a = Math.max(0, Math.sin(t * 5 + k)) ** 4 * 0.03;
      J2.el[1] = [0.3, 1.32, -0.2]; J2.wr[1] = [0.14, (state === "reach" ? 1 : 1.3) - a, -0.55];
      J2.pitch = state === "reach" ? 0.4 : 0.25;
    }
    return J2;
  }
  if (state === "stand" || state === "give" || state === "console") {
    J.hipY = 0.98;
    for (const s of SIDES) { J.knee[s] = [s * 0.12, 0.52, -0.01]; J.ank[s] = [s * 0.12, 0.1, 0]; J.el[s] = [s * 0.35, 1.24, 0.03]; J.wr[s] = [s * 0.39, 0.9, -0.03]; }
    J.yaw = o.yaw ?? 0; J.pitch = 0;
    if (state === "console") {
      const tap = (f: number, p: number) => (o.typing ? 0.014 * Math.max(0, Math.sin(t * f + p)) ** 3 : 0);
      for (const sd of SIDES) { J.el[sd] = [sd * 0.3, 1.2, -0.16]; J.wr[sd] = [sd * 0.12, 1.11 + tap(sd > 0 ? 15 : 17, sd > 0 ? 1.7 : 0), -0.4]; }
      J.pitch = 0.32;
    }
    if (state === "give") { const sh2 = 1.64; J.el[1] = [0.32, sh2 - 0.3, -0.2]; J.wr[1] = [0.2, sh2 - 0.32, -0.58]; }
    if (o.speak) J.mouth = Math.abs(Math.sin(t * 10 + k)) * (0.5 + 0.5 * Math.abs(Math.sin(t * 2.3)));
    return J;
  }
  sitLegs(J);
  const sh = J.hipY + 0.66;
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
    J.el[1] = [0.38, TOP + 0.04, -0.3]; J.wr[1] = [0.28 + 0.08 * gx, TOP + 0.24 + 0.07 * gy, -0.6]; J.palm = 1.1;
    J.yaw = (o.yaw ?? 0) + 0.45 * Math.sin(t * 0.9 + k); J.pitch = -0.04 + 0.04 * Math.sin(t * 2.2);
    J.mouth = Math.abs(Math.sin(t * 10 + k)) * (0.5 + 0.5 * Math.abs(Math.sin(t * 2.3)));
  } else if (state === "coffee") {
    const c = ((t + k * 2) % 8) / 8;
    let u = c < 0.12 ? c / 0.12 : c < 0.3 ? 1 : c < 0.42 ? 1 - (c - 0.3) / 0.12 : 0;
    u = ease3(u);
    J.wr[1] = lerp3([0.24, TOP + 0.07, -0.47], [0.07, J.hipY + 0.86, -0.3], u); J.el[1] = lerp3([0.33, TOP + 0.03, -0.2], [0.27, J.hipY + 0.5, -0.17], u);
    J.el[-1] = [-0.38, TOP + 0.02, -0.17]; J.wr[-1] = [-0.4 + 0.02 * Math.sin(t * 1.1 + k), TOP + 0.05, -0.47];
    J.pitch = 0.06 - 0.16 * u; J.yaw = glance(t, k) * (1 - u);
  } else if (state === "eat") {
    const c = ((t + k) % 4) / 4;
    let u = c < 0.2 ? c / 0.2 : c < 0.32 ? 1 : c < 0.5 ? 1 - (c - 0.32) / 0.18 : 0;
    u = ease3(u);
    const scoop = c > 0.8 ? 0.03 * Math.sin((c - 0.8) / 0.2 * Math.PI * 2) : 0;
    J.wr[1] = lerp3([0.03, TOP + 0.12 + scoop, -0.45], [0.06, J.hipY + 0.86, -0.3], u); J.el[1] = lerp3([0.3, TOP + 0.04, -0.2], [0.27, J.hipY + 0.5, -0.17], u);
    J.el[-1] = [-0.33, TOP + 0.02, -0.22]; J.wr[-1] = [-0.17, TOP + 0.05, -0.5];
    J.pitch = c > 0.7 || c < 0.15 ? 0.38 : 0.08; J.mouth = c > 0.32 && c < 0.75 ? 0.18 * Math.abs(Math.sin(t * 8)) : 0; J.yaw = c > 0.5 && c < 0.7 ? glance(t, k) : 0;
  } else if (state === "game") {
    const turn = 0.1 * Math.sin(t * 0.9 + k) * (Math.sin(t * 0.37 + k) > 0.4 ? 1 : 0.3);
    for (const s of SIDES) { J.el[s] = [s * 0.27, J.hipY + 0.34, -0.2]; J.wr[s] = [s * 0.1 + turn * 0.3, J.hipY + 0.47 + 0.012 * Math.max(0, Math.sin(t * (13 + s * 4) + k)) ** 2, -0.44]; }
    J.pitch = 0.62; J.roll = -turn; J.yaw = 0.04 * Math.sin(t * 1.3 + k); J.mouth = ((t + k) % 9) < 0.5 ? 0.4 : 0;
  } else if (state === "film") {
    J.el[1] = [0.38, TOP + 0.02, -0.17]; J.wr[1] = [0.4, TOP + 0.05, -0.47];
    J.el[-1] = [-0.3, J.hipY + 0.34, -0.08]; J.wr[-1] = [-0.12, J.hipY + 0.16, -0.36];
    const laugh = ((t + k * 3) % 10) < 1.3;
    J.pitch = laugh ? -0.08 + 0.04 * Math.sin(t * 14) : 0.04; J.mouth = laugh ? 0.6 : 0; J.roll = laugh ? 0.05 : 0; J.yaw = 0.03 * Math.sin(t * 0.25 + k);
  } else if (state === "book") {
    const c = ((t + k) % 7) / 7, turn = c > 0.86 ? Math.sin((c - 0.86) / 0.14 * Math.PI) : 0;
    for (const s of SIDES) { J.el[s] = [s * 0.3, TOP + 0.02, -0.2]; J.wr[s] = [s * 0.13, TOP + 0.14, -0.44]; }
    J.wr[1] = [0.13 - 0.2 * turn, TOP + 0.14 + 0.05 * turn, -0.46];
    J.pitch = 0.3 + 0.12 * c; J.yaw = 0.04 * Math.sin(t * 2.2 + k) * (1 - turn);
  } else if (state === "stretch") {
    const c = ((t + k) % 9) / 9, u = c < 0.45 ? Math.sin(c / 0.45 * Math.PI) : 0;
    for (const s of SIDES) { J.el[s] = lerp3([s * 0.33, TOP + 0.03, -0.3], [s * 0.34, sh + 0.26, 0.02], u); J.wr[s] = lerp3([s * 0.2, TOP + 0.05, -0.62], [s * 0.1, sh + 0.6, 0.0], u); }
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
  const mix = (x = 0, y = 0) => x + (y - x) * u, limb = (k: "knee" | "ank" | "el" | "wr") => both(lerp3(a[k][-1], b[k][-1], u), lerp3(a[k][1], b[k][1], u));
  return { ...b, hipY: mix(a.hipY, b.hipY), knee: limb("knee"), ank: limb("ank"), el: limb("el"), wr: limb("wr"), pitch: mix(a.pitch, b.pitch), yaw: mix(a.yaw, b.yaw), roll: mix(a.roll, b.roll), palm: mix(a.palm, b.palm), toe: undefined };
}

/** The guard: navy uniform, cap with a badge, a radio on the belt (the mockup's `is`). In the scene, not among the cast. */
export function makeGuard({ s, M, put, rb }: Kit): Rig {
  const rig = makeRig({ skin: 0x9a6a48, shirt: 0x1f2a44, collar: "shirt", placket: true, long: true, pants: 0x1a2133, shoes: 0x16161a, kind: "loafer", belt: 0x101114, hair: 0x111111, style: "short" });
  const navy = M(0x1a2338, { roughness: 0.6 }), brass = M(0xd9b45a, { metalness: 0.6, roughness: 0.35 }), blk = M(0x101114, { roughness: 0.4 });
  put(rig.head, new THREE.CylinderGeometry(0.225, 0.205, 0.11, 28), navy, 0, 0.19, 0.02);
  put(rig.head, new THREE.CylinderGeometry(0.23, 0.23, 0.02, 28), blk, 0, 0.14, 0.02);
  put(rig.head, new THREE.CylinderGeometry(0.15, 0.15, 0.02, 20, 1, false, Math.PI / 2, Math.PI), blk, 0, 0.14, -0.13);
  put(rig.head, rb(0.06, 0.06, 0.012, 0.01), brass, 0, 0.2, -0.205);
  put(rig.g, rb(0.07, 0.085, 0.014, 0.012), brass, -0.135, 1.55, -0.205);
  put(rig.g, rb(0.06, 0.1, 0.04, 0.01), blk, 0.21, 1.04, -0.1);
  s.add(rig.g);
  return rig;
}
