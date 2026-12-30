import * as THREE from "three";
import { FLOOR, TOWER, frontZ } from "../office-layout";
import { STREET } from "./city";
import { Heap } from "./heap";
import type { Kit } from "./outside";
import { Sheet, once, seeded, shade, tone, type Tone } from "./paint";
import { strip } from "./shell";
import { outdoor } from "./sky";

/**
 * The tower under our floor (PRD §12.12.7a, photos of 2025), on the same plan: the curved side in blue-green glass with thin
 * dark lines, the round end banded in silver, the back a silver grid of windows, the square column at the road with its
 * sun shades, and the podium with the bridge to the Trans building. The floors above ours come with the intro (tower-top.ts).
 */
export interface Skins { glass: THREE.MeshStandardMaterial; banded: THREE.MeshStandardMaterial; grid: THREE.MeshStandardMaterial }
/** The tower's sides as lines on the floor, each with what covers it. */
export const SIDES: readonly { line: readonly (readonly [number, number])[]; skin: keyof Skins }[] = (() => {
  const { cx, cz, r, x0, x1, z1 } = FLOOR;
  return [
    { skin: "banded", line: Array.from({ length: 25 }, (_, i) => { const a = Math.PI * (0.5 + i / 24); return [cx + Math.cos(a) * r, cz + Math.sin(a) * r] as const; }) },
    { skin: "grid", line: [[cx, -r], [x0, -r]] },
    { skin: "glass", line: [[x0, -r], [x1, -r], [x1, z1], [x0, z1]] },
    { skin: "glass", line: Array.from({ length: 25 }, (_, i) => { const x = cx + ((x0 - cx) * i) / 24; return [x, frontZ(x)] as const; }) },
  ];
})();
/** The column's sun shade boxes, one a floor on its two road sides: width, depth, and where. */
export const SHADES = [[FLOOR.x1 - FLOOR.x0 + 0.9, 0.9, (FLOOR.x0 + FLOOR.x1) / 2 + 0.45, FLOOR.z1 + 0.45], [0.9, FLOOR.z1 + FLOOR.r + 0.9, FLOOR.x1 + 0.45, (FLOOR.z1 - FLOOR.r) / 2 + 0.45]] as const;
export const shadeY = (floor: number) => STREET + floor * TOWER.floor - 0.5;

/** The podium's white metal panels. */
export const drawPanels = () => once("panels", () => {
  const panels = new Sheet(256, 256, [255, 255, 255], 0.45), rnd = seeded(8);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) panels.box(x * 64, y * 64, 64, 64, shade([250, 250, 250], 0.93 + rnd() * 0.07), 0.6).box(x * 64, y * 64, 2, 64, [150, 152, 154], 0).box(x * 64, y * 64, 64, 2, [150, 152, 154], 0);
  return { map: panels.map(), normalMap: panels.normal(1.2) };
});
/** Thin metal caps that stand `out` metres from the wall along a line, `h` high, one at each height: what draws the floors from afar. */
export function ledges(line: readonly (readonly [number, number])[], ys: readonly number[], h = 0.12, out = 0.16): THREE.BufferGeometry {
  const pos: number[] = [], mid = (FLOOR.cx + FLOOR.x1) / 2, side = line.map((_, i) => {
    const [ax, az] = line[Math.max(0, i - 1)]!, [bx, bz] = line[Math.min(line.length - 1, i + 1)]!, l = Math.hypot(bx - ax, bz - az), n = [(bz - az) / l, (ax - bx) / l] as const, [x, z] = line[i]!;
    return n[0] * (x - mid) + n[1] * z > 0 ? n : ([-n[0], -n[1]] as const);
  });
  for (const y of ys) for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]!, [bx, bz] = line[i]!, p = side[i - 1]!, q = side[i]!, A = [ax + p[0] * out, az + p[1] * out] as const, B = [bx + q[0] * out, bz + q[1] * out] as const;
    pos.push(A[0], y, A[1], B[0], y, B[1], B[0], y + h, B[1], A[0], y, A[1], B[0], y + h, B[1], A[0], y + h, A[1]);
    for (const at of [y, y + h]) pos.push(ax, at, az, A[0], at, A[1], B[0], at, B[1], ax, at, az, B[0], at, B[1], bx, at, bz);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.computeVertexNormals();
  return g;
}
/** Heights of the caps on a floor whose slab is at `y`: on both edges of the glass walls' dark band, at the top of the silver one. */
export const CAPS = { glass: [0, 0.78], banded: [1.42], grid: [] } as const;

