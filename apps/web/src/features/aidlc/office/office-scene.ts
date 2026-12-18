import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { CONSOLE, DESKS, TABLE, deskSeat, tableSeat } from "../office-layout";
import { OFFICE_WHO, type OfficeScene, type OfficeWho } from "../office-model";
import { buildOutside, type Kit } from "./outside";
import { CAST, makeRig, pose, type CastKey, type PoseState, type Rig } from "./rig";
import { buildRoom } from "./room";

/**
 * The 3D office's scene (PRD §12.12, the approved v2 mockup `.superpowers/scratch/review/kantor-3d-v2/office3d.js`). The
 * office/ folder is the only place that imports three.js (architecture.test.ts LAZY_LIBS), reached only through import()
 * from OfficeView. It draws what `show(scene)` says and nothing of its own (§12.12.8): who sits where, who works, whose
 * turn it is at the table, the checks' lamp. The people breathe, blink and type while the canvas is in view; the loop
 * stops while it is off screen or the tab is hidden. Reduced motion never reaches here (OfficeView shows the still).
 */
export interface Office { show(scene: OfficeScene): void; dispose(): void }

type Agent = keyof typeof DESKS;
const CAST_OF: Record<OfficeWho, CastKey> = {
  owner: "owner", approver: "approver", ba: "ba", planner: "sa", architect: "arch", designer: "design",
  testauto: "testauto", builder: "se", security: "security", qa: "qa",
};
/** Who types and who reads with a hand on the mouse while working (both are "working at the desk"). */
const TYPES: ReadonlySet<OfficeWho> = new Set(["builder", "testauto", "ba", "security"]);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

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
  const people = new Map<OfficeWho, { rig: Rig; k: number }>();
  OFFICE_WHO.forEach((w, i) => {
    const rig = makeRig(CAST[CAST_OF[w]]);
    rig.g.visible = false;
    s.add(rig.g);
    people.set(w, { rig, k: i * 1.37 });
  });

  let scene: OfficeScene | null = null;
  const atTable = (w: OfficeWho) => scene!.who[w].place === "table" || ((w === "owner" || w === "approver") && scene!.who[w].place !== "out");
  const place = () => {
    for (const w of OFFICE_WHO) {
      const { rig } = people.get(w)!, it = scene!.who[w];
      rig.g.visible = it.place !== "out";
      if (!rig.g.visible) continue;
      if (it.place === "console") { rig.g.position.set(CONSOLE.x, 0, CONSOLE.z); rig.g.rotation.y = 0; continue; }
      if (!atTable(w)) {
        const p = deskSeat(w as Agent);
        rig.g.position.set(p.x, 0, p.z); rig.g.rotation.y = DESKS[w as Agent].ry;
        continue;
      }
      const p = tableSeat(w);
      rig.g.position.set(p.x, 0, p.z); rig.g.rotation.y = Math.atan2(p.x - TABLE.x, p.z - TABLE.z);
    }
  };
  // What each body does this frame, from the scene: the one whose turn it is talks, the table turns to them.
  const stateOf = (w: OfficeWho): { st: PoseState; yaw?: number; typing?: boolean } => {
    const it = scene!.who[w];
    if (it.place === "console") return { st: "console", typing: scene!.ci === "run" };
    if (atTable(w)) {
      const speaker = scene!.chair;
      if (speaker === w) return { st: "talk" };
      if (!speaker || !atTable(speaker)) return { st: "listen" };
      const me = tableSeat(w), them = tableSeat(speaker), mine = people.get(w)!.rig.g.rotation.y;
      const toward = Math.atan2(me.x - them.x, me.z - them.z);
      return { st: "listen", yaw: Math.max(-0.9, Math.min(0.9, wrap(toward - mine))) };
    }
    if (it.doing === "work") return { st: TYPES.has(w) ? "type" : "mouse" };
    if (it.doing === "wait") return { st: "read" };
    return { st: "stretch" };
  };

  let frames = 0;
  const frame = (t: number) => {
    outside(t);
    room.tick(t);
    if (scene) for (const w of OFFICE_WHO) {
      const { rig, k } = people.get(w)!;
      if (!rig.g.visible) continue;
      const { st, ...opts } = stateOf(w);
      rig.apply(pose(st, t, k, opts));
    }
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
    show(next) {
      scene = next;
      place();
      room.show(next);
      liveMat.color.set(next.live ? 0x5fe08a : 0x3a3d46);
      liveMat.emissive.set(next.live ? 0x5fe08a : 0x000000);
      liveMat.emissiveIntensity = next.live ? (dark ? 1.4 : 2.2) : 0;
      renderer.shadowMap.needsUpdate = true;
      frame(now());
    },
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
