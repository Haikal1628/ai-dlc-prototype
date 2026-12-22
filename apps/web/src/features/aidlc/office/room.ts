import * as THREE from "three";
import { DESKS, DOOR, GLASS, RACK, ROOM, TABLE, TABLE_ANGLE } from "../office-layout";
import { OFFICE_WHO, type OfficeScene, type OfficeWho } from "../office-model";
import type { Kit } from "./outside";

/**
 * The room and its furniture (the approved v2 mockup, office3d.js): floor, the two cut-away walls with the window band and
 * the door, the logo, whiteboard and clock, the round table on its carpet under a pendant, the workstations with their
 * role-coloured dividers, the rack of the automatic checks with its console, the QA glass room, the pantry corner, plants
 * and the water cooler. Screens show the kind of work a desk does as plain shapes, never invented words (§12.12.8).
 */
type Agent = keyof typeof DESKS;
export type ScreenKind = "code" | "term" | "doc" | "check" | "sec" | "sketch";
/** What each desk's screens show while its agent works (§12.12.2); the QA and Security desks have one screen. */
export const DESK_SCREENS: Record<Agent, readonly ScreenKind[]> = {
  ba: ["doc", "doc"], planner: ["doc", "check"], architect: ["doc", "sketch"], designer: ["sketch", "doc"],
  testauto: ["code", "term"], builder: ["code", "term"], qa: ["check"], security: ["sec"],
};
/** The mockup's divider colours, one per role (the 2D --role-* tokens are the same hues). */
const DIVIDER: Record<Agent, number> = {
  ba: 0xf2b53c, planner: 0x8a7cf2, architect: 0x2fa3a3, designer: 0xe86fa8, testauto: 0xef8a3c, builder: 0x3fae74, qa: 0x4a86e0, security: 0xd2483a,
};
export const TOP = 0.955;

export interface Room {
  /** Per frame: scrolling screens, the clock, the rack console while the checks run. */
  tick(t: number): void;
  show(scene: OfficeScene): void;
  /** The round table's chairs, by whose they are. */
  tableChair: Map<OfficeWho, THREE.Group>;
  /** The door's leaf, hinged at its back edge: rotation.y opens it into the room (the scene opens it for a walker). */
  door: THREE.Group;
  /** Each agent's workstation (desk, screens, chair), for pointing at a desk to inspect it. */
  deskGroup: Map<Agent, THREE.Group>;
  /** An idle agent watching a film (PRD §12.12.7): their monitors show a moving picture instead of the wallpaper. */
  film(who: Agent, on: boolean): void;
  /** Screen materials not on a mesh at the moment (work or wallpaper), for dispose. */
  materials: THREE.Material[];
}

