import * as THREE from "three";
import { BRAND } from "@starterkit/shared/brand";
import { FLOOR, LIFTS, LOBBY, floorOutline, frontZ } from "../office-layout";
import type { Kit } from "./outside";

/**
 * Floor 14's shell (the approved mockup tower7, PRD §12.12.7a): the slab and its boards in the tower's plan, the plain back
 * wall, the glass half-cylinder at the west end, the low front kept open towards the camera, and the lift lobby.
 */
export const WALL_H = 4.4;
const GLASS_R = 5, DOOR_H = 2.3;

export interface Shell {
  /** Slide a lift's two leaves: 0 shut, 1 open. `calling` lights its lamp. */
  lift(i: 0 | 1, open: number, calling: boolean): void;
}

type P2 = readonly [number, number];
/** A wall that follows a line on the floor, from y0 up to y1, which may change along x (seen from both sides). */
export function strip(line: readonly P2[], y0: number, y1: number | ((x: number) => number)): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], top = (x: number) => (typeof y1 === "number" ? y1 : y1(x));
  let u = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]!, [bx, bz] = line[i]!, v = u + Math.hypot(bx - ax, bz - az), ha = top(ax), hb = top(bx);
    pos.push(ax, y0, az, bx, y0, bz, bx, hb, bz, ax, y0, az, bx, hb, bz, ax, ha, az);
    uv.push(u, y0, v, y0, v, hb, u, y0, v, hb, u, ha);
    u = v;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
