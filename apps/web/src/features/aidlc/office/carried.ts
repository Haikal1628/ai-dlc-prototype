import * as THREE from "three";
import { DUR } from "@starterkit/ui/motion";
import { CABINETS, DESKS, RACK, TABLE, TABLE_ANGLE, WAIT_SHELF } from "../office-layout";
import type { FolderAt, FolderTag, Worker } from "../office-story";
import type { Body } from "./crew";
import type { Kit } from "./outside";

/**
 * What goes from hand to hand in the 3D office (PRD §12.12.4): the run's one folder in the colour of whoever brought it,
 * with the QA Engineer's stamp and the orange band of a paused run; the request's paper; the lines of light when the work is
 * given out; the archive's drawer with its lamp. The crew says where each is (crew.ts), this draws it there and lets it
 * glide from a hand to a desk and back.
 */
export interface Carried {
  /** Where the folder lies, or in whose hands it is; `by`: whoever brought it last. */
  folder(at: FolderAt | null, held: Body | null, by: Worker | null, dt: number): void;
  paper(at: Body | "table" | null, dt: number): void;
  assign(to: readonly Worker[]): void;
  /** The run's own marks on the folder: the label's tone as a stamp, the band while it is paused. */
  mark(m: { stamp: FolderTag["tone"] | null; paused: boolean }): void;
  tick(dt: number): void;
  /** Just above the folder, for its label; null while there is none to see. */
  above(out: THREE.Vector3): THREE.Vector3 | null;
  /** Everything is where it is said to be, and no line of light is left. */
  still(): boolean;
}

/** The mockup's folders: each role's colour, light enough for a stamp to show. */
const COVER: Record<Worker, number> = { planner: 0xb9adff, architect: 0x9adbd6, designer: 0xf8c4dc, builder: 0x9fe6c0, security: 0xf3b0a6, qa: 0x8fb6ef };
const LIGHT: Partial<Record<Worker, number>> = { designer: 0xe86fa8, builder: 0x3fae74 };
const STAMP: Record<FolderTag["tone"], number> = { ok: 0x16a36a, down: 0xe0453a, wait: 0xff9b30 };
const smooth = (u: number) => u * u * (3 - 2 * u);
/** How far the archive's top drawer comes out. */
const DRAWER = 0.36;
const DRAWER_AT = { x: CABINETS.x - 0.35, y: 1.19, z: CABINETS.z + 0.31 } as const;

/** The middle of the folder where it lies, and which way it is turned. */
export function layOf(at: Exclude<FolderAt, "archive">): { x: number; y: number; z: number; ry: number } {
  if (at === "table") return { x: TABLE.x + 0.42, y: 0.978, z: TABLE.z - 0.12, ry: 1.2 };
  if (at === "rack") return { x: RACK.x, y: 2.017, z: RACK.z - 0.12, ry: 0 };
  if (at === "shelf") return { x: WAIT_SHELF.x - 0.3, y: 1.162, z: WAIT_SHELF.z, ry: WAIT_SHELF.ry - 0.2 };
  // Left of the keyboard, clear of the books.
  const d = DESKS[at], s = Math.sin(d.ry), c = Math.cos(d.ry), x = -0.41, z = 0.2;
  return { x: d.x + x * c + z * s, y: 0.972, z: d.z - x * s + z * c, ry: d.ry + 0.12 };
}

/** One thing that lies somewhere or is held: it glides over whenever that changes. */
interface Thing { g: THREE.Group; key: string; from: THREE.Vector3; ry: number; u: number }