const TILE = 12.8, tones = (dark: boolean) => (dark ? { glass: 0x1a3d4a, band: 0x102630, rail: 0x3a6c7c, mullion: 0x142f3a, silver: 0x3a4049 } : { glass: 0x5fb2c8, band: 0x2c7c9c, rail: 0xc6dfe4, mullion: 0x2c7c94, silver: 0xdcdfe0 });
/** The pictures of one side of the tower, drawn once. */
export const drawSkin = (name: keyof Skins, dark: boolean) => once(`tower ${name} ${dark}`, () => paint(name, dark));
function paint(name: keyof Skins, dark: boolean) {
  const C = tones(dark), N = 512, BAY = 64, ROW = 128;
  /**
   * Eight bays by four floors of one side. Each pane of glass hangs a hair out of true and is a shade of its own, so the sky
   * breaks up in it as it does in a real wall; blinds hang behind some. `rows`: where the panes of a floor start and end.
   */
  const skin = (seed: number, base: number, rows: readonly (readonly [y0: number, y1: number])[], pane: readonly [x0: number, x1: number], over: (a: Sheet, y: number) => void) => {
    const a = new Sheet(N, N, tone(base), 0.5), rnd = seeded(seed), metal = new Uint8Array(N * N), lamps = dark ? new Sheet(N, N, [0, 0, 0]) : null, tilt = new Float32Array(N * N);
    for (let f = 0; f < 4; f++) {
      over(a, f * ROW);
      for (let b = 0; b < 8; b++) {
        const blind = rnd() < 0.16 ? Math.floor(rnd() * rows.length) : 9, on = (b * 5 + f * 3 + seed) % 7 < 2, warm: Tone = rnd() < 0.75 ? [255, 208, 138] : [220, 232, 245], glow = 0.4 + rnd() * 0.6;
        rows.forEach(([y0, y1], r) => {
          const x0 = b * BAY + pane[0], x1 = b * BAY + pane[1], c = shade(tone(C.glass), 0.9 + rnd() * 0.18), lx = (rnd() - 0.5) * 0.011, ly = (rnd() - 0.5) * 0.011;
          a.box(x0, f * ROW + y0, x1 - x0, y1 - y0, r >= blind ? [c[0] * 0.85 + 26, c[1] * 0.85 + 24, c[2] * 0.85 + 20] : c, 0, 0.07);
          for (let y = f * ROW + y0; y < f * ROW + y1; y++) for (let x = x0; x < x1; x++) { metal[y * N + x] = 1; tilt[y * N + x] = (x - x0) * lx + (y - f * ROW - y0) * ly; }
          if (lamps && on) lamps.box(x0 + 2, f * ROW + y0 + 1, x1 - x0 - 4, y1 - y0 - 2, shade(warm, glow * (r === rows.length - 1 ? 1 : 0.7)));
        });
      }
    }
    for (let i = 0; i < tilt.length; i++) a.high[i]! += tilt[i]!;
    return { map: a.map(), normalMap: a.normal(1), gloss: a.gloss((i) => (metal[i] ? 0.5 : 0.3)), ...(lamps ? { light: lamps.map() } : {}) } as Record<"map" | "normalMap" | "gloss" | "light", THREE.DataTexture>;
  };
  const rail = tone(C.rail), dim = tone(C.mullion), silver = tone(C.silver), joint = shade(silver, 0.7);
  /** White metal cladding: panels with dark joints between them. */
  const clad = (a: Sheet, y: number, h: number) => { a.box(0, y, N, h, silver, 0.6, 0.42); for (let x = 0; x < N; x += 16) a.box(x, y, 1, h, joint, 0); for (let j = 0; j < h; j += 14) a.box(0, y + j, N, 1, joint, 0); };
  if (name === "glass") return skin(5, C.mullion, [[24, 57], [59, 92], [94, 127]], [1, 64], (a, y) => { a.box(0, y, N, 22, tone(C.band), 0, 0.2).box(0, y + 22, N, 2, rail, 1, 0.3); for (const r of [57, 92]) a.box(0, y + r, N, 2, rail, 1, 0.3); for (let x = 0; x < N; x += BAY) a.box(x, y, 1, 22, dim, 0.4); });
  if (name === "banded") return skin(9, C.mullion, [[45, 85], [87, 127]], [1, 64], (a, y) => { clad(a, y, 44); a.box(0, y + 85, N, 2, rail, 1, 0.3); });
  return skin(3, C.silver, [[36, 69], [71, 104]], [9, 58], (a, y) => { clad(a, y, ROW); for (let x = 0; x < N; x += BAY) a.box(x + 8, y + 35, 51, 70, dim, 0); });
}

