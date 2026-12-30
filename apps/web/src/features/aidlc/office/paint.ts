import * as THREE from "three";

/**
 * The office's surfaces, drawn point by point in code (nothing is downloaded): a sheet holds a colour, a height and a
 * roughness for every point, and gives the maps a material wears. Plain arrays, not a canvas: reading a canvas back stalls the
 * page. Every sheet repeats without a seam, so `at` wraps round.
 */
export const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
export type Tone = readonly [r: number, g: number, b: number];
export const tone = (hex: number): Tone => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
/** The same colour, lighter (over 1) or darker. */
export const shade = ([r, g, b]: Tone, k: number): Tone => [r * k, g * k, b * k];

/** Soft noise from 0 to 1 over `w` by `h` points that repeats, its largest blots `cells` to a side, finer ones over them. */
export function cloud(w: number, h: number, cells: number, seed: number, layers = 4, tall = cells): Float32Array {
  const out = new Float32Array(w * h), rnd = seeded(seed * 7919 + 1);
  let most = 0;
  for (let l = 0, cx = cells, cy = tall, k = 1; l < layers && cx <= w && cy <= h; l++, cx *= 2, cy *= 2, k *= 0.5) {
    const dots = Float32Array.from({ length: cx * cy }, rnd), col = new Int32Array(w * 2), part = new Float32Array(w);
    for (let x = 0; x < w; x++) { const u = (x * cx) / w, i = Math.floor(u), f = u - i; col[x * 2] = i; col[x * 2 + 1] = (i + 1) % cx; part[x] = f * f * (3 - 2 * f); }
    for (let y = 0; y < h; y++) {
      const v = (y * cy) / h, j = Math.floor(v), g = v - j, t = g * g * (3 - 2 * g), a = j * cx, b = ((j + 1) % cy) * cx;
      for (let x = 0; x < w; x++) {
        const p = col[x * 2]!, q = col[x * 2 + 1]!, f = part[x]!, up = dots[a + p]! + (dots[a + q]! - dots[a + p]!) * f, down = dots[b + p]! + (dots[b + q]! - dots[b + p]!) * f;
        out[y * w + x]! += (up + (down - up) * t) * k;
      }
    }
    most += k;
  }
  for (let i = 0; i < out.length; i++) out[i]! /= most;
  return out;
}

const kept = new Map<string, Record<string, THREE.DataTexture>>();
/**
 * Pictures by name, drawn the first time and kept for the next office: drawing them is most of the wait. Each caller gets
 * textures of its own over the same points, to lay out and give back as it likes.
 */
export function once<K extends string>(name: string, draw: () => Record<K, THREE.DataTexture>): Record<K, THREE.DataTexture> {
  const had = (kept.get(name) as Record<K, THREE.DataTexture> | undefined) ?? draw();
  kept.set(name, had);
  return Object.fromEntries(Object.entries<THREE.DataTexture>(had).map(([k, t]) => { const own = t.clone(); own.needsUpdate = true; return [k, own]; })) as Record<K, THREE.DataTexture>;
}

export class Sheet {
  readonly px: Uint8ClampedArray;
  readonly high: Float32Array;
  readonly rough: Uint8ClampedArray;
  constructor(readonly w: number, readonly h: number, base: Tone, rough = 0.85) {
    this.px = new Uint8ClampedArray(w * h * 4);
    this.high = new Float32Array(w * h);
    this.rough = new Uint8ClampedArray(w * h).fill(rough * 255);
    for (let i = 0; i < w * h; i++) { this.px[i * 4] = base[0]; this.px[i * 4 + 1] = base[1]; this.px[i * 4 + 2] = base[2]; this.px[i * 4 + 3] = 255; }
  }
  /** A filled box from (x, y), y upwards; `high` and `rough` where given. Past an edge it comes in at the other side. */
  box(x: number, y: number, w: number, h: number, c: Tone | null, high?: number, rough?: number): this {
    const x0 = Math.round(x), y0 = Math.round(y), x1 = Math.round(x + w), y1 = Math.round(y + h);
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
      const at = (((j % this.h) + this.h) % this.h) * this.w + (((i % this.w) + this.w) % this.w);
      if (c) { this.px[at * 4] = c[0]; this.px[at * 4 + 1] = c[1]; this.px[at * 4 + 2] = c[2]; }
      if (high !== undefined) this.high[at] = high;
      if (rough !== undefined) this.rough[at] = rough * 255;
    }
    return this;
  }
  /** Every point by itself: `f` gets where it is and gives how much lighter or darker (1 stays), and may set height and roughness. */
  each(f: (i: number, x: number, y: number) => number): this {
    for (let y = 0, i = 0; y < this.h; y++) for (let x = 0; x < this.w; x++, i++) {
      const k = f(i, x, y);
      if (k === 1) continue;
      this.px[i * 4]! *= k; this.px[i * 4 + 1]! *= k; this.px[i * 4 + 2]! *= k;
    }
    return this;
  }
  /** Dirt and wear: blots of light and dark, `by` how strong. */
  worn(by: number, cells = 4, seed = 1, layers = 5): this {
    const n = cloud(this.w, this.h, cells, seed, layers);
    return this.each((i) => 1 + (n[i]! - 0.5) * 2 * by);
  }
  private texture(data: Uint8Array, srgb: boolean): THREE.DataTexture {
    const t = new THREE.DataTexture(data as Uint8Array<ArrayBuffer>, this.w, this.h, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  }
  map(): THREE.DataTexture { return this.texture(new Uint8Array(this.px.buffer), true); }
  /** Which way each point leans, from the heights (`deep`: how steep a step of 1 is). */
  normal(deep: number): THREE.DataTexture {
    const { w, h, high } = this, out = new Uint8Array(w * h * 4);
    for (let y = 0, i = 0; y < h; y++) {
      const up = ((y + 1) % h) * w, down = ((y + h - 1) % h) * w;
      for (let x = 0; x < w; x++, i++) {
        const dx = (high[y * w + ((x + w - 1) % w)]! - high[y * w + ((x + 1) % w)]!) * deep, dy = (high[down + x]! - high[up + x]!) * deep, n = 127.5 / Math.sqrt(dx * dx + dy * dy + 1);
        out[i * 4] = 127.5 + dx * n; out[i * 4 + 1] = 127.5 + dy * n; out[i * 4 + 2] = 127.5 + n; out[i * 4 + 3] = 255;
      }
    }
    return this.texture(out, false);
  }
  /** Roughness in green and, where `metal` says so, metal in blue: one picture for both maps. */
  gloss(metal?: (i: number) => number): THREE.DataTexture {
    const out = new Uint8Array(this.w * this.h * 4);
    for (let i = 0; i < this.rough.length; i++) { out[i * 4 + 1] = this.rough[i]!; out[i * 4 + 2] = metal ? metal(i) * 255 : 0; out[i * 4 + 3] = 255; }
    return this.texture(out, false);
  }
}
