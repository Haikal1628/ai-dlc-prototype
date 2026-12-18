import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { CONSOLE, DESKS, DOOR, GLASS, RACK, ROOM, TABLE, deskSeat, tableSeat } from "../office-layout";
import { OFFICE_WHO, type OfficeScene, type OfficeWho } from "../office-model";

/**
 * The 3D office's scene (PRD §12.12, the approved v2 mockup `.superpowers/scratch/review/kantor-3d-v2/office3d.js`): the
 * only file that imports three.js (architecture.test.ts LAZY_LIBS), reached only through import() from OfficeView. It
 * draws what `show(scene)` says and nothing of its own (§12.12.8). The room's materials are the mockup's flat colours;
 * the roles' colours are the app's --role-* tokens, read from the page, so a role looks the same in 2D and 3D.
 */
export interface Office { show(scene: OfficeScene): void; dispose(): void }

type Agent = keyof typeof DESKS;
const HW = ROOM.w / 2, HD = ROOM.d / 2, WALL_H = 4.4, WALL_T = 0.3;
/** The mockup's room palette (office3d.js `P`), light and dark. */
const ROOM_COLOURS = {
  light: { bg: 0x6a6d76, wall: 0xeee6da, floor: 0xd9a46a, floor2: 0xcf9a60, slab: 0x9a6a44, desk: 0xf4efe8, metal: 0x4a4d57, frame: 0x3a3c44, window: 0xffdca8, person: 0x7a7f8c, skin: 0xe9b48f, lit: 0xffb040, glass: 0xcfe3f2 },
  dark: { bg: 0x15161b, wall: 0xb9b2a6, floor: 0x9a7148, floor2: 0x8f6943, slab: 0x5a3e28, desk: 0xd8d3cc, metal: 0x3a3d46, frame: 0x2a2c34, window: 0x2c3d7a, person: 0x6a6f7c, skin: 0xc99a7a, lit: 0xffb040, glass: 0x5a6a7a },
} as const;
const LAMP = { off: 0x3a3d46, run: 0xffb040, pass: 0x5fe08a, fail: 0xff5a4a } as const;
const ROLE_TOKEN: Record<OfficeWho, string | null> = {
  owner: null, approver: null, ba: "--role-ba", planner: "--role-sa", architect: "--role-arch", designer: "--role-ux",
  testauto: "--role-ta", builder: "--role-se", security: "--role-sec", qa: "--role-qa",
};

