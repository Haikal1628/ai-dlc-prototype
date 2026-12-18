import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { DESKS, DOOR, TABLE } from "../office-layout";
import { OFFICE_WHO, type OfficeScene, type OfficeWho } from "../office-model";
import { along, pathLength, route, spotOf, type Pt, type Spot } from "../office-walk";
import { buildOutside, type Kit } from "./outside";
import { CAST, makeRig, pose, type CastKey, type PoseState, type Rig } from "./rig";
import { buildRoom } from "./room";

/**
 * The 3D office's scene (PRD §12.12, the approved v2 mockup `.superpowers/scratch/review/kantor-3d-v2/office3d.js`). The
 * office/ folder is the only place that imports three.js (architecture.test.ts LAZY_LIBS), reached only through import()
 * from OfficeView. It draws what `show(scene)` says and nothing of its own (§12.12.8): who sits where, who works, whose
 * turn it is at the table, the checks' lamp. When a scene moves someone, they get up and walk there by the route of
 * office-walk.ts (the Owner first, the agents once the Owner sits, §12.12.3), people in and out through the door, which
 * opens for them. The people breathe, blink and type while the canvas is in view; the loop stops while it is off screen
 * or the tab is hidden. Reduced motion never reaches here (OfficeView shows the still).
 */
export interface Office {
  /** Draw this scene; `speaker` (the bubble's) talks and the others at the table turn to them. */
  show(scene: OfficeScene, speaker?: OfficeWho | null): void;
  /** Keep this element over the speaker's head each frame (the HTML bubble), hidden while no one seated speaks. */
  follow(el: HTMLElement | null): void;
  dispose(): void;
}

type Agent = keyof typeof DESKS;
const CAST_OF: Record<OfficeWho, CastKey> = {
  owner: "owner", approver: "approver", ba: "ba", planner: "sa", architect: "arch", designer: "design",
  testauto: "testauto", builder: "se", security: "security", qa: "qa",
};
/** Who types and who reads with a hand on the mouse while working (both are "working at the desk"). */
const TYPES: ReadonlySet<OfficeWho> = new Set(["builder", "testauto", "ba", "security"]);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Walking pace, metres per second, and how far apart the agents reach the table after the Owner sits. */
const PACE = 1.3, SPACING = 0.25;
const DOOR_AT: Pt = { x: -7.6, z: (DOOR.z0 + DOOR.z1) / 2 };
const sameSpot = (a: Spot | null, b: Spot | null) => JSON.stringify(a) === JSON.stringify(b);
/** Where a scene puts someone: their desk, their chair at the table, the console, or (null) out of the room. */
function spotFor(w: OfficeWho, place: OfficeScene["who"][OfficeWho]["place"]): Spot | null {
  if (place === "out") return null;
  if (place === "console") return { kind: "console" };
  if (place === "table" || w === "owner" || w === "approver") return { kind: "table", who: w };
  return { kind: "desk", who: w as Agent };
}
interface Walk { path: Pt[]; len: number; d: number; wait: number; to: Spot | null; carry: boolean }
interface Body { rig: Rig; k: number; spot: Spot | null; walk: Walk | null }

