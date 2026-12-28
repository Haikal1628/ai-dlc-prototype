import * as THREE from "three";
import { CORNERS, READING_LAMP } from "../office-layout";
import type { Kit } from "./outside";
import { BATS, makeBat } from "./props";

/**
 * The corners where idle agents go (PRD §12.12.2, §12.12.7a), from the approved mockups: the upright arcade and the foosball
 * table (kantor-3d-enam/office3d.js), the pantry, table tennis and the reading nook (tower-k3d7). Who uses it
 * is the crew's to say (`Play`); what they use moves with them: the ball, the rods, the stick, the cup under the machine.
 */
export interface Corners { tick(t: number, play: Play): void }
/** What goes on at the corners: seconds since each game began (null: nobody plays), whether someone holds a bat, seconds
 * into filling a cup at the coffee machine. */
export interface Play { arcade: boolean; foos: number | null; pong: number | null; bats: boolean; brew: number | null }
/** One stroke and its return at the table tennis, in seconds: the ball's flight and the players' swings keep to it. */
export const RALLY = 1.1;
/** How far a player's bat has come through, `since` seconds into the game (the mockup's). */
export const swingAt = (since: number, seat: number): number => Math.max(0, Math.cos(2 * Math.PI * ((since / RALLY + (seat ? 0.5 : 0)) % 1))) ** 3;
export interface Small {
  plant(p: THREE.Object3D, x: number, y: number, z: number, k?: number): void;
  mug(p: THREE.Object3D, x: number, y: number, z: number, c?: number): void;
}

