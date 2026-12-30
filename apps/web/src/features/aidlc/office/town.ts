import * as THREE from "three";
import { TOWER } from "../office-layout";
import { Sheet, cloud, once, seeded, shade, tone, type Tone } from "./paint";
import { outdoor } from "./sky";

/**
 * What everything outside is made of: a handful of surfaces drawn once (paint.ts) and shared by the compound, the garden and
 * the buildings round it. Most take their colour from the points of the shape (Heap), so one draw holds many colours.
 */
export type Rect = readonly [x0: number, x1: number, z0: number, z1: number];
export const STREET = TOWER.street;
export { seeded };
export type Surface = "plaster" | "concrete" | "slabs" | "drive" | "grass" | "soil" | "hedge" | "tiles" | "zinc" | "deck" | "bark" | "roofs" | "metal" | "plain";

/** Each surface: how many metres one picture covers, and the picture. All near white: the colour comes from the shape. */
const DRAW: Record<Exclude<Surface, "plain" | "metal">, { size: number; deep: number; draw: () => Sheet }> = {
  // Rain runs down it from sills and edges, so its stains stand upright.
  plaster: { size: 7, deep: 1.2, draw: () => { const n = cloud(256, 256, 24, 3, 4, 3), g = cloud(256, 256, 64, 4, 2); return new Sheet(256, 256, [244, 243, 240], 0.93).worn(0.04, 3, 5).each((i) => { return 1 - Math.max(0, n[i]! - 0.58) * 0.32 + (g[i]! - 0.5) * 0.05; }); } },
  concrete: { size: 6, deep: 1.6, draw: () => { const g = cloud(256, 256, 64, 14, 2), n = cloud(256, 256, 16, 15, 4, 4); const s = new Sheet(256, 256, [226, 224, 218], 0.92).worn(0.16, 3, 16); s.each((i) => { s.high[i] = g[i]!; return 1 - Math.max(0, n[i]! - 0.55) * 1.1 + (g[i]! - 0.5) * 0.12; }); for (const at of [0, 128]) s.box(at, 0, 2, 256, [168, 166, 160], -0.6).box(0, at, 256, 2, [168, 166, 160], -0.6); return s; } },
  // Paving: slabs of 40 by 40 centimetres, no two quite alike, laid in a half bond.
  slabs: {
    size: 3.2, deep: 1.4, draw: () => {
      const s = new Sheet(256, 256, [176, 172, 164], 0.95), rnd = seeded(77), g = cloud(256, 256, 64, 21, 2);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) s.box(x * 32 + (y % 2) * 16 + 1, y * 32 + 1, 30, 30, shade([236, 233, 226], 0.86 + rnd() * 0.16), 1 + rnd() * 0.25, 0.75 + rnd() * 0.15);
      return s.worn(0.09, 3, 22).each((i) => 0.95 + g[i]! * 0.1);
    },
  },
  drive: { size: 5, deep: 1.1, draw: () => { const g = cloud(256, 256, 128, 31, 1), s = new Sheet(256, 256, [214, 214, 216], 0.94).worn(0.05, 5, 32); return s.each((i) => { s.high[i] = g[i]!; return 0.86 + g[i]! * 0.28; }); } },
  grass: { size: 4, deep: 2.2, draw: () => { const g = cloud(256, 256, 96, 41, 2, 48), s = new Sheet(256, 256, [222, 228, 206], 0.98).worn(0.1, 9, 42); return s.each((i, x) => { s.high[i] = g[i]!; return 0.62 + g[i]! * 0.72 + (x % 3 ? 0 : 0.03); }); } },
  soil: { size: 3, deep: 1.8, draw: () => { const g = cloud(128, 128, 48, 45, 2), s = new Sheet(128, 128, [220, 210, 196], 0.98).worn(0.08, 8, 46); return s.each((i) => { s.high[i] = g[i]!; return 0.75 + g[i]! * 0.45; }); } },
  // Clipped leaves seen close together: small bright ones over dark gaps.
  hedge: { size: 1.6, deep: 2.6, draw: () => { const s = new Sheet(256, 256, [70, 84, 54], 0.9), rnd = seeded(55); for (let i = 0; i < 1500; i++) leaf(s, rnd() * 256, rnd() * 256, 7 + rnd() * 5, 3.6 + rnd() * 2, rnd() * 6.3, shade([214, 226, 176], 0.5 + (i / 1500) * 0.42 + rnd() * 0.14), i / 1500, false); return s; } },
  // Pantiles: rows of 33 centimetres, each tile round over its neighbour, some replaced, some black with moss.
  tiles: {
    size: 2.6, deep: 2.4, draw: () => {
      const s = new Sheet(256, 256, [255, 255, 255], 0.88), n = cloud(256, 256, 5, 61, 4), pick = seeded(62), k = Float32Array.from({ length: 96 }, () => 0.8 + pick() * 0.28);
      return s.each((i, x, y) => {
        const row = Math.floor(y / 32), u = ((x + (row % 2) * 11) % 21.33) / 21.33, v = (y % 32) / 32, round = Math.sin(Math.PI * u);
        s.high[i] = round * 1.6 + v * 1.4;
        return k[(row * 12 + Math.floor((x + (row % 2) * 11) / 21.33)) % 96]! * (0.66 + 0.34 * Math.sqrt(round)) * (v > 0.9 ? 0.55 : 1) * (1.12 - Math.max(0, n[i]! - 0.5) * 1.5);
      });
    },
  },
  // Corrugated sheets, a seam every 80 centimetres, rust at the seams.
  zinc: { size: 12, deep: 0.9, draw: () => { const s = new Sheet(512, 512, [232, 234, 236], 0.55), n = cloud(512, 512, 5, 71, 6), r = cloud(512, 512, 48, 72, 3, 5); return s.each((i, x, y) => { const wave = Math.sin((x / 512) * Math.PI * 2 * 56); s.high[i] = wave; return (0.92 + 0.08 * wave) * (y % 128 < 2 ? 0.8 : 1) * (0.9 + ((((x / 128) | 0) * 3 + ((y / 128) | 0) * 5) % 7) * 0.02) * (1.04 - Math.max(0, n[i]! - 0.52) * 0.6 - Math.max(0, r[i]! - 0.62) * 0.9); }); } },
  // A flat roof: sheets of roofing felt, patched, with the marks of old puddles.
  deck: { size: 12, deep: 0.8, draw: () => { const n = cloud(512, 512, 5, 81, 6), p = cloud(512, 512, 3, 82, 3), s = new Sheet(512, 512, [226, 227, 228], 0.86), rnd = seeded(83); for (let i = 0; i < 26; i++) s.box(rnd() * 512, rnd() * 512, 30 + rnd() * 90, 22 + rnd() * 60, shade([226, 227, 228], 0.88 + rnd() * 0.2)); for (let y = 0; y < 512; y += 43) s.box(0, y, 512, 1.4, [150, 152, 156], 0.8); return s.each((i) => { const ring = Math.abs(p[i]! - 0.56); return (0.87 + n[i]! * 0.26) * (ring < 0.01 ? 0.94 : p[i]! > 0.56 ? 0.96 : 1); }); } },
  // The city from far above, where houses are not built one by one: roofs along lanes, a tree here and there.
  roofs: {
    size: 150, deep: 0, draw: () => {
      const s = new Sheet(512, 512, [150, 145, 136], 0.95), rnd = seeded(131), R = [[168, 88, 62], [150, 78, 56], [178, 102, 74], [128, 92, 78], [172, 172, 170], [140, 142, 144], [196, 190, 180], [112, 86, 74]] as const;
      for (let j = 0; j < 20; j++) for (let i = 0; i < 20; i++) {
        if (i % 7 === 6 || j % 5 === 4) continue;
        const x = i * 25.6 + rnd() * 4, y = j * 25.6 + rnd() * 4, w = 17 + rnd() * 8, h = 17 + rnd() * 8, c = R[Math.floor(rnd() * 8)]!;
        if (rnd() < 0.1) { s.box(x + 3, y + 3, 15, 15, [84, 104, 58]).box(x + 6, y + 7, 9, 9, [104, 126, 70]); continue; }
        s.box(x + 2, y - 3, w, h, [92, 88, 84]);
        if (rnd() > 0.5) s.box(x, y, w, h / 2, shade(c, 1.12)).box(x, y + h / 2, w, h / 2, shade(c, 0.78)); else s.box(x, y, w / 2, h, shade(c, 0.82)).box(x + w / 2, y, w / 2, h, shade(c, 1.14));
      }
      return s;
    },
  },
  bark: { size: 1.6, deep: 2.4, draw: () => { const n = cloud(128, 128, 20, 91, 3, 4), s = new Sheet(128, 128, [230, 222, 212], 0.96); return s.each((i) => { s.high[i] = n[i]! * 1.4; return 0.5 + n[i]! * 0.85; }); } },
};

