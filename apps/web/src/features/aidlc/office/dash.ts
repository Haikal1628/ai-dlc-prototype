import * as THREE from "three";
import { DASH } from "../office-camera";
import type { Dash } from "../office-dash";
import type { Kit } from "./outside";

/**
 * The wall screen (PRD §12.12.7a "Dashboard dinding"), drawn on a canvas from `Dash`'s words (office-dash.ts) in the
 * page's own colours and font, read from the design tokens on <html> (the theme's class is there), so it matches Home in
 * light and dark. Redrawn only when the words change.
 */
export interface WallScreen { mesh: THREE.Mesh; draw(d: Dash): void }

const W = 1280, H = 620;

export function buildDash(k: Kit): WallScreen {
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  // A CPU canvas: drawn a few times a run and copied into a texture anyway. A GPU-rastered 2D canvas next to the scene's
  // WebGL stalled the page after its first draw under software WebGL (headless Chromium, SwiftShader).
  const x = c.getContext("2d", { willReadFrequently: true })!;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  k.put(k.s, k.rb(3.3, 1.66, 0.07, 0.03), k.M(0x16171c, { roughness: 0.35 }), DASH.x, DASH.y, DASH.z - 0.04);
  k.put(k.s, k.rb(0.5, 0.04, 0.06, 0.01), k.M(0x16171c), DASH.x, DASH.y - 0.85, DASH.z - 0.035);
  const mesh = k.put(k.s, new THREE.PlaneGeometry(DASH.w, DASH.h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }), DASH.x, DASH.y, DASH.z);
  mesh.castShadow = mesh.receiveShadow = false;
  let last = "";
  return {
    mesh,
    draw(d) {
      const css = getComputedStyle(document.documentElement);
      const v = (n: string) => css.getPropertyValue(n).trim();
      const C = { bg: v("--sheet"), card: v("--card"), tray: v("--tray"), fg: v("--fg"), fg3: v("--fg-3"), ok: v("--healthy-ink"), warn: v("--degraded-ink"), line: v("--line") };
      const font = getComputedStyle(document.body).fontFamily;
      const key = JSON.stringify([d, C, font]);
      if (key === last) return;
      last = key;
      const f = (weight: number, size: number) => { x.font = `${weight} ${size}px ${font}`; };
      const box = (bx: number, by: number, bw: number, bh: number, r: number, fill: string) => { x.fillStyle = fill; x.beginPath(); x.roundRect(bx, by, bw, bh, r); x.fill(); };
      const fit = (s: string, max: number, weight: number, size: number) => { let n = size; f(weight, n); while (x.measureText(s).width > max && n > 12) f(weight, --n); };
      x.fillStyle = C.bg; x.fillRect(0, 0, W, H); x.textBaseline = "top";
      f(600, 40); x.fillStyle = C.fg; x.fillText(d.title, 48, 36);
      const tw = x.measureText(d.title).width;
      f(500, 22); x.fillStyle = C.fg3; x.fillText(d.sub, 48 + tw + 24, 50);
      if (d.tiles.length) {
        d.tiles.forEach((tile, i) => {
          const bx = 48 + i * 300;
          box(bx, 110, 280, 170, 24, C.card);
          fit(tile.label, 228, 500, 22); x.fillStyle = C.fg3; x.fillText(tile.label, bx + 26, 132);
          f(400, 60); x.fillStyle = i === 0 ? C.ok : i === 1 && tile.value !== "0" ? C.warn : C.fg; x.fillText(tile.value, bx + 26, 176);
          if (tile.of) { const vw = x.measureText(tile.value).width; f(500, 20); x.fillStyle = C.fg3; x.fillText(tile.of, bx + 36 + vw, 212); }
          if (tile.part !== undefined) { box(bx + 26, 252, 228, 8, 4, C.tray); box(bx + 26, 252, Math.max(8, 228 * tile.part), 8, 4, C.fg); }
        });
      } else if (d.note) {
        box(48, 110, 1184, 170, 24, C.card);
        f(500, 24); x.fillStyle = C.fg3; x.fillText(d.note, 76, 180);
      }
      box(48, 304, 1184, 280, 24, C.card);
      fit(d.request, 760, 600, 26); x.fillStyle = C.fg; x.fillText(d.request, 76, 330);
      f(500, 20); x.fillStyle = C.fg3; x.fillText(d.project, 76, 366);
      f(500, 20); const cw = x.measureText(d.cost.text).width;
      x.fillStyle = d.cost.over ? C.warn : C.fg3; x.fillText(d.cost.text, 1204 - cw, 330);
      if (d.cost.over) {
        // The warning sign beside an over-cap cost (v2 mockup): a triangle with an exclamation mark.
        const ix = 1204 - cw - 30, iy = 330;
        x.strokeStyle = C.warn; x.lineWidth = 2.6; x.lineJoin = "round";
        x.beginPath(); x.moveTo(ix + 10, iy); x.lineTo(ix + 21, iy + 19); x.lineTo(ix - 1, iy + 19); x.closePath(); x.stroke();
        x.fillRect(ix + 9, iy + 6, 2.4, 7); x.fillRect(ix + 9, iy + 15, 2.4, 2.4);
      }
      d.steps.forEach((s, i) => {
        const bx = 76 + i * 190, by = 430, done = d.step !== null && i < d.step, now = d.step === i;
        box(bx, by, 176, 64, 18, now ? C.fg : C.tray);
        // A done step carries a small tick drawn as two strokes (no glyph that a font may lack).
        let tx = bx + 13;
        if (done) {
          x.strokeStyle = C.ok; x.lineWidth = 3; x.lineCap = "round";
          x.beginPath(); x.moveTo(bx + 14, by + 33); x.lineTo(bx + 19, by + 38); x.lineTo(bx + 28, by + 27); x.stroke();
          tx = bx + 36;
        }
        fit(s, bx + 164 - tx, now ? 600 : 500, 18);
        x.fillStyle = now ? C.card : done ? C.fg : C.fg3; x.fillText(s, tx, by + 22);
      });
      f(500, 20); x.fillStyle = d.step === null ? C.warn : C.fg3; x.fillText(d.line, 76, 520);
      tex.needsUpdate = true;
    },
  };
}