export function buildCorners(k: Kit, { plant, mug }: Small): Corners {
  const { s, M, E, rb, put, G, dark } = k;
  const cyl = (a: number, b: number, h: number, n = 16) => new THREE.CylinderGeometry(a, b, h, n);
  const wood = M(0xc8763a, { roughness: 0.5 }), ink = M(0x2a2b30, { roughness: 0.4 }), steel = M(0xc9ccd4, { metalness: 0.6, roughness: 0.3 });

  // The arcade's game: a starfield, rows of blocks and a ship, drawn eight times a second.
  const gameCanvas = document.createElement("canvas");
  gameCanvas.width = 256; gameCanvas.height = 320;
  const x = gameCanvas.getContext("2d", { willReadFrequently: true })!, game = new THREE.CanvasTexture(gameCanvas);
  game.colorSpace = THREE.SRGBColorSpace;
  let drawn = -1;
  const drawGame = (t: number) => {
    const f = Math.floor(t * 8);
    if (f === drawn) return;
    drawn = f;
    x.fillStyle = "#0b0c1e"; x.fillRect(0, 0, 256, 320);
    for (let i = 0; i < 26; i++) { x.fillStyle = i % 3 ? "#3a3f7a" : "#8a90d8"; x.fillRect((i * 97) % 256, (i * 53 + f * (1 + (i % 3))) % 320, 2, 2); }
    const cols = ["#ff5d8f", "#ffd24a", "#5fe08a", "#5fb8ff"];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) {
      if ((r * 6 + c + Math.floor(f / 40)) % 7 === 0) continue;
      x.fillStyle = cols[(r + c) % 4]!; x.fillRect(28 + c * 36 + Math.sin(f / 6) * 10, 40 + r * 30, 22, 14);
    }
    const px = 128 + Math.sin(f / 9) * 80;
    x.fillStyle = "#e8ecff"; x.fillRect(px - 14, 278, 28, 10); x.fillRect(px - 4, 270, 8, 8);
    x.fillStyle = "#fff6a0"; for (let i = 0; i < 3; i++) x.fillRect(px - 1, 262 - ((f * 9 + i * 70) % 200), 3, 9);
    x.font = "bold 16px monospace"; x.fillStyle = "#ffd24a"; x.fillText("SCORE " + String(1200 + ((f * 10) % 9000)).padStart(5, "0"), 10, 22);
    game.needsUpdate = true;
  };

  let stick: THREE.Group, foosBall: THREE.Mesh, cup: THREE.Mesh;
  const bars: THREE.Group[] = [], rest = G(), ball = put(s, new THREE.SphereGeometry(0.024, 12, 8), M(0xff8a3a, { roughness: 0.4 }), 0, 1, 0);
  ball.visible = false;

  // Upright arcade cabinet: stepped side panels with a trim along their edges, marquee, speaker grille, leaning screen,
  // tilted controls (ball-top stick, six buttons), coin door, kick plate.
  {
    const { x: ax, z: az, ry } = CORNERS.arcade, g = G(ax, 0, az, ry);
    const body = M(dark ? 0x2b2350 : 0x3d2f86, { roughness: 0.55 }), blk = M(0x15161c, { roughness: 0.5 }), trim = M(0xff5d8f, { roughness: 0.4 });
    const prof = [[-0.35, 0], [0.33, 0], [0.33, 0.9], [0.44, 0.96], [0.44, 1.02], [0.2, 1.1], [0.06, 1.63], [0.22, 1.67], [0.22, 1.96], [-0.35, 1.96]] as const;
    const side = new THREE.ExtrudeGeometry(new THREE.Shape(prof.map(([u, v]) => new THREE.Vector2(u, v))), { depth: 0.035, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 1 });
    for (const sd of [-1, 1]) {
      const sx = sd * 0.43 + (sd > 0 ? 0.035 : 0);
      put(g, side, body, sx, 0, 0, 0, -Math.PI / 2);
      prof.forEach(([u1, v1], i) => {
        const [u2, v2] = prof[(i + 1) % prof.length]!;
        if (v1 === 0 && v2 === 0) return;
        put(g, rb(0.05, 0.02, Math.hypot(u2 - u1, v2 - v1) + 0.02, 0.006), trim, sx - 0.0175, (v1 + v2) / 2, (u1 + u2) / 2, Math.atan2(-(v2 - v1), u2 - u1));
      });
      for (const [y, c] of [[0.5, 0xffd24a], [0.62, 0x5fb8ff], [0.74, 0xff5d8f]] as const) put(g, rb(0.006, 0.05, 0.5, 0.002), M(c, { roughness: 0.5 }), sx + sd * 0.024 - (sd > 0 ? 0.035 : 0), y, -0.03);
    }
    put(g, rb(0.86, 1.96, 0.04, 0.01), blk, 0, 0.98, -0.33);
    put(g, rb(0.86, 0.04, 0.57, 0.01), blk, 0, 1.94, -0.065);
    put(g, rb(0.84, 0.36, 0.03, 0.01), blk, 0, 0.18, 0.32);
    put(g, rb(0.8, 0.012, 0.03, 0.004), M(0x3a3d48, { metalness: 0.6 }), 0, 0.36, 0.335);
    put(g, rb(0.84, 0.54, 0.03, 0.01), body, 0, 0.63, 0.32);
    const coin = G(0, 0.6, 0.34, 0, g), slot = M(0x14151a);
    put(coin, rb(0.4, 0.38, 0.02, 0.01), M(0x2a2c34, { metalness: 0.7, roughness: 0.35 }), 0, 0, 0);
    for (const dx of [-0.08, 0.08]) {
      put(coin, rb(0.07, 0.11, 0.015, 0.006), slot, dx, 0.07, 0.012);
      put(coin, rb(0.012, 0.05, 0.004, 0.002), E(0xff9a30, 2.2), dx, 0.075, 0.021);
      put(coin, rb(0.06, 0.04, 0.015, 0.006), slot, dx, -0.08, 0.012);
    }
    put(coin, cyl(0.014, 0.014, 0.012, 12), steel, 0.15, -0.12, 0.015, Math.PI / 2);
    const cp = G(0, 1.035, 0.32, 0, g);
    cp.rotation.x = 0.32;
    put(cp, rb(0.86, 0.05, 0.26, 0.012), blk, 0, 0, 0);
    put(cp, new THREE.PlaneGeometry(0.82, 0.22), M(dark ? 0x3b2a7a : 0x4a39a8, { roughness: 0.6 }), 0, 0.026, 0, -Math.PI / 2);
    put(cp, cyl(0.035, 0.035, 0.01), blk, -0.22, 0.03, 0.01);
    stick = G(-0.22, 0.03, 0.01, 0, cp);
    put(stick, cyl(0.008, 0.008, 0.08, 8), steel, 0, 0.04, 0);
    put(stick, new THREE.SphereGeometry(0.03, 16, 12), M(0xe23b3b, { roughness: 0.25 }), 0, 0.085, 0);
    ([[0, -0.04, 0xffd24a], [0.075, -0.05, 0x5fe08a], [0.15, -0.04, 0x5fb8ff], [0, 0.035, 0xff5d8f], [0.075, 0.025, 0xffffff], [0.15, 0.035, 0xff9a30]] as const).forEach(([bx, bz, c]) => {
      put(cp, cyl(0.026, 0.026, 0.012), blk, bx + 0.02, 0.028, bz);
      put(cp, cyl(0.02, 0.022, 0.018), M(c, { roughness: 0.3 }), bx + 0.02, 0.038, bz);
    });
    for (const bx of [-0.06, 0.32]) put(cp, cyl(0.014, 0.014, 0.014, 12), E(0xffffff, 0.8), bx, 0.032, -0.09);
    const bz = G(0, 1.365, 0.13, 0, g);
    bz.rotation.x = -0.245;
    put(bz, rb(0.84, 0.56, 0.02, 0.01), blk, 0, 0, -0.012);
    put(bz, new THREE.PlaneGeometry(0.6, 0.46), new THREE.MeshBasicMaterial({ map: game, toneMapped: false }), 0, 0, 0.002).castShadow = false;
    put(bz, new THREE.PlaneGeometry(0.82, 0.54), M(0xffffff, { roughness: 0.05, transparent: true, opacity: 0.08 }), 0, 0, 0.01).castShadow = false;
    put(g, rb(0.84, 0.1, 0.03, 0.01), blk, 0, 1.69, 0.21);
    for (let i = 0; i < 9; i++) put(g, rb(0.035, 0.012, 0.006, 0.003), M(0x2c2e38), -0.2 + i * 0.05, 1.69, 0.228);
    put(g, rb(0.84, 0.24, 0.05, 0.01), E(dark ? 0xff5d8f : 0xff7aa3, dark ? 1.6 : 1.1), 0, 1.83, 0.2);
    put(g, rb(0.6, 0.07, 0.006, 0.003), blk, 0, 1.835, 0.228);
  }

  // Foosball: a painted field between wooden walls, eight rods in the 1-2-5-3 line-up a side, each with its men, bumpers
  // and a handle on its owner's side, goals, score beads, braced legs.
  {
    const fc = document.createElement("canvas");
    fc.width = 512; fc.height = 280;
    const f = fc.getContext("2d")!;
    for (let i = 0; i < 8; i++) { f.fillStyle = i % 2 ? (dark ? "#2a7a4a" : "#3d9c5e") : dark ? "#2f8552" : "#45a866"; f.fillRect(i * 64, 0, 64, 280); }
    f.strokeStyle = "rgba(255,255,255,.85)"; f.lineWidth = 4;
    f.strokeRect(10, 10, 492, 260); f.beginPath(); f.moveTo(256, 10); f.lineTo(256, 270); f.stroke();
    f.beginPath(); f.arc(256, 140, 42, 0, Math.PI * 2); f.stroke();
    for (const fx of [10, 432]) f.strokeRect(fx, 70, 70, 140);
    const field = new THREE.CanvasTexture(fc);
    field.colorSpace = THREE.SRGBColorSpace;
    const { x: tx, z: tz, ry } = CORNERS.foosball, g = G(tx, 0, tz, ry);
    const oak = M(dark ? 0x6b4428 : 0x8a5a36, { roughness: 0.55 }), rod = M(0xd9dde6, { metalness: 0.85, roughness: 0.22 }), rubber = M(0x111216), grip = M(dark ? 0x3a2416 : 0x5a3a22, { roughness: 0.6 });
    const skin = M(0xf2d2b0, { roughness: 0.6 }), boot = M(0x1d1f26), team = { b: M(0x4a86e0, { roughness: 0.4 }), r: M(0xd2483a, { roughness: 0.4 }) }, bead = M(0xf4efe8, { roughness: 0.4 });
    const L = 1.34, W = 0.74, FY = 0.86;
    put(g, rb(L, 0.06, W, 0.01), M(0x2a2c34, { roughness: 0.5 }), 0, FY - 0.04, 0);
    put(g, new THREE.PlaneGeometry(L - 0.06, W - 0.06), M(0xffffff, { map: field, roughness: 0.85 }), 0, FY - 0.005, 0, -Math.PI / 2);
    for (const sz of [-1, 1]) put(g, rb(L + 0.06, 0.2, 0.04, 0.012), oak, 0, FY + 0.05, sz * (W / 2 + 0.02));
    for (const sx of [-1, 1]) {
      put(g, rb(0.05, 0.2, W + 0.08, 0.012), oak, sx * (L / 2 + 0.02), FY + 0.05, 0);
      put(g, rb(0.012, 0.08, 0.2, 0.004), M(0x0b0c10), sx * (L / 2 - 0.004), FY + 0.03, 0);
      put(g, cyl(0.004, 0.004, 0.3, 6), rod, sx * (L / 2 + 0.02), FY + 0.17, 0, Math.PI / 2);
      for (let i = 0; i < 10; i++) put(g, new THREE.SphereGeometry(0.011, 10, 8), i < 3 ? (sx < 0 ? team.r : team.b) : bead, sx * (L / 2 + 0.02), FY + 0.17, -0.12 + i * 0.024 + (i >= 3 ? 0.03 : 0));
      for (const sz of [-1, 1]) put(g, rb(0.06, 0.03, 0.06, 0.008), oak, sx * (L / 2 - 0.03), FY + 0.005, sz * (W / 2 - 0.03), 0, Math.PI / 4);
    }
    ([["b", 1], ["b", 2], ["r", 3], ["b", 5], ["r", 5], ["b", 3], ["r", 2], ["r", 1]] as const).forEach(([t, n], i) => {
      const side = t === "b" ? 1 : -1, bar = G(-0.57 + i * (1.14 / 7), FY + 0.1, 0, 0, g);
      bars.push(bar);
      put(bar, cyl(0.0085, 0.0085, W + 0.36, 10), rod, 0, 0, side * 0.1, Math.PI / 2);
      for (const sz of [-1, 1]) put(bar, cyl(0.017, 0.017, 0.02, 12), rubber, 0, 0, sz * (W / 2 - 0.03), Math.PI / 2);
      put(bar, cyl(0.022, 0.026, 0.13, 14), grip, 0, 0, side * (W / 2 + 0.2), Math.PI / 2);
      put(bar, cyl(0.027, 0.027, 0.012, 14), rubber, 0, 0, side * (W / 2 + 0.13), Math.PI / 2);
      for (let m = 0; m < n; m++) {
        const man = G(0, 0, n === 1 ? 0 : -(W - 0.16) / 2 + (m * (W - 0.16)) / (n - 1), 0, bar);
        put(man, rb(0.03, 0.07, 0.045, 0.01), team[t], 0, -0.01, 0);
        put(man, new THREE.SphereGeometry(0.019, 12, 10), skin, 0, 0.045, 0);
        put(man, rb(0.024, 0.06, 0.03, 0.008), boot, 0, -0.065, 0);
      }
    });
    foosBall = put(g, new THREE.SphereGeometry(0.017, 14, 10), M(0xffffff, { roughness: 0.3 }), 0.04, FY + 0.012, 0.05);
    for (const lx of [-0.56, 0.56]) for (const lz of [-0.28, 0.28]) {
      put(g, rb(0.08, FY - 0.07, 0.08, 0.012), oak, lx, (FY - 0.07) / 2 + 0.03, lz);
      put(g, cyl(0.035, 0.04, 0.03, 14), rubber, lx, 0.015, lz);
    }
    for (const lz of [-0.28, 0.28]) put(g, rb(1.1, 0.05, 0.05, 0.01), oak, 0, 0.18, lz);
  }

  // The pantry along the back wall: a counter with a sink and the coffee machine, a cup shelf, the fridge, and a bar with stools.
  {
    const z = -4.66, white = M(0xf4efe8, { roughness: 0.6 }), door = M(0xe6dfd4, { roughness: 0.6 }), grey = M(0x9aa0aa, { metalness: 0.45, roughness: 0.35 });
    put(s, rb(2.7, 0.92, 0.64, 0.03), white, 13.65, 0.46, z);
    put(s, rb(2.76, 0.05, 0.7, 0.02), wood, 13.65, 0.945, z);
    for (let i = 0; i < 4; i++) {
      put(s, rb(0.63, 0.78, 0.02, 0.01), door, 12.62 + i * 0.68, 0.47, -4.33);
      put(s, rb(0.16, 0.02, 0.02, 0.008), ink, 12.62 + i * 0.68, 0.78, -4.31);
    }
    put(s, rb(0.5, 0.02, 0.38, 0.02), steel, 12.75, 0.975, z);
    put(s, rb(0.42, 0.03, 0.3, 0.02), M(0x8d929b, { roughness: 0.3, metalness: 0.5 }), 12.75, 0.982, z);
    put(s, cyl(0.016, 0.016, 0.3, 10), steel, 12.75, 1.12, -4.88);
    put(s, rb(0.03, 0.03, 0.17, 0.01), steel, 12.75, 1.27, -4.81);
    put(s, rb(0.42, 0.52, 0.38, 0.04), ink, 14.3, 1.23, -4.7);
    put(s, rb(0.3, 0.12, 0.05, 0.02), grey, 14.3, 1.3, -4.49);
    put(s, rb(0.26, 0.02, 0.14, 0.008), grey, 14.3, 0.98, -4.54);
    put(s, new THREE.SphereGeometry(0.025, 10, 8), E(0xff6a3a, 3), 14.46, 1.4, -4.51);
    cup = put(s, cyl(0.045, 0.04, 0.1, 18), M(0xf4f1ec, { roughness: 0.5 }), 14.3, 1.04, -4.54);
    put(s, rb(1.3, 0.04, 0.26, 0.01), wood, 13.45, 1.72, -4.86);
    [0xf4f1ec, 0xe8573f, 0x4a7fd4, 0xf2c14e, 0x5fae5a, 0xf4f1ec].forEach((c, i) => mug(s, 12.95 + i * 0.2, 1.74, -4.86, c));
    mug(s, 13.55, 0.97, -4.54, 0xe8573f); mug(s, 13.72, 0.97, -4.6, 0x4a7fd4);
    put(s, rb(0.68, 1.8, 0.64, 0.04), M(dark ? 0xc9ced6 : 0xeef0f3, { roughness: 0.35, metalness: 0.2 }), 15.42, 0.9, z);
    put(s, rb(0.66, 0.012, 0.012, 0.004), ink, 15.42, 1.18, -4.33);
    for (const [y, h] of [[1.45, 0.4], [0.75, 0.3]] as const) put(s, rb(0.03, h, 0.03, 0.01), ink, 15.16, y, -4.31);
    put(s, rb(2.4, 0.05, 0.4, 0.02), wood, 13.8, 1.05, -2.75);
    for (const lx of [12.75, 14.85]) put(s, rb(0.06, 1.03, 0.3, 0.01), ink, lx, 0.52, -2.75);
    const seat = M(dark ? 0xd06a3a : 0xe8794a, { roughness: 0.6 });
    for (const lx of [13, 13.8, 14.6]) {
      put(s, cyl(0.17, 0.16, 0.06, 24), seat, lx, 0.76, -2.2);
      put(s, cyl(0.025, 0.025, 0.72, 10), steel, lx, 0.37, -2.2);
      put(s, cyl(0.18, 0.18, 0.03, 24), ink, lx, 0.015, -2.2);
      put(s, new THREE.TorusGeometry(0.13, 0.012, 8, 24), steel, lx, 0.3, -2.2, Math.PI / 2);
    }
  }
  // Table tennis: a blue top with white lines, the net, two bats and a ball at rest.
  {
    const { x: tx, z: tz } = CORNERS.pingpong, g = G(tx, 0, tz), line = M(0xf4f5f7, { roughness: 0.6 });
    put(g, rb(2.2, 0.05, 1.2, 0.01), M(dark ? 0x1f5a8a : 0x2f72b8, { roughness: 0.55 }), 0, 0.74, 0);
    for (const z of [-0.59, 0.59]) put(g, rb(2.2, 0.006, 0.02, 0.002), line, 0, 0.767, z);
    for (const lx of [-1.09, 1.09]) put(g, rb(0.02, 0.006, 1.2, 0.002), line, lx, 0.767, 0);
    put(g, rb(2.2, 0.006, 0.012, 0.002), line, 0, 0.767, 0);
    put(g, rb(0.012, 0.13, 1.3, 0.004), M(0xf4f5f7, { roughness: 0.9, transparent: true, opacity: 0.75 }), 0, 0.83, 0);
    for (const z of [-0.65, 0.65]) put(g, rb(0.03, 0.16, 0.03, 0.01), ink, 0, 0.82, z);
    for (const lx of [-0.9, 0.9]) for (const z of [-0.45, 0.45]) put(g, rb(0.06, 0.7, 0.06, 0.01), ink, lx, 0.35, z);
    put(g, rb(1.9, 0.05, 0.05, 0.01), ink, 0, 0.25, 0);
    // Put down between games, in a player's hand during one.
    rest.position.set(tx, 0, tz);
    ([[-0.35, 0.3, 0.4], [0.45, -0.28, -0.3]] as const).forEach(([bx, bz, ry], i) => {
      const bat = makeBat(k, BATS[i]!, rest);
      bat.position.set(bx, 0.775, bz); bat.rotation.set(-Math.PI / 2, 0, ry);
    });
    put(rest, new THREE.SphereGeometry(0.022, 12, 8), M(0xff8a3a, { roughness: 0.4 }), 0.1, 0.79, 0.35);
  }

  // The reading nook: a low bookshelf along the curved front, an armchair turned to the room, a floor lamp.
  {
    const c = CORNERS.reading, g = G(c.x, 0, c.z, c.ry);
    for (const y of [0.04, 0.43, 0.84]) put(g, rb(1.3, 0.05, 0.32, 0.01), wood, 0, y, 0);
    for (const sx of [-0.63, 0.63]) put(g, rb(0.04, 0.86, 0.32, 0.01), wood, sx, 0.43, 0);
    put(g, rb(1.3, 0.84, 0.02, 0.005), M(0xe9e3da, { roughness: 0.6 }), 0, 0.43, 0.15);
    const books = [0xe8573f, 0x4a7fd4, 0xf2c14e, 0x5fae5a, 0x8a7cf2, 0xf4f1ec, 0x2fa3a3, 0xe86fa8].map((b) => M(b, { roughness: 0.7 }));
    for (const y of [0.07, 0.46]) {
      let at = -0.58, i = Math.round(y * 10);
      while (at < 0.5) {
        const w = 0.045 + ((i * 7) % 4) * 0.012, h = 0.26 + ((i * 5) % 5) * 0.02;
        put(g, rb(w, h, 0.22, 0.004), books[i % books.length]!, at + w / 2, y + h / 2, -0.02);
        at += w + 0.008; i++;
      }
    }
    put(g, rb(0.32, 0.05, 0.22, 0.01), books[1]!, 0.38, 0.89, -0.02);
    put(g, rb(0.3, 0.05, 0.21, 0.01), books[2]!, 0.37, 0.94, -0.02);
    plant(g, -0.38, 0.86, 0, 0.55);
    const seat = c.spots[0], a = G(seat.x, 0, seat.z, seat.ry), soft = M(dark ? 0x56658a : 0x6a86b8, { roughness: 0.85 }), firm = M(dark ? 0x4a5878 : 0x5a76a8, { roughness: 0.85 });
    put(a, rb(0.78, 0.2, 0.7, 0.06), firm, 0, 0.3, 0.05);
    put(a, rb(0.6, 0.1, 0.56, 0.05), soft, 0, 0.44, 0);
    put(a, rb(0.78, 0.56, 0.16, 0.06), firm, 0, 0.66, 0.36);
    put(a, rb(0.62, 0.4, 0.08, 0.04), soft, 0, 0.7, 0.27);
    for (const sd of [-1, 1]) put(a, rb(0.14, 0.26, 0.7, 0.05), firm, sd * 0.39, 0.5, 0.05);
    for (const lx of [-0.32, 0.32]) for (const lz of [-0.25, 0.36]) put(a, rb(0.05, 0.2, 0.05, 0.01), wood, lx, 0.1, lz);
    const l = G(READING_LAMP.x, 0, READING_LAMP.z);
    put(l, cyl(0.16, 0.18, 0.03, 24), ink, 0, 0.015, 0);
    put(l, cyl(0.014, 0.014, 1.5, 8), ink, 0, 0.77, 0);
    put(l, new THREE.CylinderGeometry(0.13, 0.2, 0.24, 24, 1, true), dark ? E(0xffe2b0, 1.2) : M(0xf4efe2, { side: THREE.DoubleSide }), 0, 1.55, 0);
    put(l, new THREE.SphereGeometry(0.05, 10, 8), E(0xffe0a0, 2), 0, 1.5, 0);
  }

  /** The ball across the net and back, once a RALLY: down to the far half, up again to the other bat (the mockup's arc). */
  const fly = (since: number) => {
    const { x: tx, z: tz } = CORNERS.pingpong, u = (since / RALLY) % 1, n = u < 0.5 ? 1 : -1, i = (u % 0.5) / 0.5;
    const from = tx - 1.25 * n, to = tx + 1.25 * n, bounce = tx + 0.6 * n, c = i < 0.68 ? i / 0.68 : (i - 0.68) / 0.32;
    const [bx, by] = i < 0.68 ? [from + (bounce - from) * c, 1.05 - 0.265 * c + 0.28 * Math.sin(Math.PI * c)] : [bounce + (to - bounce) * c, 0.785 + 0.295 * c + 0.2 * Math.sin(Math.PI * c)];
    ball.position.set(bx, by, tz + 0.18 * Math.sin(since * 2.3) * n);
  };
  const tick = (t: number, p: Play) => {
    drawGame(t);
    stick.rotation.set(p.arcade ? 0.2 * Math.sin(t * 5.3) : 0, 0, p.arcade ? 0.3 * Math.sin(t * 3.7) : 0);
    cup.visible = p.brew !== null && p.brew > 0.6;
    rest.visible = !p.bats;
    ball.visible = p.pong !== null;
    if (p.pong !== null) fly(p.pong);
    if (p.foos === null) return;
    // Each rod is turned and slid by its player, now and then with a flick; the ball goes from one to the next.
    const f = p.foos;
    bars.forEach((b, i) => { b.rotation.z = 0.35 * Math.sin(f * (4.1 + (i % 3)) + i * 2) + 1.1 * Math.max(0, Math.sin(f * 2.2 + i * 1.7)) ** 12; b.position.z = 0.035 * Math.sin(f * 2.7 + i * 1.3); });
    foosBall.position.x = 0.55 * Math.sin(f * 1.9) * Math.cos(f * 0.7); foosBall.position.z = 0.26 * Math.sin(f * 2.6 + 0.4);
  };
  tick(0, { arcade: false, foos: null, pong: null, bats: false, brew: null });
  return { tick };
}
