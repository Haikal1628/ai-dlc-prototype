import * as THREE from "three";

/**
 * The few pictures the city wears (walls of windows, the far roofs), drawn in code in flat colours: no grain, no dirt, no
 * shading, that is the light's. Plain arrays, not a canvas: reading a canvas back stalls the page. A sheet repeats without a seam.
 */
export const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
type Tone = readonly [r: number, g: number, b: number];
const tone = (hex: number): Tone => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];

const kept = new Map<string, Record<string, THREE.DataTexture>>();
/**
 * Pictures by name, drawn the first time and kept for the next office. Each caller gets textures of its own over the same
 * points, to lay out and give back as it likes.
 */
export function once<K extends string>(name: string, draw: () => Record<K, THREE.DataTexture>): Record<K, THREE.DataTexture> {
  const had = (kept.get(name) as Record<K, THREE.DataTexture> | undefined) ?? draw();
  kept.set(name, had);
  return Object.fromEntries(Object.entries<THREE.DataTexture>(had).map(([k, t]) => { const own = t.clone(); own.needsUpdate = true; return [k, own]; })) as Record<K, THREE.DataTexture>;
}

export class Sheet {
  private readonly px: Uint8Array<ArrayBuffer>;
  constructor(readonly w: number, readonly h: number, base: number) {
    this.px = new Uint8Array(w * h * 4);
    this.box(0, 0, w, h, base);
  }
  /** A filled box from (x, y), y upwards, its corners round by `r`. Past an edge it comes in at the other side. */
  box(x: number, y: number, w: number, h: number, c: number, r = 0): this {
    const [R, G, B] = tone(c), x0 = Math.round(x), y0 = Math.round(y), x1 = Math.round(x + w), y1 = Math.round(y + h);
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
      if (r) { const u = Math.max(x0 + r - i - 0.5, i + 0.5 - x1 + r, 0), v = Math.max(y0 + r - j - 0.5, j + 0.5 - y1 + r, 0); if (u * u + v * v > r * r) continue; }
      const at = ((((j % this.h) + this.h) % this.h) * this.w + (((i % this.w) + this.w) % this.w)) * 4;
      this.px[at] = R; this.px[at + 1] = G; this.px[at + 2] = B; this.px[at + 3] = 255;
    }
    return this;
  }
  map(): THREE.DataTexture {
    const t = new THREE.DataTexture(this.px, this.w, this.h, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
    return t;
  }
}
