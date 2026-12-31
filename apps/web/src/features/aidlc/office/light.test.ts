import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { MOODS } from "../office-mood";
import { LOOKS, makeLight, type Lit } from "./light";
import { buildSky } from "./sky";

const lit = (): Lit => {
  const s = new THREE.Scene(), lamp = new THREE.PointLight(); lamp.userData.lamp = 2;
  return { s, renderer: { toneMappingExposure: 0 } as THREE.WebGLRenderer, soft: new THREE.HemisphereLight(), key: new THREE.DirectionalLight(), sky: buildSky({ s, dark: false }), lamps: [lamp] };
};
const seen = (it: Lit) => ({ sun: it.key.color.getHex(), bright: it.key.intensity, from: it.key.position.clone().normalize().toArray().map((n) => +n.toFixed(3)), air: (it.s.background as THREE.Color).getHex(), lamp: it.lamps[0]!.intensity, exposure: it.renderer.toneMappingExposure });
/** As a frame at a time brings it there; how many frames it took. */
const run = (l: ReturnType<typeof makeLight>, dt = 0.1) => { let n = 0; while (l.tick(dt)) n++; return n; };

describe("the light of the day", () => {
  it("goes over from one to the next in steps and ends exactly there", () => {
    for (const a of MOODS) for (const b of MOODS) if (a !== b) {
      const it1 = lit(), it2 = lit(), l = makeLight(it1, a); makeLight(it2, b);
      const before = seen(it1); l.to(b); l.tick(1.5);
      expect(seen(it1)).not.toEqual(before); expect(seen(it1)).not.toEqual(seen(it2));
      expect(run(l)).toBeGreaterThan(5);
      expect(seen(it1), `${a} to ${b}`).toEqual(seen(it2));
      expect(l.tick(0.1)).toBe(false);
    }
  });
  it("turned round midway it goes on from where it is, without a jump", () => {
    const it1 = lit(), l = makeLight(it1, "day"); l.to("evening"); l.tick(1.5);
    const mid = it1.key.intensity; l.to("day"); l.tick(0.001);
    expect(it1.key.intensity).toBeCloseTo(mid, 2);
  });
  it("the same one again changes nothing", () => { const l = makeLight(lit(), "day"); l.to("day"); expect(l.tick(0.1)).toBe(false); });
  it("the sun rises and sets on different sides, lower than at noon, and the moon is brighter than the old night's light", () => {
    const high = (m: keyof typeof LOOKS) => { const [x, y, z] = LOOKS[m].from; return y / Math.hypot(x, y, z); }, side = (m: keyof typeof LOOKS) => LOOKS[m].from[0] - LOOKS[m].from[2];
    expect(Math.max(high("morning"), high("evening"))).toBeLessThan(high("day"));
    expect(side("morning")).toBeLessThan(0); expect(side("evening")).toBeGreaterThan(0);
    expect(LOOKS.night.bright).toBeGreaterThan(0.45);
  });
});