export function createOffice(host: HTMLElement, o: { dark: boolean }): Office {
  const dark = o.dark;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = dark ? 0.9 : 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.style.display = "block";
  host.appendChild(renderer.domElement);

  const s = new THREE.Scene();
  s.background = new THREE.Color(dark ? 0x15161b : 0x6a6d76);
  const pmrem = new THREE.PMREMGenerator(renderer);
  s.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  s.environmentIntensity = dark ? 0.15 : 0.35;
  // The mockup's top view, slightly tilted (§12.12.7 "Pandangan atas").
  const cam = new THREE.PerspectiveCamera(15.5, 36 / 21.5, 1, 200);
  cam.position.set(30, 22, 34);
  cam.lookAt(0.3, 0.9, 0.2);

  s.add(new THREE.HemisphereLight(dark ? 0x6a5aa0 : 0xffe8cc, dark ? 0x1a1022 : 0x7a4a3a, dark ? 0.3 : 0.6));
  const key = new THREE.DirectionalLight(dark ? 0x9db0ff : 0xffe0b8, dark ? 0.45 : 2.4);
  key.position.set(10, 16, 12);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 4;
  key.shadow.bias = -0.0004;
  Object.assign(key.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 50 });
  s.add(key);

  const kit: Kit = {
    s, dark,
    M: (c, x = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, metalness: 0, ...x }),
    E: (c, i = 2) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: i }),
    rb: (w, h, d, r = 0.05) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)),
    put: (parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = m.receiveShadow = true;
      parent.add(m);
      return m;
    },
    G: (x = 0, y = 0, z = 0, ry = 0, p = s) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; p.add(g); return g; },
  };
  const outside = buildOutside(kit);
  const room = buildRoom(kit);
  const liveMat = kit.E(0x3a3d46, 0);
  kit.put(s, new THREE.SphereGeometry(0.1, 16, 12), liveMat, -2.45, 3.3, -4.88);

  // Everyone, as the mockup's figures; a per-person offset keeps them out of step.
  const people = new Map<OfficeWho, Body>();
  OFFICE_WHO.forEach((w, i) => {
    const rig = makeRig(CAST[CAST_OF[w]]);
    rig.g.visible = false;
    s.add(rig.g);
    people.set(w, { rig, k: i * 1.37, spot: null, walk: null });
  });

  let scene: OfficeScene | null = null, speaker: OfficeWho | null = null, bubble: HTMLElement | null = null;
  /** Seat a body at its place: at the desk facing it, at the table facing its middle, at the console. */
  const seat = (b: Body) => {
    const g = b.rig.g, sp = b.spot;
    g.visible = !!sp;
    if (!sp) return;
    const p = spotOf(sp);
    g.position.set(p.x, 0, p.z);
    g.rotation.y = sp.kind === "desk" ? DESKS[sp.who].ry : sp.kind === "table" ? Math.atan2(p.x - TABLE.x, p.z - TABLE.z) : 0;
  };
  /** Send a body to its scene place: from where it sits (or the door, or where it is mid-walk); `arrive` says when it
   * may get there at the earliest (seconds from now), so it sets off late enough not to beat the Owner to the table. */
  const send = (b: Body, to: Spot | null, arrive: number, carry: boolean) => {
    const from = b.walk ? b.walk.to : b.spot;
    const path = route(from ?? { kind: "door" }, to ?? { kind: "door" });
    if (b.walk) path[0] = { x: b.rig.g.position.x, z: b.rig.g.position.z };
    const len = pathLength(path);
    b.walk = { path, len, d: 0, wait: b.walk ? 0 : Math.max(0, arrive - len / PACE), to, carry };
  };
  const place = (first: boolean) => {
    // The Owner (and the Approver) first: an agent heading for the table sets off once the Owner would be seated.
    let owner = 0, nth = 0;
    for (const w of ["owner", "approver", ...OFFICE_WHO.filter((x) => x !== "owner" && x !== "approver")] as OfficeWho[]) {
      const b = people.get(w)!, to = spotFor(w, scene!.who[w].place);
      if (first) { b.spot = to; b.walk = null; seat(b); continue; }
      if (sameSpot(b.walk ? b.walk.to : b.spot, to)) continue;
      const human = w === "owner" || w === "approver";
      const arrive = human ? 0 : (to?.kind === "table" ? owner + SPACING : 0) + SPACING * nth++;
      send(b, to, arrive, w === "owner" && !b.spot && !b.walk);
      if (human && to?.kind === "table") owner = Math.max(owner, b.walk!.len / PACE);
    }
  };
  /** One frame of walking: those on their way move along their route and sit down when they arrive. */
  const walk = (dt: number) => {
    for (const b of people.values()) {
      const wk = b.walk;
      if (!wk) continue;
      if (wk.wait > 0) { wk.wait -= dt; continue; }
      wk.d += PACE * dt;
      const at = along(wk.path, wk.d), g = b.rig.g;
      g.visible = true;
      g.position.set(at.x, 0, at.z);
      g.rotation.y += wrap(at.heading - g.rotation.y) * Math.min(1, dt * 10);
      if (at.done) { b.spot = wk.to; b.walk = null; seat(b); }
    }
  };
  // What each body does this frame: walking, standing up to go, or what its place and the scene say.
  const stateOf = (w: OfficeWho): { st: PoseState; yaw?: number; typing?: boolean; carry?: boolean } => {
    const b = people.get(w)!, it = scene!.who[w], sp = b.spot;
    if (b.walk) return b.walk.wait > 0 ? { st: "stand" } : { st: "walk", carry: b.walk.carry };
    if (sp?.kind === "console") return { st: "console", typing: scene!.ci === "run" };
    if (sp?.kind === "table") {
      const talker = speaker && people.get(speaker)!.spot?.kind === "table" ? speaker : scene!.chair;
      if (talker === w) return { st: "talk" };
      const them = talker ? people.get(talker)! : null;
      if (!them || them.walk || them.spot?.kind !== "table") return { st: "listen" };
      const me = b.rig.g.position, there = them.rig.g.position;
      const toward = Math.atan2(me.x - there.x, me.z - there.z);
      return { st: "listen", yaw: Math.max(-0.9, Math.min(0.9, wrap(toward - b.rig.g.rotation.y))) };
    }
    if (it.doing === "work") return { st: TYPES.has(w) ? "type" : "mouse" };
    if (it.doing === "wait") return { st: "read" };
    return { st: "stretch" };
  };
  // The door opens while someone walks near it and closes behind them.
  const doorSwing = (dt: number) => {
    let near = false;
    for (const b of people.values()) if (b.walk && b.walk.wait <= 0 && Math.hypot(b.rig.g.position.x - DOOR_AT.x, b.rig.g.position.z - DOOR_AT.z) < 1.8) near = true;
    room.door.rotation.y += ((near ? 1.4 : 0) - room.door.rotation.y) * Math.min(1, dt * 4);
  };
  // The bubble rides over the speaker's head while they sit or stand at their place.
  const head = new THREE.Vector3();
  const anchor = () => {
    if (!bubble) return;
    const b = speaker ? people.get(speaker) : undefined;
    if (!b || !b.rig.g.visible || b.walk) { bubble.style.visibility = "hidden"; return; }
    b.rig.head.getWorldPosition(head);
    head.y += 0.45;
    head.project(cam);
    const w = host.clientWidth, h = host.clientHeight;
    bubble.style.transform = `translate(${((head.x + 1) / 2) * w}px, ${((1 - head.y) / 2) * h}px) translate(-50%, -100%)`;
    bubble.style.visibility = "visible";
  };

  let frames = 0, last = 0;
  const frame = (t: number) => {
    const dt = Math.min(0.1, Math.max(0, t - last));
    last = t;
    outside(t);
    room.tick(t);
    if (scene) {
      walk(dt);
      doorSwing(dt);
      for (const w of OFFICE_WHO) {
        const { rig, k } = people.get(w)!;
        if (!rig.g.visible) continue;
        const { st, ...opts } = stateOf(w);
        rig.apply(pose(st, t, k, opts));
      }
    }
    anchor();
    if (frames++ % 6 === 0) renderer.shadowMap.needsUpdate = true;
    renderer.render(s, cam);
  };

  // The loop runs only while the canvas is on screen and the tab is visible.
  let raf = 0, inView = true;
  const t0 = performance.now(), now = () => (performance.now() - t0) / 1000;
  const loop = () => { raf = requestAnimationFrame(loop); frame(now()); };
  const sync = () => {
    const run = inView && !document.hidden;
    if (run && !raf) raf = requestAnimationFrame(loop);
    if (!run && raf) { cancelAnimationFrame(raf); raf = 0; }
  };
  const io = new IntersectionObserver((e) => { inView = e.some((x) => x.isIntersecting); sync(); });
  io.observe(host);
  document.addEventListener("visibilitychange", sync);

  const size = () => {
    const w = host.clientWidth, h = host.clientHeight || w * 21.5 / 36;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    cam.aspect = w / h; cam.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true;
    frame(now());
  };
  const ro = new ResizeObserver(size);
  ro.observe(host);
  size();
  sync();

  return {
    show(next, said = null) {
      const first = !scene;
      scene = next;
      speaker = said;
      place(first);
      room.show(next);
      liveMat.color.set(next.live ? 0x5fe08a : 0x3a3d46);
      liveMat.emissive.set(next.live ? 0x5fe08a : 0x000000);
      liveMat.emissiveIntensity = next.live ? (dark ? 1.4 : 2.2) : 0;
      renderer.shadowMap.needsUpdate = true;
      frame(now());
    },
    follow(el) { bubble = el; anchor(); },
    dispose() {
      cancelAnimationFrame(raf); raf = 0;
      io.disconnect(); ro.disconnect();
      document.removeEventListener("visibilitychange", sync);
      const textures = new Set<THREE.Texture>(), materials = new Set<THREE.Material>(room.materials);
      s.traverse((x) => {
        if (!(x instanceof THREE.Mesh)) return;
        x.geometry.dispose();
        for (const m of Array.isArray(x.material) ? x.material : [x.material]) materials.add(m);
      });
      for (const m of materials) {
        for (const v of Object.values(m)) if (v instanceof THREE.Texture) textures.add(v);
        m.dispose();
      }
      for (const t of textures) t.dispose();
      s.environment?.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