/** A flat slab with this outline, `h` thick, its underside at y 0. */
const slab = (line: readonly P2[], h: number) => {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(line.map(([x, z]) => new THREE.Vector2(x, -z))), { depth: h, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  return g;
};
const arc = (from: number, to: number, n: number): P2[] => Array.from({ length: n + 1 }, (_, i) => {
  const a = from + ((to - from) * i) / n;
  return [FLOOR.cx + Math.cos(a) * GLASS_R, FLOOR.cz + Math.sin(a) * GLASS_R] as const;
});

export function buildShell({ s, M, E, rb, put, dark }: Kit): Shell {
  const both = { side: THREE.DoubleSide } as const;
  const wall = M(0xeee6da, { roughness: 0.95 }), frame = M(0x3a3c44, { roughness: 0.5 });
  const zb = FLOOR.back - 0.15, west = FLOOR.cx, east = FLOOR.x1 - 0.12, H = WALL_H, mid = H / 2 - 0.05;

  // The slab, and boards laid across the floor, each cut to the plan at both ends.
  put(s, slab(floorOutline(0.02).map((p) => [p.x, p.z] as const), 0.5), M(0x9a6a44), 0, -0.55, 0);
  const half = (x: number) => Math.sqrt(Math.max(0, GLASS_R ** 2 - (x - west) ** 2));
  const front = (x: number) => (x < west ? half(x) : frontZ(x) - 0.15) - 0.05, rear = (x: number) => (x < west ? Math.min(half(x), 4.95) : 4.95) - 0.05;
  const boards = [M(0xcf9a60, { roughness: 0.6 }), M(0xd9a46a, { roughness: 0.6 })], x0 = west - GLASS_R, step = (east - x0) / 40;
  for (let i = 0; i < 40; i++) {
    const a = x0 + i * step + 0.015, b = x0 + (i + 1) * step - 0.015;
    put(s, slab([[a, -rear(a)], [b, -rear(b)], [b, front(b)], [a, front(a)]], 0.08), boards[i % 2]!, 0, -0.06, 0);
  }

  // The back wall, up to the lobby, and its corner post where the glass starts, flush with the wall: the wall screen hangs over it.
  put(s, rb(LOBBY.x0 - west, H, 0.3, 0.03), wall, (west + LOBBY.x0) / 2, mid, zb);
  put(s, rb(0.4, H, 0.4, 0.03), wall, west, mid, zb - 0.05);

  // The glass half-cylinder: full height at the back, only the low wall in front so the room stays open to the camera.
  const back = arc(2.27, Math.PI * 1.5, 14), low = [...arc(Math.PI / 2, 2.27, 4), ...back.slice(1)];
  const teal = M(dark ? 0x173842 : 0x2f8ba3, { roughness: 0.5, ...both }), rail = M(dark ? 0x2f6272 : 0xbfe6ee, { roughness: 0.4, ...both });
  const pane = M(dark ? 0x2a6474 : 0x8fd3e2, { transparent: true, opacity: dark ? 0.3 : 0.24, roughness: 0.05, metalness: 0.1, depthWrite: false, ...both });
  const band = (line: readonly P2[], y0: number, y1: number, m: THREE.Material) => { put(s, strip(line, y0, y1), m, 0, 0, 0).castShadow = false; };
  band(back, 0.5, 3.7, pane);
  band(back, 3.7, H - 0.05, teal);
  for (const y of [1.6, 2.65]) band(back, y, y + 0.05, rail);
  band(low, -0.05, 0.5, teal);
  const curve = Array.from({ length: 25 }, (_, i) => { const x = west + ((FLOOR.x0 - west) * i) / 24; return [x, frontZ(x) - 0.1] as const; });
  band(curve, -0.05, 0.5, teal);
  band([[FLOOR.x0, FLOOR.z1 - 0.1], [FLOOR.x1 - 0.1, FLOOR.z1 - 0.1], [FLOOR.x1 - 0.1, LOBBY.doors + 0.2]], -0.05, 0.5, teal);
  const post = M(dark ? 0x2a4a55 : 0x3a8ea6, { roughness: 0.4 });
  for (const [x, z] of back) put(s, new THREE.BoxGeometry(0.08, 3.2, 0.1), post, x, 2.1, z);

  // The lobby: a solid core behind, the wall with two lifts, their call button, the sign and a notice board.
  const { x0: lx, wall: cz, doors: dz } = LOBBY, deep = dz - cz, metal = M(dark ? 0x6b707a : 0xb9bec6, { roughness: 0.35, metalness: 0.6 });
  const core = FLOOR.back - 0.3;
  put(s, rb(east - lx, H, cz - core, 0.03), wall, (lx + east) / 2, mid, (core + cz) / 2);
  const edges = [lx, LIFTS[0] - 0.5, LIFTS[0] + 0.5, LIFTS[1] - 0.5, LIFTS[1] + 0.5, east];
  for (let i = 0; i < edges.length; i += 2) put(s, rb(edges[i + 1]! - edges[i]!, H, deep, 0.02), wall, (edges[i]! + edges[i + 1]!) / 2, mid, (cz + dz) / 2);
  const cars = LIFTS.map((x) => {
    put(s, rb(1, H - DOOR_H, deep, 0.02), wall, x, DOOR_H + (H - DOOR_H) / 2 - 0.05, (cz + dz) / 2);
    put(s, rb(0.98, DOOR_H, 0.02, 0.01), metal, x, DOOR_H / 2, cz + 0.02);
    put(s, rb(0.9, 0.03, 0.9, 0.01), E(0xfff1d6, dark ? 1.2 : 0.8), x, DOOR_H - 0.04, (cz + dz) / 2);
    for (const sd of [-1, 1]) put(s, rb(0.07, DOOR_H + 0.04, 0.06, 0.01), frame, x + sd * 0.535, DOOR_H / 2, dz + 0.02);
    put(s, rb(1.14, 0.07, 0.06, 0.01), frame, x, DOOR_H + 0.02, dz + 0.02);
    const leaf = M(dark ? 0x7a808a : 0xc5cad1, { roughness: 0.3, metalness: 0.6 });
    const leaves = [-1, 1].map((sd) => put(s, rb(0.5, DOOR_H - 0.02, 0.04, 0.01), leaf, x + sd * 0.25, DOOR_H / 2, dz - 0.06));
    const lamp = E(0x4a4c54, 0);
    put(s, new THREE.SphereGeometry(0.045, 12, 8), lamp, x, DOOR_H + 0.3, dz + 0.04);
    return { x, leaves, lamp };
  });
  const between = (LIFTS[0] + LIFTS[1]) / 2;
  put(s, rb(0.12, 0.3, 0.03, 0.02), metal, between, 1.15, dz + 0.02);
  for (const y of [1.21, 1.09]) put(s, new THREE.CylinderGeometry(0.025, 0.025, 0.02, 16), E(0xfff1d6, 0.6), between, y, dz + 0.04, Math.PI / 2);
  {
    const c = document.createElement("canvas");
    c.width = 512; c.height = 160;
    const g = c.getContext("2d")!;
    g.fillStyle = dark ? "#23252c" : "#2a2c34"; g.fillRect(0, 0, 512, 160);
    g.fillStyle = "#f4f5f7"; g.textAlign = "center"; g.textBaseline = "middle";
    g.font = `600 64px ${getComputedStyle(document.body).fontFamily}`; g.fillText(BRAND.name, 256, 84, 470);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    put(s, new THREE.PlaneGeometry(1.3, 0.41), new THREE.MeshBasicMaterial({ map, toneMapped: false }), between, 3.35, dz + 0.02).castShadow = false;
  }
  put(s, rb(1.06, 0.82, 0.03, 0.01), frame, 19.69, 1.62, dz + 0.015);
  put(s, rb(1, 0.76, 0.04, 0.02), M(0xb8895a, { roughness: 0.95 }), 19.69, 1.62, dz + 0.03);
  ([[19.4, 1.78, 0xffffff], [19.7, 1.82, 0xffd36b], [19.98, 1.74, 0xa9c4ff], [19.48, 1.44, 0xa3d977], [19.86, 1.42, 0xffffff]] as const)
    .forEach(([x, y, c], i) => put(s, new THREE.PlaneGeometry(0.22, 0.26), M(c), x, y, dz + 0.055, 0, 0, (i % 2 ? 1 : -1) * 0.06));

  return {
    lift(i, open, calling) {
      const c = cars[i]!;
      // Each leaf slides behind the wall and narrows as it goes (two panels, one behind the other), so it never shows past it.
      c.leaves.forEach((m, k) => { m.position.x = c.x + (k ? 1 : -1) * (0.25 + 0.37 * open); m.scale.x = 1 - 0.44 * open; });
      c.lamp.color.set(calling ? 0xffc070 : 0x4a4c54); c.lamp.emissive.set(0xffc070); c.lamp.emissiveIntensity = calling ? 3.5 : 0;
    },
  };
}