export function buildTower({ s, dark, mirror }: Pick<Kit, "s" | "dark" | "mirror">): Skins {
  const FLOOR_H = TOWER.floor, TOP = TOWER.ours, C = tones(dark);
  const wear = (name: keyof Skins) => {
    const { map, normalMap, gloss, light } = drawSkin(name, dark);
    for (const t of [map, normalMap, gloss, light]) if (t) { t.repeat.set(1 / TILE, 1 / (FLOOR_H * 4)); t.offset.y = -TOP / (FLOOR_H * 4); }
    return outdoor(new THREE.MeshStandardMaterial({ color: new THREE.Color().setScalar(dark ? 2 : 1), map, normalMap, roughnessMap: gloss, metalnessMap: gloss, roughness: 1, metalness: 1, envMapIntensity: dark ? 1 : 1.15, side: THREE.DoubleSide, ...(dark ? { emissive: 0xffffff, emissiveMap: light, emissiveIntensity: 0.5 } : {}) }), mirror);
  };
  const skins: Skins = { glass: wear("glass"), banded: wear("banded"), grid: wear("grid") };
  const put = (g: THREE.BufferGeometry, m: THREE.Material, casts = false) => { const o = new THREE.Mesh(g, m); o.castShadow = casts; s.add(o); return o; };
  for (const { line, skin: on } of SIDES) put(strip(line, STREET, TOP), skins[on]);

  // The caps along every floor, and the column's sun shades, one a floor on its two road sides.
  const trim = new THREE.MeshStandardMaterial({ color: dark ? 0x6b7584 : 0xe6ebee, roughness: 0.38, metalness: 0.45 }), at = new THREE.Matrix4();
  for (const { line, skin: on } of SIDES) if (CAPS[on].length) put(ledges(line, Array.from({ length: 12 }, (_, i) => CAPS[on].map((y) => TOP - (i + 1) * FLOOR_H + y)).flat()), trim);
  const levels = Array.from({ length: 12 }, (_, i) => shadeY(i + 1));
  for (const [w, d, x, z] of SHADES) {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(w, 0.14, d), trim, levels.length);
    levels.forEach((y, i) => m.setMatrixAt(i, at.makeTranslation(x, y, z)));
    m.castShadow = true;
    s.add(m);
  }
  // The podium on the west: a drum of white panels on a wider glass base, a lower wing, the porch, and the bridge south.
  const white = dark ? 0x3d424c : 0xe2e5e4, { map, normalMap } = drawPanels();
  for (const t of [map, normalMap]) t.repeat.set(1 / 4.8, 1 / 4.4);
  const body = new THREE.MeshStandardMaterial({ map, normalMap, vertexColors: true, roughness: 0.45, metalness: 0.25 }), shell = new Heap(), panes = new Heap(), bars = new Heap(), Y = STREET, px = 5, pz = -9.5;
  const ring = (r: number, from = 0, to = 1, n = 48) => Array.from({ length: n + 1 }, (_, i) => { const t = (from + ((to - from) * i) / n) * Math.PI * 2; return [px + Math.cos(t) * r, pz - Math.sin(t) * r] as const; });
  const disc = (r: number, y: number, h: number, c = white) => bars.add(new THREE.CylinderGeometry(r, r, h, 56), { x: px, y: Y + y, z: pz, c });
  shell.add(strip(ring(8.9), Y + 5.6, Y + 11.2), { c: white }); panes.add(strip(ring(9), Y + 0.4, Y + 5.2)); shell.add(strip(ring(8.95), Y + 3.6, Y + 4.4), { c: white }); disc(9.7, 5.4, 0.4); disc(9.2, 11.3, 0.34); disc(8.5, 11.4, 0.3, dark ? 0x2b2f37 : 0xaeb3b5);
  for (let i = 0; i < 24; i++) { const t = (i / 24) * Math.PI * 2; bars.add(new THREE.BoxGeometry(0.16, 5.7, 0.3), { x: px + Math.cos(t) * 9, y: Y + 8.4, z: pz - Math.sin(t) * 9, ry: t, c: white }); if (i % 2) bars.add(new THREE.CylinderGeometry(0.2, 0.2, 5.2, 10), { x: px + Math.cos(t) * 9.4, y: Y + 2.7, z: pz - Math.sin(t) * 9.4, c: white }); }
  shell.box(-17, -1, Y, Y + 9, -14, -6, white, 0.8); panes.box(-17.05, -0.9, Y + 4.6, Y + 7, -14.05, -5.9); bars.box(-17.2, -0.8, Y + 9, Y + 9.3, -14.2, -5.8, white);
  for (let i = 0; i < 11; i++) bars.box(-17.1 + i * 1.6, -17 + i * 1.6, Y + 4.6, Y + 7, -14.12, -5.88, white);
  bars.box(-10, 2, Y + 4.1, Y + 4.7, -23.5, -16.5, white).box(-9.6, 1.6, Y + 4, Y + 4.12, -23.1, -16.9, dark ? 0x59606c : 0xc9d3d8); for (const x of [-9, 1]) for (const z of [-22.6, -18]) bars.add(new THREE.CylinderGeometry(0.22, 0.22, 4.1, 12), { x, y: Y + 2.05, z, c: white });
  // The glass bridge to the Trans building, in white frames.
  panes.box(-32.5, -16.5, Y + 6.6, Y + 9.6, -13.7, -10.3); bars.box(-32.5, -16.5, Y + 9.6, Y + 10, -13.9, -10.1, white).box(-32.5, -16.5, Y + 6, Y + 6.6, -13.9, -10.1, white);
  for (let i = 0; i < 11; i++) for (const z of [-13.76, -10.36]) bars.box(-32.5 + i * 1.58, -32.4 + i * 1.58, Y + 6.6, Y + 9.6, z, z + 0.12, white);
  const window = new THREE.MeshStandardMaterial({ color: C.glass, roughness: 0.1, metalness: 0.6, side: THREE.DoubleSide, ...(dark ? { emissive: 0xffd08a, emissiveIntensity: 0.22 } : {}) });
  body.side = THREE.DoubleSide;
  shell.into(s, body); panes.into(s, window); bars.into(s, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.35 }));
  return skins;
}