/** A surface's pictures; `Surface` says which there are. */
const drawn = (name: keyof typeof DRAW) => once(`surface ${name}`, () => { const { deep, draw } = DRAW[name], a = draw(); return { map: a.map(), normalMap: a.normal(deep) }; });
export const drawSurfaces = (Object.keys(DRAW) as (keyof typeof DRAW)[]).map((name) => () => void drawn(name));

/** One pointed leaf, `long` by `wide` points, with a pale rib; `solid` also makes the sheet see-through round it. */
export function leaf(s: Sheet, x: number, y: number, long: number, wide: number, turn: number, c: Tone, high: number, solid = true): void {
  const cos = Math.cos(turn), sin = Math.sin(turn), r = Math.ceil(long / 2) + 1;
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    const u = (i * cos + j * sin) / (long / 2), v = (j * cos - i * sin) / (wide / 2);
    if (Math.abs(u) > 1 || Math.abs(v) > (1 - u * u) ** 0.8 * (1 - u * 0.25)) continue;
    const px = Math.round(x + i), py = Math.round(y + j);
    if (solid && (px < 0 || py < 0 || px >= s.w || py >= s.h)) continue;
    const at = (((py % s.h) + s.h) % s.h) * s.w + (((px % s.w) + s.w) % s.w), k = Math.abs(v) < 0.14 ? 1.16 : 1 - 0.16 * v;
    s.px[at * 4] = c[0] * k; s.px[at * 4 + 1] = c[1] * k; s.px[at * 4 + 2] = c[2] * k;
    if (solid) s.px[at * 4 + 3] = 255;
    s.high[at] = high + (1 - Math.abs(v)) * 0.4;
  }
}