export function createOffice(host: HTMLElement, o: { dark: boolean }): Office {
  const P = o.dark ? ROOM_COLOURS.dark : ROOM_COLOURS.light;
  const css = getComputedStyle(document.documentElement);
  const roleColour = (w: OfficeWho) => { const k = ROLE_TOKEN[w]; const v = k ? css.getPropertyValue(k).trim() : ""; return v ? new THREE.Color(v) : new THREE.Color(P.person); };

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = o.dark ? 0.9 : 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.style.display = "block";
  host.appendChild(renderer.domElement);

  const s = new THREE.Scene();
  s.background = new THREE.Color(P.bg);
  const pmrem = new THREE.PMREMGenerator(renderer);
  s.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  s.environmentIntensity = o.dark ? 0.15 : 0.35;
  // The mockup's top view, slightly tilted (§12.12.7 "Pandangan atas").
  const cam = new THREE.PerspectiveCamera(15.5, 36 / 21.5, 1, 200);
  cam.position.set(30, 22, 34);
  cam.lookAt(0.3, 0.9, 0.2);

  const sun = new THREE.DirectionalLight(0xffffff, o.dark ? 0.6 : 1.6);
  sun.position.set(8, 14, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10 });
  s.add(sun, new THREE.HemisphereLight(0xffffff, 0x8a7a6a, o.dark ? 0.35 : 0.9));

  const M = (c: number | THREE.Color, x: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, metalness: 0, ...x });
  const E = (c: number, i = 2) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: i });
  const rb = (w: number, h: number, d: number, r = 0.05) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
  const put = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const group = (x = 0, z = 0, ry = 0, parent: THREE.Object3D = s) => { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; parent.add(g); return g; };

  // Floor, slab and the two cut-away walls: the back one with its window band, the left one with the door (§12.12.2).
  put(s, rb(ROOM.w, 0.5, ROOM.d, 0.08), M(P.slab), 0, -0.3, 0);
  for (let i = 0; i < 20; i++) { const w = ROOM.w / 20; put(s, rb(w - 0.03, 0.08, ROOM.d - 0.1, 0.02), M(i % 2 ? P.floor : P.floor2, { roughness: 0.6 }), -HW + w / 2 + i * w, -0.02, 0); }
  const wall = M(P.wall, { roughness: 0.95 }), zb = -HD - WALL_T / 2, xl = -HW - WALL_T / 2, win = [-1.0, 7.4] as const;
  put(s, rb(win[0] + HW + WALL_T, WALL_H, WALL_T, 0.03), wall, (-HW - WALL_T + win[0]) / 2, WALL_H / 2 - 0.05, zb);
  put(s, rb(HW - win[1], WALL_H, WALL_T, 0.03), wall, (win[1] + HW) / 2, WALL_H / 2 - 0.05, zb);
  put(s, rb(win[1] - win[0], 1.4, WALL_T, 0.03), wall, (win[0] + win[1]) / 2, 0.65, zb);
  put(s, rb(win[1] - win[0], WALL_H - 3.6, WALL_T, 0.03), wall, (win[0] + win[1]) / 2, 3.6 + (WALL_H - 3.6) / 2 - 0.05, zb);
  put(s, new THREE.PlaneGeometry(win[1] - win[0], 2.3), E(P.window, o.dark ? 0.9 : 1.1), (win[0] + win[1]) / 2, 2.5, zb - 0.05);
  const DH = 2.45;
  put(s, rb(WALL_T, WALL_H, DOOR.z0 + HD, 0.04), wall, xl, WALL_H / 2 - 0.05, (-HD + DOOR.z0) / 2);
  put(s, rb(WALL_T, WALL_H, HD - DOOR.z1, 0.04), wall, xl, WALL_H / 2 - 0.05, (DOOR.z1 + HD) / 2);
  put(s, rb(WALL_T, WALL_H - DH, DOOR.z1 - DOOR.z0, 0.02), wall, xl, DH + (WALL_H - DH) / 2 - 0.05, (DOOR.z0 + DOOR.z1) / 2);

  // Desks: a top, legs, a divider in the role's colour and a monitor (§12.12.2 "warna aksen peran di sekat meja").
  for (const k of Object.keys(DESKS) as Agent[]) {
    const d = DESKS[k], g = group(d.x, d.z, d.ry);
    put(g, rb(1.5, 0.05, 0.76, 0.02), M(P.desk, { roughness: 0.5 }), 0, 0.74, 0);
    for (const [lx, lz] of [[-0.68, -0.32], [0.68, -0.32], [-0.68, 0.32], [0.68, 0.32]] as const) put(g, new THREE.CylinderGeometry(0.025, 0.025, 0.72, 8), M(P.metal), lx, 0.36, lz);
    put(g, rb(1.5, 0.42, 0.04, 0.02), M(roleColour(k), { roughness: 0.6 }), 0, 0.98, -0.36);
    put(g, rb(0.62, 0.38, 0.03, 0.02), M(0x16171c, { roughness: 0.35 }), 0, 1.1, -0.18);
    put(g, rb(0.66, 0.05, 0.42, 0.04), M(P.metal), 0, 0.45, 0.68);
  }

  // The round table and its chairs; a lit chair glows for the person whose turn it is (§12.12.3).
  const tableTop = put(s, new THREE.CylinderGeometry(TABLE.r, TABLE.r, 0.06, 48), M(P.desk, { roughness: 0.4 }), TABLE.x, 0.74, TABLE.z);
  put(s, new THREE.CylinderGeometry(0.12, 0.3, 0.72, 16), M(P.metal), TABLE.x, 0.36, TABLE.z);
  const chairs = new Map<OfficeWho, THREE.Mesh>();
  for (const w of OFFICE_WHO) { const p = tableSeat(w); chairs.set(w, put(s, rb(0.5, 0.08, 0.5, 0.04), M(P.metal), p.x, 0.46, p.z)); }

  // The QA glass room and the rack of the automatic checks with its lamp.
  const glass = new THREE.MeshPhysicalMaterial({ color: P.glass, transparent: true, opacity: 0.18, roughness: 0.05 });
  put(s, new THREE.BoxGeometry(GLASS.x1 - GLASS.x0, 2.6, 0.03), glass, (GLASS.x0 + GLASS.x1) / 2, 1.3, GLASS.z1);
  put(s, new THREE.BoxGeometry(0.03, 2.6, GLASS.z1 - GLASS.z0), glass, GLASS.x0, 1.3, (GLASS.z0 + GLASS.z1) / 2);
  put(s, rb(0.8, 2.0, 0.6, 0.04), M(0x1c1e24, { roughness: 0.5 }), RACK.x, 1.0, RACK.z);
  const lampMat = E(LAMP.off, 3);
  put(s, new THREE.SphereGeometry(0.09, 16, 12), lampMat, RACK.x, 2.16, RACK.z + 0.32);
  const liveMat = E(LAMP.off, 2);
  put(s, new THREE.SphereGeometry(0.1, 16, 12), liveMat, -2.45, 3.3, -HD + 0.12);

  // Everyone: a rounded body in the role's colour (a person's neutral) and a head. Slice 2 brings the mockup's rigs.
  const people = new Map<OfficeWho, THREE.Group>();
  for (const w of OFFICE_WHO) {
    const g = group();
    put(g, new THREE.CapsuleGeometry(0.2, 0.55, 6, 16), M(roleColour(w), { roughness: 0.7 }), 0, 0.68, 0);
    put(g, new THREE.SphereGeometry(0.15, 16, 12), M(P.skin, { roughness: 0.7 }), 0, 1.25, 0);
    people.set(w, g);
  }

  const render = () => renderer.render(s, cam);
  const size = () => {
    const w = host.clientWidth, h = host.clientHeight || w * 21.5 / 36;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    cam.aspect = w / h; cam.updateProjectionMatrix();
    render();
  };
  const ro = new ResizeObserver(size);
  ro.observe(host);
  size();

  return {
    show(scene) {
      for (const w of OFFICE_WHO) {
        const g = people.get(w)!, it = scene.who[w];
        g.visible = it.place !== "out";
        if (!g.visible) continue;
        const at = it.place === "table" ? tableSeat(w) : it.place === "console" ? CONSOLE : w === "owner" || w === "approver" ? tableSeat(w) : deskSeat(w as Agent);
        const face = it.place === "table" ? Math.atan2(TABLE.x - at.x, TABLE.z - at.z) : it.place === "console" ? Math.PI : w === "owner" || w === "approver" ? 0 : DESKS[w as Agent].ry + Math.PI;
        g.position.set(at.x, 0, at.z);
        g.rotation.y = face;
      }
      for (const [w, c] of chairs) (c.material as THREE.MeshStandardMaterial).emissive.set(scene.chair === w ? P.lit : 0x000000);
      (tableTop.material as THREE.MeshStandardMaterial).emissive.set(scene.table === "turn" ? 0x8a6a10 : scene.table === "lit" ? 0x203050 : 0x000000);
      lampMat.color.set(LAMP[scene.ci]); lampMat.emissive.set(LAMP[scene.ci]);
      liveMat.color.set(scene.live ? LAMP.pass : LAMP.off); liveMat.emissive.set(scene.live ? LAMP.pass : LAMP.off);
      render();
    },
    dispose() {
      ro.disconnect();
      s.traverse((x) => {
        if (!(x instanceof THREE.Mesh)) return;
        x.geometry.dispose();
        for (const m of Array.isArray(x.material) ? x.material : [x.material]) m.dispose();
      });
      s.environment?.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
