import * as THREE from "three";
import { Heap } from "./heap";
import { Sheet, cloud, once, shade, tone, type Tone } from "./paint";
import { outdoor } from "./sky";
import { STREET, seeded, type Rect, type Town } from "./town";

/**
 * Walls of windows: one picture of four bays by four floors, with the glass set back in the wall (a shadow under every head,
 * a lit sill), curtains and blinds behind some of it, rain stains under the sills, and at night some rooms lit. The glass
 * mirrors the sky, the wall does not. Buildings near the tower get real sills, fins and cooling units on top of it.
 */
export interface Skin { wall: number; glass: number; /** How a bay is filled: windows in a wall, bands across, or glass all over. */ kind: "punched" | "band" | "curtain"; px?: number; /** How many of nine rooms are lit at night. */ lit?: number; seed?: number }

/** The pictures of such a wall, drawn once. */
export const drawFacade = (skin: Skin, dark: boolean) => once(`facade ${JSON.stringify(skin)} ${dark}`, () => paint(skin, dark));
function paint({ wall, glass, kind, px = 256, lit = 2, seed = 7 }: Skin, dark: boolean) {
  const k = px / 256, cell = px / 4, rnd = seeded(seed), W = tone(wall), G = tone(glass), s = new Sheet(px, px, W, 0.85), metal = new Uint8Array(px * px), light = dark ? new Sheet(px, px, [0, 0, 0]) : null;
  const [left, right, foot, head] = kind === "punched" ? [10, 54, 16, 48] : kind === "band" ? [0, 64, 18, 54] : [1.5, 62.5, 10, 62];
  const rain = cloud(px, px, 24, seed, 3, 4);
  s.each((i, x, y) => { const v = (y % cell) / k; s.high[i] = 1; return 1 - Math.max(0, rain[i]! - 0.52) * (v < foot ? 0.42 : 0.18); });
  if (kind !== "curtain") for (let f = 0; f < 4; f++) s.box(0, f * cell, px, k, shade(W, 0.8), 0.7); else for (let f = 0; f < 4; f++) s.box(0, f * cell, px, foot * k, shade(G, 0.62), 0.6, 0.3);
  for (let f = 0; f < 4; f++) for (let b = 0; b < 4; b++) {
    const x = (b * 64 + left) * k, y = (f * 64 + foot) * k, w = (right - left) * k, h = (head - foot) * k, own = 0.8 + rnd() * 0.36, room = shade(G, own);
    s.box(x, y, w, h, room, 0, 0.09);
    for (let j = Math.round(y); j < y + h; j++) for (let i = Math.round(x); i < x + w; i++) metal[j * px + i] = 1;
    // Behind the glass: a blind part way down, or a curtain at a side.
    const what = rnd();
    if (what < 0.34) { const down = h * (0.2 + rnd() * 0.5); s.box(x, y + h - down, w, down, shade([226, 224, 214], 0.6 + rnd() * 0.12), 0, 0.12); }
    else if (what < 0.5 && kind === "punched") s.box(x, y, w * 0.28, h, shade([214, 204, 188], 0.6), 0, 0.14);
    // The head throws its shadow on the glass; the frame and its middle bar stand in it.
    const deep = kind === "curtain" ? 1.5 : 5;
    for (let j = 0; j < deep * k; j++) { const at = Math.round(y + h) - 1 - j; for (let i = Math.round(x); i < x + w; i++) { const p = (at * px + i) * 4, d = 0.45 + (0.45 * j) / (deep * k); s.px[p]! *= d; s.px[p + 1]! *= d; s.px[p + 2]! *= d; } }
    const frame: Tone = kind === "curtain" ? shade(W, 0.9) : shade(W, 0.62), bar = (bx: number, by: number, bw: number, bh: number) => { s.box(bx, by, bw, bh, frame, 0.55, 0.5); };
    bar(x, y, w, k); bar(x, y, k, h); bar(x + w - k, y, k, h); bar(x + w * 0.5, y, k, h);
    if (kind === "punched") { bar(x, y + h * 0.7, w, k); s.box(x - 2 * k, y - 3 * k, w + 4 * k, 3 * k, shade(W, 1.12), 1.5); }
    if (kind === "curtain") bar(x, y + h * 0.5, w, k);
    if (light && (b * 5 + f * 7 + Math.floor(rnd() * 3)) % 9 < lit) {
      const warm: Tone = rnd() < 0.7 ? [255, 206, 138] : [226, 232, 240], dim = 0.45 + rnd() * 0.55;
      light.box(x + k, y + k, w - 2 * k, h - 2 * k, shade(warm, dim)); light.box(x + k, y + k, w - 2 * k, h * 0.3, shade(warm, dim * 0.62)); light.box(x + w * 0.5, y, k, h, [0, 0, 0]);
    }
  }
  return { map: s.map(), normalMap: s.normal(1.1), gloss: s.gloss((i) => metal[i]! * 0.55), ...(light ? { light: light.map() } : {}) } as Record<"map" | "normalMap" | "gloss" | "light", THREE.DataTexture>;
}

