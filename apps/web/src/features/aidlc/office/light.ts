import * as THREE from "three";
import { TOWER } from "../office-layout";
import type { Mood } from "../office-mood";
import type { Sky } from "./sky";

/**
 * What each time of day looks like (PRD §12.12.7a): the sun low and warm from one side in the morning, high and white by day,
 * orange from the other side in the evening, and at night a bright moon. Every number can be passed through on the way from one
 * to the next, so the light changes while the office stands. What only the night has (lit windows, lamps, their pools of light)
 * is built with the scene: between night and the rest it is made anew (office-view.tsx).
 */
interface Look {
  exposure: number; /** The room's reflections. */ reflect: number;
  above: number; below: number; soft: number;
  /** The sun or the moon: its colour, how bright, and where it stands. */
  sun: number; bright: number; from: readonly [number, number, number];
  air: number; haze: number; cloud: number; glow: number; glowing: number;
  /** Outside, the light from the sky and back from the ground (sky.ts), as red, green, blue. */
  sky: readonly [number, number, number]; ground: readonly [number, number, number];
  /** How bright the room's lamps are. */
  lamps: number;
}
export const LOOKS: Record<Mood, Look> = {
  morning: { exposure: 1.12, reflect: 0.28, above: 0xffe2bd, below: 0x80583e, soft: 0.5, sun: 0xffbe62, bright: 2.9, from: [8, 7, 15], air: 0xd6e9ea, haze: 0.0012, cloud: 0xffffff, glow: 0xffeccf, glowing: 0.55, sky: [0.14, 0.16, 0.19], ground: [0.17, 0.125, 0.08], lamps: 1 },
  day: { exposure: 1.15, reflect: 0.35, above: 0xffe8cc, below: 0x7a4a3a, soft: 0.6, sun: 0xffe0b8, bright: 2.4, from: [10, 16, 12], air: 0xa9def5, haze: 0.00085, cloud: 0xffffff, glow: 0xdff1fb, glowing: 0.55, sky: [0.13, 0.17, 0.22], ground: [0.16, 0.13, 0.1], lamps: 1 },
  evening: { exposure: 1.06, reflect: 0.24, above: 0xffb487, below: 0x6a3d52, soft: 0.5, sun: 0xff8436, bright: 3.1, from: [16, 7, 4], air: 0xf4ab78, haze: 0.0014, cloud: 0xffd6b8, glow: 0xf79a66, glowing: 0.5, sky: [0.19, 0.115, 0.14], ground: [0.17, 0.09, 0.08], lamps: 1.8 },
  night: { exposure: 1.06, reflect: 0.2, above: 0x98a8ee, below: 0x2a2442, soft: 0.6, sun: 0xc4d6ff, bright: 2, from: [9, 13, 13], air: 0x33407a, haze: 0.0007, cloud: 0x8f9ad0, glow: 0x4a558f, glowing: 0.4, sky: [0.115, 0.145, 0.28], ground: [0.075, 0.075, 0.125], lamps: 2.2 },
};
/** Whether the windows and the lamps are lit, which is how the scene is built. */
export const isNight = (m: Mood): boolean => m === "night";
/** Seconds the light takes from one to the next. */
const TURN = 3;

/** Everything the light is made of. */
export interface Lit { s: THREE.Scene; renderer: THREE.WebGLRenderer; soft: THREE.HemisphereLight; key: THREE.DirectionalLight; sky: Sky; lamps: readonly THREE.PointLight[] }

export function makeLight(it: Lit, mood: Mood): { to(m: Mood): void; /** Moves the light on; true while it is changing. */ tick(dt: number): boolean } {
  const { s, renderer, soft, key, sky, lamps } = it, ca = new THREE.Color(), cb = new THREE.Color(), va = new THREE.Vector3(), vb = new THREE.Vector3();
  let from = LOOKS[mood], to = from, u = 1;
  /** The look shown now, `u` of the way: kept as numbers, so a change that starts midway goes on from there. */
  const between = (): Look => {
    const k = u * u * (3 - 2 * u), mix = (a: number, b: number) => a + (b - a) * k, colour = (a: number, b: number) => ca.setHex(a).lerp(cb.setHex(b), k).getHex();
    const three = (a: readonly number[], b: readonly number[]) => [mix(a[0]!, b[0]!), mix(a[1]!, b[1]!), mix(a[2]!, b[2]!)] as const;
    const way = va.set(...from.from).normalize().lerp(vb.set(...to.from).normalize(), k).normalize();
    return {
      exposure: mix(from.exposure, to.exposure), reflect: mix(from.reflect, to.reflect), above: colour(from.above, to.above), below: colour(from.below, to.below), soft: mix(from.soft, to.soft),
      sun: colour(from.sun, to.sun), bright: mix(from.bright, to.bright), from: [way.x, way.y, way.z], air: colour(from.air, to.air), haze: mix(from.haze, to.haze),
      cloud: colour(from.cloud, to.cloud), glow: colour(from.glow, to.glow), glowing: mix(from.glowing, to.glowing), sky: three(from.sky, to.sky), ground: three(from.ground, to.ground), lamps: mix(from.lamps, to.lamps),
    };
  };
  const put = () => {
    const l = between();
    renderer.toneMappingExposure = l.exposure; s.environmentIntensity = l.reflect;
    soft.color.setHex(l.above); soft.groundColor.setHex(l.below); soft.intensity = l.soft;
    key.color.setHex(l.sun); key.intensity = l.bright; key.position.copy(key.target.position).addScaledVector(va.set(...l.from), 22);
    sky.shade.position.set(-20, TOWER.street, 20).addScaledVector(va, 340); sky.shade.shadow.needsUpdate = true;
    sky.look(l);
    for (const p of lamps) p.intensity = (p.userData.lamp as number) * l.lamps;
  };
  put();
  return {
    to(m) { if (LOOKS[m] === to) return; from = between(); to = LOOKS[m]; u = 0; },
    tick(dt) { if (u >= 1) return false; u = Math.min(1, u + dt / TURN); put(); return true; },
  };
}
