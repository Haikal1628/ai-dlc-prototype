import * as THREE from "three";
import { CORNERS } from "../office-layout";
import { PUDDLE, WET_SIGN, type SpillFrame } from "../office-lobby";
import { clay } from "./clay";
import type { Kit } from "./outside";
import { CAST, makeRig, pose } from "./rig";

/**
 * The gallon dispenser, which a click tips over, and what follows (PRD §12.12.7 "Detail kecil"): the water, the wet floor
 * sign and the cleaner with a mop and a bucket. When is in office-lobby.ts; here only how it looks.
 */
export interface Cooler {
  /** The dispenser itself: what a click has to hit. */
  root: THREE.Object3D;
  /** The cleaner's body, for the guard's greeting. */
  cleaner: THREE.Object3D;
  /** Draw this moment of a spill (`since` seconds after the click), or the dispenser at rest. */
  show(f: SpillFrame | null, since: number, t: number): void;
}

export function buildCooler(kit: Kit): Cooler {
  const k = clay(kit), { s, dark, M, E, rb, sphere, put, G } = k;
  const { x, z, ry } = CORNERS.water, cyl = (a: number, b: number, h: number, n: number) => new THREE.CylinderGeometry(a, b, h, n);
  // It tips over its west edge: the group turns there, the dispenser stands 0.22 m beside it.
  const root = G(x - 0.22, 0, z, ry), g = G(-0.22, 0, 0, 0, root);
  const shell = M(0xf4f1ec, { roughness: 0.45 }), dk = M(0x2a2c34, { roughness: 0.5 }), steel = M(0xc9ccd4, { metalness: 0.6, roughness: 0.3 });
  put(g, rb(0.44, 0.98, 0.42, 0.09), shell, 0, 0.49, 0);
  put(g, rb(0.36, 0.42, 0.02, 0.04), M(0xd9dbe0, { roughness: 0.5 }), 0, 0.42, -0.205);
  put(g, rb(0.34, 0.24, 0.06, 0.05), dk, 0, 0.8, -0.2);
  for (const [tx, c, l] of [[-0.075, 0x3d8de0, 0x4cc9ff], [0.075, 0xe0453a, 0xff6a3a]] as const) {
    put(g, rb(0.06, 0.05, 0.06, 0.02), M(c, { roughness: 0.35 }), tx, 0.88, -0.235);
    put(g, cyl(0.012, 0.01, 0.05, 12), steel, tx, 0.84, -0.245);
    put(g, sphere(0.008, 10, 8), E(l, 3), tx * 1.6, 0.93, -0.24);
  }
  put(g, rb(0.26, 0.02, 0.08, 0.008), steel, 0, 0.7, -0.22);
  put(g, cyl(0.15, 0.16, 0.05, 32), shell, 0, 1.0, 0);
  const lathe = (pts: readonly (readonly [number, number])[]) => new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), 40);
  const wet = (opacity: number, c = 0x5fb0e0) => M(c, { roughness: 0.06, transparent: true, opacity, depthWrite: false });
  const water = put(g, lathe([[0, 0], [0.04, 0], [0.065, 0.06], [0.155, 0.12], [0.165, 0.2], [0.163, 0.36], [0, 0.36]]), wet(0.55), 0, 1.02, 0);
  put(g, lathe([[0, 0], [0.04, 0], [0.045, 0.04], [0.07, 0.06], [0.16, 0.12], [0.175, 0.2], [0.172, 0.32], [0.176, 0.44], [0.17, 0.52], [0.12, 0.56], [0, 0.565]]),
    wet(0.35, 0x9fd4ff), 0, 1.015, 0);
  put(g, cyl(0.046, 0.046, 0.03, 20), M(0x3d8de0), 0, 1.01, 0);

  // The puddle: a few flat ovals; the drops that fly out while it falls.
  const puddle = G(PUDDLE.x, 0.035, PUDDLE.z, ry), pool = wet(dark ? 0.55 : 0.7, 0x6fb6de);
  ([[0, 0, 0.62, 0.42], [0.42, 0.1, 0.4, 0.3], [-0.3, 0.12, 0.36, 0.26], [0.18, -0.26, 0.34, 0.22], [0.7, -0.12, 0.2, 0.16], [-0.55, -0.12, 0.16, 0.12]] as const)
    .forEach(([px, pz, a, b], i) => {
      const o = put(puddle, new THREE.CircleGeometry(1, 32), pool, px, i * 0.0005, pz, -Math.PI / 2);
      o.scale.set(a, b, 1); o.castShadow = false;
    });
  const rnd = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
  const drops = Array.from({ length: 10 }, (_, i) => ({ m: put(s, sphere(0.03, 8, 6), pool, 0, 0, 0), life: 0.6 + rnd(i + 1) * 1.2, side: (rnd(i + 11) - 0.5) * 0.9, rise: 1.6 + rnd(i + 21) * 1.4 }));

  const sign = G(WET_SIGN.x, 0, WET_SIGN.z, WET_SIGN.ry), yellow = M(0xf6c31c, { roughness: 0.5 });
  for (const sd of [-1, 1]) put(sign, rb(0.36, 0.62, 0.02, 0.03), yellow, 0, 0.3, sd * 0.1, sd * -0.32);
  {
    const c = document.createElement("canvas"), font = getComputedStyle(document.body).fontFamily;
    c.width = 256; c.height = 420;
    const q = c.getContext("2d")!;
    q.fillStyle = "#f6c31c"; q.fillRect(0, 0, 256, 420);
    q.strokeStyle = q.fillStyle = "#1b1d24"; q.lineWidth = 14; q.lineJoin = "round";
    q.beginPath(); q.moveTo(128, 60); q.lineTo(212, 210); q.lineTo(44, 210); q.closePath(); q.stroke();
    q.fillRect(121, 104, 14, 60); q.fillRect(121, 176, 14, 14);
    q.textAlign = "center"; q.font = `700 40px ${font}`; q.fillText("Wet floor", 128, 270, 236); q.font = `600 28px ${font}`; q.fillText("Careful", 128, 322, 236);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    put(sign, new THREE.PlaneGeometry(0.3, 0.5), new THREE.MeshBasicMaterial({ map }), 0, 0.32, 0.124, -0.32).castShadow = false;
  }

  const rig = makeRig(CAST.ob, kit), mop = G(), bucket = G();
  s.add(rig.g);
  put(mop, cyl(0.018, 0.018, 1.35, 10), M(0x8a6a44, { roughness: 0.6 }), 0, -0.35, 0);
  put(mop, rb(0.36, 0.05, 0.12, 0.02), M(0x3d7fd0, { roughness: 0.9 }), 0, -1.02, 0);
  for (let i = 0; i < 9; i++) put(mop, cyl(0.012, 0.01, 0.12, 6), M(0xe9edf2, { roughness: 1 }), -0.16 + i * 0.04, -1.08, 0.02 * ((i % 3) - 1));
  put(bucket, new THREE.CylinderGeometry(0.17, 0.14, 0.28, 24, 1, true), M(0xf2c230, { roughness: 0.5, side: THREE.DoubleSide }), 0, 0.14, 0);
  put(bucket, new THREE.TorusGeometry(0.165, 0.01, 8, 24, Math.PI), M(0x9aa0aa), 0, 0.27, 0, 0, Math.PI / 2);
  put(bucket, cyl(0.14, 0.14, 0.01, 24), M(0xf2c230), 0, 0.005, 0);
  put(bucket, cyl(0.155, 0.155, 0.01, 24), wet(0.7, 0x8fc7e8), 0, 0.22, 0);

  const down = new THREE.Vector3(0, -1, 0), at = new THREE.Vector3(), dir = new THREE.Vector3(), hand = new THREE.Vector3();
  /** What is left in the bottle: nobody brings a new gallon. */
  let left = 1;
  const show: Cooler["show"] = (f, since, t) => {
    const c = f?.cleaner ?? null;
    if (f) left = Math.min(left, f.water);
    water.scale.y = left;
    root.rotation.z = -(f?.tip ?? 0);
    const wide = f?.puddle ?? 0, size = Math.min(1, wide * 1.4) * (0.6 + 0.4 * wide);
    puddle.visible = wide > 0.01; puddle.scale.set(size, 1, size);
    sign.visible = !!f && f.sign > 0; sign.scale.setScalar(Math.max(0.01, f?.sign ?? 0));
    for (const { m, life, side, rise } of drops) {
      const age = since - 0.68, u = age / life;
      m.visible = !!f && u > 0 && u < 1;
      if (!m.visible) continue;
      m.position.set(x - 1.85 - u * (1.1 + side), Math.max(0, 0.04 + rise * u - (2.45 * age * age) / life), z + 0.05 - 0.6 * side * u);
      m.visible = m.position.y > 0.03;
    }
    rig.g.visible = mop.visible = bucket.visible = !!c;
    if (!c) return;
    const { act, ry: face } = c, busy = act === "lift" || act === "mop";
    rig.g.position.set(c.x, 0, c.z); rig.g.rotation.y = face;
    const p = pose(busy ? "give" : act === "walk" ? "walk" : "stand", t, 7.7, { carry: act === "walk" });
    // The left arm hangs clear of the leg, its fist around the bucket's handle.
    if (act !== "mop") { p.el[-1] = [-0.42, 1.36, 0.05]; p.wr[-1] = [-0.45, 1.03, -0.03]; p.grip = { ...p.grip, [-1]: 0.9 } as typeof p.grip; }
    rig.apply(p);
    rig.g.updateWorldMatrix(true, true);
    rig.hand.getWorldPosition(hand);
    if (act === "mop") {
      // The mop's head sweeps in front of the cleaner; the handle runs from it to the right hand.
      const sweep = 0.3 * Math.sin((since * 4.2) % (Math.PI * 2)), fx = -Math.sin(face), fz = -Math.cos(face);
      at.set(c.x + fx * 0.8 + fz * sweep, 0.03, c.z + fz * 0.8 - fx * sweep);
      dir.copy(at).sub(hand).normalize();
      mop.quaternion.setFromUnitVectors(down, dir); mop.position.copy(at).addScaledVector(dir, -1.05);
      bucket.position.set(c.x - 0.55, 0, c.z + 0.1);
    } else {
      mop.position.copy(hand); mop.position.y += 0.05;
      mop.rotation.set(0, face, 0); mop.rotateX(-0.12);
      rig.handL.getWorldPosition(bucket.position); bucket.position.y = Math.max(0, bucket.position.y - 0.44); bucket.rotation.y = face;
    }
  };
  show(null, 0, 0);
  return { root, cleaner: rig.g, show };
}