export function buildCarried(k: Kit): Carried {
  const { s, M, E, rb, put, G } = k;
  const thing = (): Thing => { const g = G(); g.visible = false; return { g, key: "", from: new THREE.Vector3(), ry: 0, u: 1 }; };

  const folder = thing(), cover = M(COVER.planner, { roughness: 0.5 }), stampMat = M(STAMP.ok, { roughness: 0.6 });
  put(folder.g, rb(0.25, 0.012, 0.32, 0.005), cover, 0, -0.01, 0);
  put(folder.g, rb(0.235, 0.012, 0.3, 0.003), M(0xffffff, { roughness: 0.9 }), 0.004, 0, 0);
  put(folder.g, rb(0.25, 0.008, 0.32, 0.004), cover, 0, 0.011, 0);
  put(folder.g, rb(0.09, 0.008, 0.03, 0.003), cover, -0.06, 0.011, -0.172);
  const stamp = put(folder.g, new THREE.CylinderGeometry(0.055, 0.055, 0.004, 24), stampMat, 0.03, 0.017, 0.04);
  const band = put(folder.g, rb(0.258, 0.034, 0.05, 0.004), M(0xff9b30, { roughness: 0.6 }), 0, 0, -0.08);
  stamp.visible = band.visible = false;

  const paper = thing();
  put(paper.g, rb(0.22, 0.008, 0.3, 0.003), M(0xffffff, { roughness: 0.9 }), 0, 0, 0);
  for (let i = 0; i < 5; i++) put(paper.g, rb(i ? 0.15 - (i % 2) * 0.03 : 0.1, 0.002, i ? 0.008 : 0.016, 0.001), M(0x8a90a0), i ? 0 : -0.025, 0.005, -0.1 + i * 0.035);

  // The archive's top drawer slides out of the first cabinet, the folder goes in, the lamp above it turns green.
  const steel = M(0xb9bec8, { metalness: 0.3, roughness: 0.5 }), drawer = G(DRAWER_AT.x, DRAWER_AT.y, DRAWER_AT.z);
  put(drawer, rb(0.52, 0.36, 0.02, 0.008), steel, 0, 0, -0.005);
  put(drawer, rb(0.4, 0.03, 0.03, 0.01), M(0x555555), 0, 0, 0.015);
  for (const x of [-0.24, 0.24]) put(drawer, rb(0.015, 0.2, 0.5, 0.004), steel, x, -0.05, -0.26);
  put(drawer, rb(0.48, 0.015, 0.5, 0.004), steel, 0, -0.15, -0.26);
  const lampOff = new THREE.Color(0x3a3d46), lampOn = new THREE.Color(0x5fe08a), archived = E(0x3a3d46, 0);
  put(s, new THREE.SphereGeometry(0.05, 16, 12), archived, DRAWER_AT.x, 1.44, CABINETS.z + 0.22);
  let out = 0, putting = false;

  // A line of light from the table to each desk the work goes to, drawn from the table outward, then gone.
  const RADIAL = 6, ALONG = 40;
  const lines = new Map<Worker, { mesh: THREE.Mesh; m: THREE.MeshBasicMaterial; t: number }>((Object.keys(LIGHT) as Worker[]).map((w) => {
    const d = DESKS[w], a = new THREE.Vector3(TABLE.x, 1.0, TABLE.z), b = new THREE.Vector3(d.x, 1.0, d.z), mid = a.clone().add(b).multiplyScalar(0.5).setY(2.5);
    const m = new THREE.MeshBasicMaterial({ color: LIGHT[w], transparent: true, opacity: 0, toneMapped: false, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), ALONG, 0.035, RADIAL), m);
    mesh.visible = false; s.add(mesh);
    return [w, { mesh, m, t: -1 }];
  }));

  const V = new THREE.Vector3();
  /** Move `x` to its place this frame: `target` writes it to V and answers the turn. */
  const glide = (x: Thing, key: string | null, target: () => number, dt: number) => {
    if (key === null) { x.g.visible = false; x.key = ""; return; }
    if (key !== x.key) {
      if (x.key) { x.from.copy(x.g.position); x.ry = x.g.rotation.y; x.u = 0; } else x.u = 1;
      x.key = key;
    }
    x.g.visible = true;
    const ry = target();
    x.u = Math.min(1, x.u + dt / DUR.tween);
    const u = smooth(x.u);
    x.g.position.lerpVectors(x.from, V, u);
    // Lifted a little on the way, so it never cuts through an edge.
    x.g.position.y += 0.12 * Math.sin(Math.PI * u);
    x.g.rotation.y = x.ry + Math.atan2(Math.sin(ry - x.ry), Math.cos(ry - x.ry)) * u;
  };
  const inHand = (b: Body) => { b.rig.g.updateWorldMatrix(true, true); b.rig.hand.getWorldPosition(V); V.y -= 0.02; return b.rig.g.rotation.y; };

  return {
    folder(at, held, by, dt) {
      if (by) cover.color.setHex(COVER[by]);
      // Into the drawer while it is open; nothing to see once it is shut.
      const filed = at === "archive";
      if (filed && folder.key && folder.key !== "archive") putting = true;
      const lit = filed ? lampOn : lampOff;
      if (!archived.color.equals(lit)) { archived.color.copy(lit); archived.emissive.copy(lit); archived.emissiveIntensity = filed ? 2 : 0; }
      const key = held ? `hand:${held.w}` : at;
      if (held && !held.rig.g.visible) { folder.g.visible = false; return; }
      glide(folder, key, () => {
        if (held) return inHand(held);
        if (at === "archive") { V.set(DRAWER_AT.x, DRAWER_AT.y - 0.12, DRAWER_AT.z - 0.2 + smooth(out) * DRAWER); return 0; }
        const p = layOf(at!);
        V.set(p.x, p.y, p.z);
        return p.ry;
      }, dt);
      if (filed && folder.u >= 1) putting = false;
      // Someone comes to the archive with it: the drawer opens for them.
      const near = held?.spot?.kind === "cabinet" && !held.walk;
      out = Math.max(0, Math.min(1, out + ((near || putting) ? dt : -dt) / DUR.tween));
      drawer.position.z = DRAWER_AT.z + smooth(out) * DRAWER;
      if (filed && out === 0 && !putting) folder.g.visible = false;
    },
    paper(at, dt) {
      if (at && at !== "table" && !at.rig.g.visible) { paper.g.visible = false; paper.key = "hand"; return; }
      const a = TABLE_ANGLE.owner;
      glide(paper, at === null ? null : at === "table" ? "table" : "hand", () => {
        if (at !== "table") return inHand(at!);
        V.set(TABLE.x + Math.cos(a) * 0.86, 0.966, TABLE.z + Math.sin(a) * 0.86);
        return Math.atan2(Math.cos(a), Math.sin(a)) + 0.15;
      }, dt);
    },
    assign(to) { for (const w of to) { const l = lines.get(w); if (l) l.t = 0; } },
    mark({ stamp: tone, paused }) {
      stamp.visible = !!tone && !paused;
      if (tone) stampMat.color.setHex(STAMP[tone]);
      band.visible = paused;
    },
    tick(dt) {
      for (const l of lines.values()) {
        if (l.t < 0) continue;
        l.t += dt;
        // Out to the desk, a moment there, then gone.
        const go = Math.min(1, l.t / DUR.flash), fade = Math.max(0, Math.min(1, (l.t - DUR.flash - DUR.flash) / DUR.tween));
        l.mesh.geometry.setDrawRange(0, Math.ceil(smooth(go) * ALONG) * RADIAL * 6);
        l.m.opacity = 0.9 * (1 - fade);
        l.mesh.visible = fade < 1;
        if (fade >= 1) l.t = -1;
      }
    },
    above(v) {
      if (!folder.g.visible) return null;
      v.copy(folder.g.position); v.y += 0.12;
      return v;
    },
    still: () => folder.u >= 1 && paper.u >= 1 && [...lines.values()].every((l) => l.t < 0) && (out === 0 || out === 1),
  };
}