export interface Town {
  /** Where everything outside hangs. */
  root: THREE.Group;
  dark: boolean;
  mirror: THREE.Texture | undefined;
  /** A surface whose colour comes from the shape's points; each is made once. */
  of(name: Surface): THREE.MeshStandardMaterial;
  /** By day or by night: the night's city is lit by its own windows and lamps, not by paint. */
  c(light: number, night?: number): number;
  mesh(g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], x?: number, y?: number, z?: number): THREE.Mesh;
  /** The same shape many times over, each where `each` puts it and in the colour it sets. */
  many(g: THREE.BufferGeometry, m: THREE.Material, n: number, each: (o: THREE.Object3D, i: number, c: THREE.Color) => void, casts?: boolean): THREE.InstancedMesh;
  /** A shining thing: windows and lamps, dark by day. */
  glow(c: number, by?: number): THREE.MeshStandardMaterial;
}

/** What a colour of the day looks like in the dark: dim, and a little bluer. */
export const nightOf = (c: number, k = 0.52): number => { const [r, g, b] = tone(c); return (Math.round(r * k * 0.92) << 16) | (Math.round(g * k * 0.96) << 8) | Math.min(255, Math.round(b * k * 1.1 + 3)); };

/** A shape without colours of its own is white: these materials read their colour from the points. */
export function white(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!g.getAttribute("color")) g.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute("position").count * 3).fill(1), 3));
  return g;
}

export function makeTown({ s, dark, mirror }: { s: THREE.Object3D; dark: boolean; mirror?: THREE.Texture }): Town {
  const root = new THREE.Group(), made = new Map<Surface, THREE.MeshStandardMaterial>();
  s.add(root);
  const town: Town = {
    root, dark, mirror,
    of(name) {
      const had = made.get(name);
      if (had) return had;
      const own: THREE.MeshStandardMaterialParameters = { vertexColors: true, envMapIntensity: dark ? 1 : 0.55 };
      let m: THREE.MeshStandardMaterial;
      if (name === "plain") m = new THREE.MeshStandardMaterial({ ...own, roughness: 0.82 });
      else if (name === "metal") m = new THREE.MeshStandardMaterial({ ...own, roughness: 0.42, metalness: 0.55, envMapIntensity: dark ? 0.9 : 0.8 });
      else {
        const { size } = DRAW[name], { map, normalMap } = drawn(name);
        for (const t of [map, normalMap]) t.repeat.set(1 / size, 1 / size);
        m = new THREE.MeshStandardMaterial({ ...own, map, normalMap, roughness: { zinc: 0.5, deck: 0.86, tiles: 0.84, slabs: 0.86 }[name as string] ?? 0.94, metalness: name === "zinc" ? 0.1 : 0 });
      }
      made.set(name, outdoor(m, mirror));
      return m;
    },
    c: (light, night) => (dark ? night ?? nightOf(light) : light),
    mesh(g, m, x = 0, y = 0, z = 0) {
      const o = new THREE.Mesh(white(g), m);
      o.position.set(x, y, z); o.castShadow = true;
      root.add(o);
      return o;
    },
    many(g, m, n, each, casts = true) {
      const im = new THREE.InstancedMesh(white(g), m, Math.max(1, n)), o = new THREE.Object3D(), c = new THREE.Color();
      im.count = n; im.castShadow = casts;
      for (let i = 0; i < n; i++) {
        o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); c.setHex(0xffffff);
        each(o, i, c); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, c);
      }
      im.computeBoundingSphere();
      root.add(im);
      return im;
    },
    glow: (c, by = 2.4) => outdoor(new THREE.MeshStandardMaterial({ color: dark ? 0x1a1a1a : c, emissive: c, emissiveIntensity: dark ? by : 0, roughness: 0.5 }), mirror),
  };
  return town;
}