export function buildRoom(k: Kit): Room {
  const { s, M, E, rb, put, G, dark } = k;
  const P = { wall: 0xeee6da, floor: 0xd9a46a, floor2: 0xcf9a60, slab: 0x9a6a44, desk: 0xf4efe8, metal: 0x4a4d57, wood: 0xc8763a, leaf: 0x6fbf4a, leaf2: 0x4e9a36, acc: 0x7b6cf6, carpet: dark ? 0x4a3d6e : 0xa79ad8, frame: 0x3a3c44 };
  const RW = ROOM.w, RD = ROOM.d, WH = 4.4, T2 = 0.3;
  const wm = M(P.wall, { roughness: 0.95 }), zb = -RD / 2 - T2 / 2, xl = -RW / 2 - T2 / 2;
  const lamp = (x: number, y: number, z: number, c: number, i: number, d: number) => { const l = new THREE.PointLight(c, dark ? i * 2.2 : i, d, 1.6); l.position.set(x, y, z); s.add(l); return l; };

  // Floor and slab.
  put(s, rb(RW, 0.5, RD, 0.08), M(P.slab), 0, -0.3, 0);
  for (let i = 0; i < 20; i++) { const w = RW / 20; put(s, rb(w - 0.03, 0.08, RD - 0.1, 0.02), M(i % 2 ? P.floor : P.floor2, { roughness: 0.6 }), -RW / 2 + w / 2 + i * w, -0.02, 0); }

  // The back wall with its long window band and the skyline behind it.
  const win = [-1.0, 7.4] as const;
  put(s, rb(win[0] + RW / 2 + T2, WH, T2, 0.03), wm, (-RW / 2 - T2 + win[0]) / 2, WH / 2 - 0.05, zb);
  put(s, rb(RW / 2 - win[1], WH, T2, 0.03), wm, (win[1] + RW / 2) / 2, WH / 2 - 0.05, zb);
  put(s, rb(win[1] - win[0], 1.4, T2, 0.03), wm, (win[0] + win[1]) / 2, 0.65, zb);
  put(s, rb(win[1] - win[0], WH - 3.6, T2, 0.03), wm, (win[0] + win[1]) / 2, 3.6 + (WH - 3.6) / 2 - 0.05, zb);
  put(s, new THREE.PlaneGeometry(win[1] - win[0], 2.3), E(dark ? 0x2c3d7a : 0xffdca8, dark ? 0.9 : 1.1), (win[0] + win[1]) / 2, 2.5, zb - 0.05);
  for (let x = win[0]; x <= win[1] + 0.01; x += (win[1] - win[0]) / 5) put(s, rb(0.1, 2.3, 0.12, 0.02), M(P.frame), x, 2.5, zb + 0.08);
  for (const y of [1.35, 3.6]) put(s, rb(win[1] - win[0], 0.1, 0.14, 0.02), M(P.frame), (win[0] + win[1]) / 2, y, zb + 0.08);
  for (let i = 0; i < 9; i++) { const h = 0.6 + ((i * 37) % 5) * 0.25; put(s, new THREE.PlaneGeometry(0.5, h), M(dark ? 0x1a2350 : 0xf0b98a, { roughness: 1 }), win[0] + 0.5 + i * 0.85, 1.6 + h / 2, zb - 0.1); }

  // The left wall with the door near the front corner (§12.12.4: the Owner and the Approver come in here).
  const D0 = DOOR.z0, D1 = DOOR.z1, DH = 2.45;
  const door = G(xl + 0.02, 0, D0 + 0.04);
  put(s, rb(T2, WH, D0 + RD / 2, 0.04), wm, xl, WH / 2 - 0.05, (-RD / 2 + D0) / 2);
  put(s, rb(T2, WH, RD / 2 - D1, 0.04), wm, xl, WH / 2 - 0.05, (D1 + RD / 2) / 2);
  put(s, rb(T2, WH - DH, D1 - D0, 0.02), wm, xl, DH + (WH - DH) / 2 - 0.05, (D0 + D1) / 2);
  {
    const fr = M(P.frame, { roughness: 0.5 });
    for (const z of [D0, D1]) put(s, rb(T2 + 0.08, DH, 0.08, 0.02), fr, xl, DH / 2, z);
    put(s, rb(T2 + 0.08, 0.08, D1 - D0 + 0.08, 0.02), fr, xl, DH, (D0 + D1) / 2);
    put(s, new THREE.PlaneGeometry(D1 - D0, DH), M(dark ? 0x232634 : 0xdfe6ee, { roughness: 1 }), xl - 0.12, DH / 2, (D0 + D1) / 2, 0, Math.PI / 2);
    put(door, rb(0.06, DH - 0.06, D1 - D0 - 0.08, 0.02), M(P.wood, { roughness: 0.55 }), 0, DH / 2, (D1 - D0 - 0.08) / 2);
    put(door, rb(0.05, 1.3, 0.34, 0.02), M(0xcfe3f2, { roughness: 0.1, transparent: true, opacity: 0.6 }), 0.03, 1.55, (D1 - D0) / 2);
    put(door, new THREE.CylinderGeometry(0.025, 0.025, 0.28, 12), M(0x2a2c34, { metalness: 0.6, roughness: 0.3 }), 0.08, 1.05, D1 - D0 - 0.2);
    put(s, rb(1.0, 0.02, 1.0, 0.01), M(dark ? 0x3a3446 : 0x6c6570, { roughness: 1 }), xl + 0.7, 0.03, (D0 + D1) / 2);
    put(s, new THREE.SphereGeometry(0.06, 12, 8), E(0x5fe08a, 3), xl + 0.18, DH + 0.2, (D0 + D1) / 2);
  }

  // The product's mark on the left wall: a rounded tile with the N and the decision dot cut out, one colour.
  {
    const g = G(xl + 0.17, 2.9, -1.6, Math.PI / 2), U = 1.1 / 42, X = (v: number) => (v - 24) * U, Y = (v: number) => -(v - 24) * U;
    const sh = new THREE.Shape(), h = 0.55, r = 13 * U;
    sh.moveTo(-h + r, -h); sh.lineTo(h - r, -h); sh.quadraticCurveTo(h, -h, h, -h + r); sh.lineTo(h, h - r); sh.quadraticCurveTo(h, h, h - r, h);
    sh.lineTo(-h + r, h); sh.quadraticCurveTo(-h, h, -h, h - r); sh.lineTo(-h, -h + r); sh.quadraticCurveTo(-h, -h, -h + r, -h);
    put(g, new THREE.ExtrudeGeometry(sh, { depth: 0.06, bevelEnabled: false }), E(dark ? 0xf4f5f7 : 0x16181d, dark ? 0.35 : 0.05), 0, 0, 0);
    const cut = E(dark ? 0x16181d : 0xf4f5f7, dark ? 0.05 : 0.3), w = 6 * U;
    const disc = (rr: number) => { const c = new THREE.CylinderGeometry(rr, rr, 0.012, 32); c.rotateX(Math.PI / 2); return c; };
    const pts: [number, number][] = [[15, 34], [15, 14], [31, 32]];
    for (let i = 0; i < 2; i++) {
      const [x1, y1] = pts[i]!, [x2, y2] = pts[i + 1]!, dx = X(x2) - X(x1), dy = Y(y2) - Y(y1);
      put(g, new THREE.BoxGeometry(Math.hypot(dx, dy), w, 0.012), cut, (X(x1) + X(x2)) / 2, (Y(y1) + Y(y2)) / 2, 0.066, 0, 0, Math.atan2(dy, dx));
    }
    for (const [px, py] of pts) put(g, disc(w / 2), cut, X(px), Y(py), 0.066);
    put(g, disc(4.6 * U), cut, X(33), Y(15.5), 0.066);
  }
  // The whiteboard with sticky notes.
  put(s, rb(0.06, 1.3, 2.4, 0.02), M(0xfafafa, { roughness: 0.3 }), xl + 0.18, 2.6, 1.0);
  for (let i = 0; i < 8; i++) put(s, new THREE.PlaneGeometry(0.26, 0.22), M([0xffd36b, 0xff9f80, 0xa3d977, 0xa9c4ff][i % 4]!), xl + 0.22, 2.9 - Math.floor(i / 4) * 0.4, 0.1 + (i % 4) * 0.55, 0, Math.PI / 2);

  // The wall clock shows the viewer's own time.
  const clock = G(5.5, 3.9, zb + 0.16);
  const hands = (() => {
    const ink = M(0x24262e, { roughness: 0.5 });
    const cyl = (r0: number, d: number) => { const g = new THREE.CylinderGeometry(r0, r0, d, 48); g.rotateX(Math.PI / 2); return g; };
    put(clock, cyl(0.37, 0.06), M(0x2a2c34, { roughness: 0.35, metalness: 0.4 }), 0, 0, 0);
    put(clock, cyl(0.335, 0.02), M(0xfbfaf7, { roughness: 0.7 }), 0, 0, 0.025);
    for (let i = 0; i < 60; i++) {
      const a = i / 60 * Math.PI * 2, big = i % 5 === 0, q = i % 15 === 0, L = q ? 0.07 : big ? 0.05 : 0.018, w = q ? 0.02 : big ? 0.012 : 0.005;
      put(clock, new THREE.BoxGeometry(w, L, 0.004), ink, Math.sin(a) * (0.3 - L / 2), Math.cos(a) * (0.3 - L / 2), 0.037, 0, 0, -a);
    }
    const hand = (len: number, w: number, back: number, mat: THREE.Material, z: number) => {
      const g = new THREE.Group();
      g.position.z = z; clock.add(g);
      put(g, new THREE.BoxGeometry(w, len + back, 0.006), mat, 0, (len - back) / 2, 0);
      return g;
    };
    const red = M(0xe0503a, { roughness: 0.5 });
    const h = { h: hand(0.16, 0.024, 0.03, ink, 0.042), m: hand(0.24, 0.016, 0.035, ink, 0.049), s: hand(0.26, 0.006, 0.06, red, 0.056) };
    put(clock, cyl(0.018, 0.02), red, 0, 0, 0.062);
    return h;
  })();
  let clockAt = -1;
  const tickClock = () => {
    const d = new Date(), sec = d.getSeconds();
    if (sec === clockAt) return;
    clockAt = sec;
    const min = d.getMinutes() + sec / 60, hr = (d.getHours() % 12) + min / 60;
    hands.h.rotation.z = -hr / 12 * Math.PI * 2; hands.m.rotation.z = -min / 60 * Math.PI * 2; hands.s.rotation.z = -sec / 60 * Math.PI * 2;
  };

  // Small things on desks and shelves.
  const plant = (p: THREE.Object3D, x: number, y: number, z: number, kk = 1) => {
    const g = G(x, y, z, 0, p);
    put(g, rb(0.42 * kk, 0.5 * kk, 0.42 * kk, 0.05), M(0xf2ede6), 0, 0.25 * kk, 0);
    for (let i = 0; i < 8; i++) put(g, new THREE.IcosahedronGeometry(0.2 * kk, 0), M(i % 2 ? P.leaf : P.leaf2, { flatShading: true }), Math.sin(i * 1.7) * 0.17 * kk, (0.65 + (i % 3) * 0.17) * kk, Math.cos(i * 1.7) * 0.17 * kk);
  };
  const stack = (p: THREE.Object3D, x: number, y: number, z: number, n: number) => { const cs = [0xe8573f, 0x4a7fd4, 0xf2c14e, 0x5fae5a]; for (let i = 0; i < n; i++) put(p, rb(0.42, 0.06, 0.3, 0.01), M(cs[i % 4]!), x, y + 0.03 + i * 0.065, z, 0, (i % 3) * 0.15); };
  const mug = (p: THREE.Object3D, x: number, y: number, z: number, c = 0xfff1d8) => put(p, new THREE.CylinderGeometry(0.06, 0.055, 0.12, 16), M(c), x, y + 0.06, z);
  // An office chair on casters; its seat and back share one material, so the lit one can glow.
  const chair = (p: THREE.Object3D, x: number, z: number, ry: number) => {
    const g = G(x, 0, z, ry, p), m = M(0x3a3d48, { roughness: 0.7 });
    put(g, rb(0.56, 0.1, 0.54, 0.05), m, 0, 0.52, 0);
    put(g, rb(0.54, 0.66, 0.09, 0.05), m, 0, 0.92, 0.25, -0.12);
    const metal = M(P.metal, { metalness: 0.6, roughness: 0.35 });
    put(g, new THREE.CylinderGeometry(0.035, 0.035, 0.36, 10), metal, 0, 0.3, 0);
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 2 / 5;
      put(g, rb(0.34, 0.04, 0.06, 0.02), metal, Math.cos(a) * 0.17, 0.08, Math.sin(a) * 0.17, 0, -a);
      put(g, new THREE.SphereGeometry(0.04, 8, 6), M(0x222222), Math.cos(a) * 0.33, 0.04, Math.sin(a) * 0.33);
    }
    g.userData.seat = m;
    return g;
  };

  // Screens: plain shapes for each kind of work, scrolled while the agent works; a role-coloured wallpaper otherwise.
  const scroll: { t: THREE.CanvasTexture; speed: number; on: boolean }[] = [];
  const screenTex = (kind: ScreenKind | { wall: number }) => {
    const c = document.createElement("canvas"), tall = kind === "code" || kind === "term";
    c.width = 512; c.height = tall ? 900 : 300;
    const x = c.getContext("2d")!;
    const darkScreen = kind === "code" || kind === "term" || kind === "sec";
    const bar = (col: string, x0: number, y: number, w: number, h = 9) => { x.fillStyle = col; x.fillRect(x0, y, w, h); };
    if (typeof kind === "object") {
      const hex = "#" + kind.wall.toString(16).padStart(6, "0");
      x.fillStyle = hex; x.fillRect(0, 0, 512, 300);
      const kk = 2.3, ox = 256 - 24 * kk, oy = 150 - 24 * kk;
      x.fillStyle = "rgba(255,255,255,0.9)"; x.beginPath(); x.roundRect(ox + 3 * kk, oy + 3 * kk, 42 * kk, 42 * kk, 13 * kk); x.fill();
      x.strokeStyle = hex; x.fillStyle = hex; x.lineWidth = 6 * kk; x.lineCap = "round"; x.lineJoin = "round";
      x.beginPath(); x.moveTo(ox + 15 * kk, oy + 34 * kk); x.lineTo(ox + 15 * kk, oy + 14 * kk); x.lineTo(ox + 31 * kk, oy + 32 * kk); x.stroke();
      x.beginPath(); x.arc(ox + 33 * kk, oy + 15.5 * kk, 4.6 * kk, 0, Math.PI * 2); x.fill();
    } else {
      x.fillStyle = darkScreen ? "#1b1d24" : "#fbfaf7"; x.fillRect(0, 0, c.width, c.height);
      const ink = darkScreen ? ["#c792ea", "#82aaff", "#d6dae3", "#c3e88d", "#676e95"] : ["#4a5263", "#7a8193"];
      if (kind === "code") {
        bar("#23262f", 0, 0, 512, 22); bar("#9aa3b5", 12, 7, 120);
        for (let i = 0; i < 40; i++) { const y = 34 + i * 21, ind = [0, 1, 1, 2, 2, 1, 0][i % 7]! * 22; bar("#4b5263", 8, y, 16); if (i % 6 !== 5) { bar(ink[i % 2]!, 40 + ind, y, 50 + ((i * 29) % 40)); bar(ink[2 + (i % 3)]!, 100 + ind + ((i * 29) % 40), y, 80 + ((i * 53) % 200)); } }
      } else if (kind === "term") {
        for (let i = 0; i < 40; i++) { const y = 12 + i * 21, cmd = i % 6 === 0; bar(cmd ? "#8b93a6" : "#4cc995", 10, y, cmd ? 18 : 12); bar(cmd ? "#8b93a6" : "#d6dae3", 34, y, 90 + ((i * 47) % 260)); }
      } else if (kind === "doc") {
        bar("#eef0f5", 0, 0, 512, 26); bar("#4a5263", 14, 9, 160);
        bar("#1b2030", 22, 44, 200, 13);
        for (let i = 0; i < 7; i++) bar(i === 4 ? "#1b2030" : ink[i % 2]!, 22, 76 + i * 30, i === 4 ? 230 : 220 + ((i * 61) % 200), i === 4 ? 12 : 9);
      } else if (kind === "check") {
        bar("#eef0f5", 0, 0, 512, 26); bar("#4a5263", 14, 9, 130);
        for (let i = 0; i < 7; i++) { const y = 46 + i * 34, ok = i < 5; x.fillStyle = ok ? "#16a36a" : "#c9ced8"; x.beginPath(); x.arc(30, y + 5, 8, 0, 7); x.fill(); bar(ok ? "#1b2030" : "#7a8193", 46, y, 180 + ((i * 53) % 160)); }
      } else if (kind === "sec") {
        const col = ["#8b93a6", "#d6dae3", "#4cc995", "#4cc995", "#e7aa4a", "#e7aa4a", "#d6dae3"];
        col.forEach((cc, i) => bar(cc, 12, 18 + i * 34, 200 + ((i * 71) % 220)));
      } else {
        x.strokeStyle = "#8a8f9b"; x.lineWidth = 2;
        bar("#e2e3e0", 20, 20, 472, 30); x.strokeRect(20, 20, 472, 30); bar("#e86fa8", 380, 27, 100, 16);
        for (let i = 0; i < 6; i++) { x.strokeRect(20, 64 + i * 34, 472, 26); bar("#d4d6d1", 30, 72 + i * 34, 120 + ((i * 37) % 90), 10); bar("#d4d6d1", 400, 72 + i * 34, 70, 10); }
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    if (tall) { t.repeat.set(1, 300 / 900); t.offset.y = 1 - 300 / 900; scroll.push({ t, speed: kind === "code" ? 0.018 : 0.03, on: false }); }
    return t;
  };
  const screenMat = (map: THREE.Texture) => new THREE.MeshBasicMaterial({ map, toneMapped: false });

  // Workstations: a white desk on metal legs, one or two monitors, the role's divider, a keyboard, a mug and a chair.
  interface Desk { work: THREE.MeshBasicMaterial[]; idle: THREE.MeshBasicMaterial[]; screens: THREE.Mesh[]; glow: THREE.PointLight; tall: typeof scroll }
  const desks = new Map<Agent, Desk>();
  // A film on an idle agent's monitors: one flat picture whose colour changes scene by scene (the v2 mockup's FILM).
  const FILM = [0x2c3e6b, 0x6b3c2c, 0x2c6b4a, 0x5a2c6b, 0x8a6a2c];
  const filmMat = new THREE.MeshBasicMaterial({ color: FILM[0], toneMapped: false });
  const filming = new Set<Agent>(), working = new Set<Agent>();
  const deskGroup = new Map<Agent, THREE.Group>();
  for (const who of Object.keys(DESKS) as Agent[]) {
    const d = DESKS[who], g = G(d.x, 0, d.z, d.ry), kinds = DESK_SCREENS[who], single = kinds.length === 1;
    put(g, rb(1.9, 0.07, 0.85, 0.02), M(P.desk, { roughness: 0.4 }), 0, 0.92, 0);
    for (const a of [-0.88, 0.88]) {
      put(g, rb(0.06, 0.88, 0.06, 0.02), M(P.metal, { metalness: 0.6, roughness: 0.4 }), a, 0.46, 0);
      put(g, rb(0.06, 0.04, 0.75, 0.02), M(P.metal, { metalness: 0.6 }), a, 0.02, 0);
    }
    put(g, rb(1.9, 0.5, 0.05, 0.02), M(DIVIDER[who], { roughness: 1 }), 0, 1.2, -0.45);
    const before = scroll.length;
    const work = kinds.map((kd) => screenMat(screenTex(kd))), tall = scroll.slice(before);
    const idleTex = screenTex({ wall: new THREE.Color(DIVIDER[who]).multiplyScalar(0.72).getHex() }), idle = kinds.map(() => screenMat(idleTex));
    const screens: THREE.Mesh[] = [];
    (single ? [0] : [-0.42, 0.42]).forEach((dx, i) => {
      put(g, rb(0.78, 0.48, 0.04, 0.02), M(0x22232a, { roughness: 0.35 }), dx, 1.35, -0.22, 0, dx ? -dx * 0.35 : 0);
      screens.push(put(g, new THREE.PlaneGeometry(0.72, 0.42), idle[i]!, dx, 1.35, -0.195, 0, dx ? -dx * 0.35 : 0));
    });
    put(g, rb(0.08, 0.3, 0.08, 0.02), M(0x22232a), 0, 1.07, -0.24);
    put(g, rb(0.56, 0.02, 0.18, 0.01), M(0x2a2b30), 0, 0.97, 0.12);
    put(g, rb(0.08, 0.02, 0.12, 0.02), M(0x2a2b30), 0.42, 0.97, 0.14);
    mug(g, 0.75, TOP, 0.2, 0xe8573f);
    if (who === "ba" || who === "designer") plant(g, -0.75, TOP, -0.1, 0.45); else stack(g, -0.7, TOP, 0.15, 2);
    const glow = new THREE.PointLight(DIVIDER[who], 0, 2.2, 2);
    glow.position.set(0, 1.4, 0.3); g.add(glow);
    chair(g, 0, 0.7, 0);
    desks.set(who, { work, idle, screens, glow, tall });
    deskGroup.set(who, g);
  }

  // The round table on its carpet, under a pendant; its rim lights for a meeting and warms when it is someone's turn.
  const C = [TABLE.x, TABLE.z] as const;
  put(s, rb(5.2, 0.03, 4.6, 0.02), M(P.carpet, { roughness: 1 }), C[0], 0.04, C[1]);
  put(s, new THREE.CylinderGeometry(TABLE.r, TABLE.r, 0.08, 48), M(P.desk, { roughness: 0.35 }), C[0], 0.92, C[1]);
  const rim = E(0x3a3d46, 0);
  put(s, new THREE.CylinderGeometry(TABLE.r + 0.02, TABLE.r + 0.02, 0.03, 48), rim, C[0], 0.87, C[1]);
  put(s, new THREE.CylinderGeometry(0.08, 0.08, 0.84, 12), M(P.metal, { metalness: 0.6 }), C[0], 0.44, C[1]);
  put(s, new THREE.CylinderGeometry(0.5, 0.5, 0.04, 24), M(P.metal, { metalness: 0.6 }), C[0], 0.02, C[1]);
  put(s, rb(0.4, 0.02, 0.3, 0.01), M(0xffffff), C[0] + 0.6, 0.97, C[1] + 0.35, 0, 0.4);
  mug(s, C[0] - 0.65, 0.96, C[1] + 0.25, 0x4a7fd4);
  put(s, rb(0.34, 0.02, 0.24, 0.01), M(0x2a2b30), C[0] + 0.1, 0.97, C[1] - 0.7, 0, -0.3);
  lamp(C[0], 2.4, C[1], 0xffd090, 3, 5);
  put(s, new THREE.CylinderGeometry(0.01, 0.01, 1.1, 6), M(0x222222), C[0], 3.9, C[1]);
  put(s, new THREE.ConeGeometry(0.45, 0.3, 32, 1, true), M(0x2a2a30, { side: THREE.DoubleSide }), C[0], 3.25, C[1]);
  put(s, new THREE.SphereGeometry(0.1, 12, 8), E(0xffe0a0, 3), C[0], 3.15, C[1]);
  const tableChair = new Map<OfficeWho, THREE.Group>();
  for (const w of OFFICE_WHO) {
    const a = TABLE_ANGLE[w], x = C[0] + Math.cos(a) * TABLE.seat, z = C[1] + Math.sin(a) * TABLE.seat;
    tableChair.set(w, chair(s, x, z, Math.atan2(x - C[0], z - C[1])));
  }
  const chairGlow = new THREE.PointLight(0xffa030, 0, 3.5, 1.4);
  s.add(chairGlow);

  // The rack of the automatic checks with its console: a pulled-out keyboard tray and a screen showing the checks.
  const rackCanvas = document.createElement("canvas");
  rackCanvas.width = 512; rackCanvas.height = 320;
  const rx = rackCanvas.getContext("2d")!, rackTex = new THREE.CanvasTexture(rackCanvas);
  rackTex.colorSpace = THREE.SRGBColorSpace;
  let rackKey = "";
  const drawRack = (ci: OfficeScene["ci"], n: number) => {
    const key = ci + n;
    if (key === rackKey) return;
    rackKey = key;
    rx.fillStyle = "#0f1116"; rx.fillRect(0, 0, 512, 320);
    // Three rows (lint, build, tests) as bars: done green, running amber, failed red, not reached grey.
    for (let i = 0; i < 3; i++) {
      const col = ci === "off" ? "#2a2e38" : ci === "pass" ? "#4cc995" : ci === "fail" ? (i < 2 ? "#4cc995" : "#ff5a4a") : i < n ? "#4cc995" : i === n ? "#ffd36b" : "#2a2e38";
      rx.fillStyle = col; rx.beginPath(); rx.arc(44, 78 + i * 70, 12, 0, 7); rx.fill();
      rx.fillRect(74, 70 + i * 70, 180 + i * 60, 16);
    }
    rackTex.needsUpdate = true;
  };
  {
    const g = G(RACK.x, 0, RACK.z);
    put(g, rb(0.8, 2.0, 0.8, 0.04), M(0x2a2c34, { roughness: 0.4, metalness: 0.3 }), 0, 1.0, 0);
    for (let i = 0; i < 6; i++) {
      put(g, rb(0.7, 0.22, 0.02, 0.01), M(0x3a3d48), 0, 0.35 + i * 0.28, 0.41);
      for (let j = 0; j < 3; j++) put(g, new THREE.SphereGeometry(0.025, 8, 6), E([0x5fe08a, 0x5fe08a, 0xffd36b][(i + j) % 3]!, 3), -0.25 + j * 0.06, 0.35 + i * 0.28, 0.43);
    }
    const mt = M(0x3a3d48, { roughness: 0.4, metalness: 0.4 });
    put(g, rb(0.66, 0.035, 0.36, 0.01), mt, 0, 1.05, 0.58);
    put(g, rb(0.5, 0.012, 0.15, 0.005), M(0x1d1f26), 0, 1.075, 0.66);
    for (const sd of [-1, 1]) put(g, rb(0.02, 0.03, 0.4, 0.005), mt, sd * 0.32, 1.04, 0.56);
    const lid = new THREE.Group();
    lid.position.set(0, 1.068, 0.5); lid.rotation.x = -0.12; g.add(lid);
    put(lid, rb(0.62, 0.4, 0.025, 0.012), M(0x22232a, { roughness: 0.35 }), 0, 0.2, 0);
    const sc = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.35), new THREE.MeshBasicMaterial({ map: rackTex, toneMapped: false }));
    sc.position.set(0, 0.2, 0.014); lid.add(sc);
  }
  const ciLamp = E(0x3a3d46, 4);
  put(s, new THREE.SphereGeometry(0.09, 16, 12), ciLamp, RACK.x, 2.16, RACK.z + 0.25);

  // The QA glass room, right back.
  {
    const gl = new THREE.MeshPhysicalMaterial({ color: 0xdff4ff, transmission: 0.8, roughness: 0.1, thickness: 0.05, transparent: true, opacity: 0.25 });
    const x0 = GLASS.x0, z0 = GLASS.z1, len = GLASS.x1 - GLASS.x0 - 0.9, dep = GLASS.z1 - GLASS.z0;
    put(s, rb(len, 2.6, 0.04, 0.01), gl, x0 + 0.9 + len / 2, 1.3, z0);
    put(s, rb(0.04, 2.6, dep, 0.01), gl, x0, 1.3, z0 - dep / 2);
    const fr = M(0x2a2c34);
    put(s, rb(len + 0.9, 0.06, 0.07, 0.01), fr, x0 + (len + 0.9) / 2, 2.62, z0);
    put(s, rb(0.07, 2.6, 0.07, 0.01), fr, x0 + 0.9, 1.3, z0);
    put(s, rb(0.07, 0.06, dep, 0.01), fr, x0, 2.62, z0 - dep / 2);
    put(s, rb(0.07, 2.6, 0.07, 0.01), fr, x0, 1.3, z0);
    put(s, rb(0.04, 0.5, 1.6, 0.01), M(dark ? 0x5a8cff : 0x4a86e0, { roughness: 0.6 }), x0 + 0.03, 1.5, z0 - 2.5);
  }

  // The right front: a pantry counter with the coffee machine, archive cabinets and a low shelf; plants and the water cooler.
  {
    const g = G(7.3, 0, 2.6, -Math.PI / 2);
    put(g, rb(3.2, 0.95, 0.7, 0.03), M(0xf4efe8), 0, 0.47, 0);
    put(g, rb(3.25, 0.06, 0.75, 0.02), M(P.wood, { roughness: 0.5 }), 0, 0.97, 0);
    put(g, rb(0.4, 0.5, 0.35, 0.04), M(0x2a2b30), -1.0, 1.25, 0);
    put(g, new THREE.SphereGeometry(0.03, 8, 6), E(0xff6a3a, 3), -1.0, 1.4, 0.18);
    mug(g, -0.6, 1.0, 0.05); mug(g, -0.45, 1.0, 0.1, 0x4a7fd4);
    plant(g, 1.2, 1.0, 0, 0.6);
  }
  {
    const g = G(7.4, 0, 0.3, -Math.PI / 2);
    for (let kk = 0; kk < 2; kk++) {
      put(g, rb(0.6, 1.4, 0.6, 0.03), M(0xb9bec8, { metalness: 0.3, roughness: 0.5 }), -0.35 + kk * 0.65, 0.7, 0);
      for (let i = 0; i < 3; i++) put(g, rb(0.4, 0.03, 0.03, 0.01), M(0x555555), -0.35 + kk * 0.65, 0.35 + i * 0.42, 0.31);
    }
  }
  { const g = G(3.6, 0, 4.2, Math.PI); put(g, rb(1.6, 1.1, 0.45, 0.03), M(P.wood), 0, 0.55, 0); stack(g, -0.4, 1.12, 0, 2); }
  plant(s, -7.6, 0, -4.6, 1.1); plant(s, -7.5, 0, 2.75, 1.0); plant(s, 2.2, 0, 4.4, 1.0);
  {
    const g = G(-1.6, 0, 4.5), wh = M(0xf4f1ec, { roughness: 0.45 }), dk = M(0x2a2c34, { roughness: 0.5 });
    put(g, rb(0.44, 0.98, 0.42, 0.09), wh, 0, 0.49, 0);
    put(g, rb(0.36, 0.42, 0.02, 0.04), M(0xd9dbe0, { roughness: 0.5 }), 0, 0.42, -0.205);
    put(g, rb(0.34, 0.24, 0.06, 0.05), dk, 0, 0.8, -0.2);
    for (const [xx, col] of [[-0.075, 0x3d8de0], [0.075, 0xe0453a]] as const) put(g, rb(0.06, 0.05, 0.06, 0.02), M(col, { roughness: 0.35 }), xx, 0.88, -0.235);
    put(g, new THREE.CylinderGeometry(0.15, 0.16, 0.05, 32), wh, 0, 1.0, 0);
    const bottle = new THREE.LatheGeometry(([[0, 0], [0.04, 0], [0.045, 0.04], [0.07, 0.06], [0.16, 0.12], [0.175, 0.2], [0.172, 0.32], [0.176, 0.44], [0.17, 0.52], [0.12, 0.56], [0, 0.565]] as const).map(([a, b]) => new THREE.Vector2(a, b)), 40);
    put(g, bottle, new THREE.MeshPhysicalMaterial({ color: 0x9fd4ff, transmission: 0.75, roughness: 0.08, thickness: 0.1, transparent: true, opacity: 0.55 }), 0, 1.015, 0);
    put(g, new THREE.CylinderGeometry(0.046, 0.046, 0.03, 20), M(0x3d8de0), 0, 1.01, 0);
  }
  // Pendant lamps over the back row.
  for (const x of [-4.5, 5.5]) {
    put(s, new THREE.CylinderGeometry(0.01, 0.01, 1.0, 6), M(0x222222), x, 3.9, -3.6);
    put(s, rb(1.6, 0.06, 0.25, 0.03), M(0x2a2a30), x, 3.4, -3.6);
    put(s, rb(1.5, 0.02, 0.2, 0.01), E(0xffe6b8, 2), x, 3.36, -3.6);
    lamp(x, 3.2, -3.4, 0xffd8a0, 2, 4);
  }

  const LAMP = { off: 0x3a3d46, run: 0xffb040, pass: 0x5fe08a, fail: 0xff5a4a } as const;
  // The kinds of work above the Software Engineer's screens while it works (pesanan C3, PRD 12.12): a small sign.
  const signCanvas = document.createElement("canvas");
  signCanvas.width = 1024; signCanvas.height = 96;
  const signTex = new THREE.CanvasTexture(signCanvas), signMat = new THREE.SpriteMaterial({ map: signTex, transparent: true, depthWrite: false });
  const sign = new THREE.Sprite(signMat), bd = DESKS.builder;
  signTex.colorSpace = THREE.SRGBColorSpace;
  sign.scale.set(3.2, 0.3, 1); sign.position.set(bd.x, 2.35, bd.z); sign.visible = false; s.add(sign);
  let signText = "";
  const drawSign = (text: string) => {
    if (text === signText) return;
    signText = text;
    const x = signCanvas.getContext("2d")!;
    x.clearRect(0, 0, 1024, 96);
    // The pill fits the words: the font steps down for a long label (all four kinds, or Indonesian) before it would squeeze.
    let px = 40;
    for (; px > 26; px -= 2) { x.font = `500 ${px}px system-ui, sans-serif`; if (x.measureText(text).width <= 960) break; }
    const w = Math.min(1016, x.measureText(text).width + 56);
    x.fillStyle = "rgba(20,22,28,0.82)"; x.beginPath(); x.roundRect(512 - w / 2, 8, w, 80, 40); x.fill();
    x.fillStyle = "#ffffff"; x.textAlign = "center"; x.textBaseline = "middle";
    x.fillText(text, 512, 50, 960);
    signTex.needsUpdate = true;
  };
  let ci: OfficeScene["ci"] = "off", ciSince = 0, now = 0;
  return {
    tableChair, door, deskGroup,
    materials: [...[...desks.values()].flatMap((d) => [...d.work, ...d.idle]), filmMat, signMat],
    film(who, on) {
      if (on === filming.has(who) || working.has(who)) return;
      const d = desks.get(who)!;
      if (on) filming.add(who); else filming.delete(who);
      d.screens.forEach((m, i) => { m.material = on ? filmMat : d.idle[i]!; });
    },
    tick(t) {
      now = t;
      for (const sc of scroll) if (sc.on) sc.t.offset.y = (1 - sc.t.repeat.y) - ((t * sc.speed) % (1 - sc.t.repeat.y));
      tickClock();
      if (filming.size) filmMat.color.setHex(FILM[Math.floor(t / 2.5) % FILM.length]!);
      // While the checks run, the console counts through its rows (a loop: the real duration is not known here).
      drawRack(ci, ci === "run" ? Math.floor((t - ciSince) / 2.5) % 3 : 0);
    },
    show(scene) {
      for (const [who, d] of desks) {
        const it = scene.who[who], busy = it.place === "desk" && it.doing === "work";
        if (busy) { working.add(who); filming.delete(who); } else working.delete(who);
        d.screens.forEach((m, i) => { m.material = busy ? d.work[i]! : filming.has(who) ? filmMat : d.idle[i]!; });
        for (const sc of d.tall) sc.on = busy;
        d.glow.intensity = busy ? (dark ? 2.5 : 0.8) : 0;
      }
      for (const [w, g] of tableChair) {
        const m = g.userData.seat as THREE.MeshStandardMaterial, lit = scene.chair === w;
        m.emissive.set(lit ? 0xffb040 : 0x000000); m.emissiveIntensity = lit ? 2.4 : 0;
        if (lit) { chairGlow.position.set(g.position.x, 1.4, g.position.z); chairGlow.intensity = dark ? 14 : 9; }
      }
      if (!scene.chair) chairGlow.intensity = 0;
      rim.color.set(scene.table === "dim" ? 0x3a3d46 : 0xffb040);
      rim.emissive.set(scene.table === "dim" ? 0x000000 : 0xffb040);
      rim.emissiveIntensity = scene.table === "turn" ? 1.6 : scene.table === "lit" ? 0.6 : 0;
      const label = working.has("builder") && scene.builderLabel ? scene.builderLabel : null;
      if (label) drawSign(label);
      sign.visible = !!label;
      if (scene.ci !== ci) { ci = scene.ci; ciSince = now; }
      ciLamp.color.set(LAMP[ci]); ciLamp.emissive.set(LAMP[ci]);
      drawRack(ci, 0);
    },
  };
}