export function facade({ dark, mirror }: Pick<Town, "dark" | "mirror">, skin: Skin): THREE.MeshStandardMaterial {
  const { map, normalMap, gloss, light } = drawFacade(skin, dark);
  const m = outdoor(new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap: gloss, metalnessMap: gloss, roughness: 1, metalness: 1, envMapIntensity: dark ? 1.1 : 0.95, ...(dark ? { emissive: 0xffffff, emissiveMap: light, emissiveIntensity: 0.75 } : {}) }), mirror);
  // The city's own glow lies on its walls at night.
  if (dark) m.color.setScalar(2.6);
  return m;
}

/** A building's four walls with their windows laid whole: as many bays and floors as fit, never a cut window. */
export function walls(town: Town, [x0, x1, z0, z1]: Rect, h: number, skin: THREE.Material, floors: number, o: { y?: number; bay?: number } = {}): THREE.Mesh {
  const { y = 0, bay = 3.6 } = o, w = x1 - x0, d = z1 - z0, g = new THREE.BoxGeometry(w, h, d), uv = g.getAttribute("uv"), n = g.getAttribute("normal");
  const keep: number[] = [];
  const ix = g.index!;
  for (let k = 0; k < ix.count; k++) if (Math.abs(n.getY(ix.getX(k))) < 0.5) keep.push(ix.getX(k));
  for (let i = 0; i < uv.count; i++) { uv.setXY(i, (uv.getX(i) * Math.max(1, Math.round((Math.abs(n.getX(i)) > 0.5 ? d : w) / bay))) / 4, (uv.getY(i) * floors) / 4); }
  g.setIndex(keep);
  const m = new THREE.Mesh(g, skin);
  m.position.set((x0 + x1) / 2, STREET + y + h / 2, (z0 + z1) / 2); m.castShadow = true;
  town.root.add(m);
  return m;
}

/** What stands on a flat roof: its parapet, a lift house, cooling units with their fans, pipes and a tank or two. */
export function roofTop(town: Town, parts: Roofs, [x0, x1, z0, z1]: Rect, h: number, wall: number, seed: number, crowded = true): void {
  const { c } = town, { deck, body, metal } = parts, rnd = seeded(seed), y = STREET + h, w = x1 - x0, d = z1 - z0, col = c(wall);
  deck.box(x0, x1, y - 0.2, y + 0.02, z0, z1, c(0xa9acae));
  for (const [a0, a1, b0, b1] of [[x0, x1, z0, z0 + 0.35], [x0, x1, z1 - 0.35, z1], [x0, x0 + 0.35, z0, z1], [x1 - 0.35, x1, z0, z1]] as const) body.box(a0, a1, y - 0.1, y + 1, b0, b1, col);
  const lx = x0 + w * (0.35 + rnd() * 0.3), lz = z0 + d * (0.35 + rnd() * 0.3), a = Math.min(4, w * 0.18), b = Math.min(5, d * 0.2);
  body.box(lx - a, lx + a, y, y + 3.4, lz - b, lz + b, col); deck.box(lx - a - 0.2, lx + a + 0.2, y + 3.4, y + 3.6, lz - b - 0.2, lz + b + 0.2, c(0xb9bbbc));
  if (!crowded) return;
  const n = Math.min(10, Math.floor((w * d) / 60)), row = rnd() < 0.5;
  for (let i = 0; i < n; i++) { const x = row ? x0 + 2.4 + (i % 5) * 2.2 : x1 - 2.4 - Math.floor(i / 5) * 2.4, z = row ? z1 - 2.2 - Math.floor(i / 5) * 2.4 : z0 + 2.4 + (i % 5) * 2.2; if (x < x1 - 1.5 && x > x0 + 1.5 && z > z0 + 1.5 && z < z1 - 1.5) unit(parts, x, y, z, c); }
  metal.add(new THREE.CylinderGeometry(1.1, 1.1, 2.2, 14), { x: x1 - 2.4, y: y + 1.5, z: z0 + 2.6, c: c(0xcfd4d6) });
  metal.box(x0 + 1.5, lx, y + 0.35, y + 0.6, lz - 0.12, lz + 0.12, c(0xb6babd));
}
export interface Roofs { deck: Heap; body: Heap; metal: Heap }
/** An outdoor cooling unit: a grey box on feet with a round fan in its lid. */
export function unit({ metal }: Pick<Roofs, "metal">, x: number, y: number, z: number, c: Town["c"], k = 1): void {
  metal.box(x - 0.8 * k, x + 0.8 * k, y + 0.2, y + 1.35 * k, z - 0.8 * k, z + 0.8 * k, c(0xd3d6d6), 0.7);
  metal.add(new THREE.CylinderGeometry(0.62 * k, 0.62 * k, 0.14, 14), { x, y: y + 1.4 * k, z, c: c(0x8f9497) }); metal.add(new THREE.CylinderGeometry(0.5 * k, 0.5 * k, 0.02, 12), { x, y: y + 1.48 * k, z, c: c(0x33373b) });
}
