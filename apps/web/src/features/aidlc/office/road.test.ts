import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { introShot, introStart, project } from "../office-intro";
import { GROUND, KERB, STATION, WIDTH, onRoad } from "./road-plan";
import { ROUTES, SIZE, drive, startTraffic, type Mover } from "./traffic";

const seeded = () => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
/** A vehicle's corners on the ground, its middle and which way it points. */
const lie = (m: Mover) => {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), { l, w } = SIZE[m.kind], p = ROUTES[m.route];
  p.at(m.s + l * 0.3, a, m.side); p.at(m.s - l * 0.3, b, m.side);
  const d = a.clone().sub(b).setY(0).normalize(), c = a.clone().add(b).multiplyScalar(0.5);
  return { c, d, l, w, at: [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, j]) => [c.x + (d.x * i! * l) / 2 + (d.z * j! * w) / 2, c.z + (d.z * i! * l) / 2 - (d.x * j! * w) / 2] as const) };
};
/** Two boxes on the ground apart: some side of one of them has the other wholly beyond it. */
const apart = (a: ReturnType<typeof lie>, b: ReturnType<typeof lie>) => Math.abs(a.c.y - b.c.y) > 3.5 || [a.d, b.d].some((d) => [[d.x, d.z], [d.z, -d.x]].some(([x, z]) => {
  const on = (q: typeof a) => q.at.map(([px, pz]) => px * x! + pz * z!), p = on(a), q = on(b);
  return Math.max(...p) <= Math.min(...q) || Math.max(...q) <= Math.min(...p);
}));

describe("the traffic on Jl. Kapten Tendean", () => {
  it("keeps left: west beside the tower, east on the far side", () => {
    const way = (r: keyof typeof ROUTES) => { const a = new THREE.Vector3(), b = new THREE.Vector3(); ROUTES[r].at(300, a); ROUTES[r].at(310, b); return Math.sign(b.z - a.z); };
    expect([way("sl"), way("sm"), way("sr"), way("west")]).toEqual([-1, -1, -1, -1]);
    expect([way("nl"), way("nm"), way("nr"), way("east"), way("link")]).toEqual([1, 1, 1, 1, 1]);
  });

  it("nobody drives through anybody, the station or a kerb, for three minutes", () => {
    const traffic = startTraffic(seeded()), { all } = traffic, hits: string[] = [], moved = new Map(all.map((m) => [m, 0]));
    const inStation = (m: ReturnType<typeof lie>) => m.c.y < 1 && m.at.some(([x, z]) => x > STATION.x0 && x < STATION.x1 && z > STATION.z0 && z < STATION.z1);
    for (let i = 0; i < 180 * 20; i++) {
      const before = all.map((m) => m.s);
      drive(traffic, 0.05);
      all.forEach((m, k) => { if (m.s > before[k]!) moved.set(m, moved.get(m)! + m.s - before[k]!); });
      if (i % 16) continue;
      const on = all.filter((m) => !m.out).map((m) => ({ m, l: lie(m) }));
      for (const [k, a] of on.entries()) {
        if (inStation(a.l)) hits.push(`${a.m.kind} in the station`);
        if (a.l.c.z < -60 && a.l.c.x < 60 && a.l.c.y < 1 && a.l.at.some(([x]) => x < KERB.s0 || (x > KERB.s1 && x < KERB.n0) || x > KERB.n1)) hits.push(`${a.m.kind} over a kerb on ${a.m.route}`);
        for (const b of on.slice(k + 1)) if (Math.abs(a.l.c.x - b.l.c.x) < 14 && Math.abs(a.l.c.z - b.l.c.z) < 14 && !apart(a.l, b.l)) hits.push(`${i / 20}s ${a.m.route}/${a.m.kind} ${b.m.route}/${b.m.kind} z ${Math.round(a.l.c.z)}`);
      }
    }
    expect([...new Set(hits)].slice(0, 12)).toEqual([]);
    // Nobody is stuck either: everybody has come a long way.
    expect(Math.min(...moved.values())).toBeGreaterThan(500);
    // Three minutes of a hundred odd vehicles is real work: on a busy machine more than the usual five seconds.
  }, 30_000);

  it("comes and goes where the drone does not look", () => {
    const [w, h] = [1440, 900], from = introStart(w, h), v = new THREE.Vector3();
    for (const p of Object.values(ROUTES)) for (const s of [0, p.len]) for (let q = 0; q <= 10; q++) {
      p.at(s, v);
      const shot = introShot(from, q / 10), front = (v.x - shot.pos[0]) * (shot.look[0] - shot.pos[0]) + (v.y + GROUND - shot.pos[1]) * (shot.look[1] - shot.pos[1]) + (v.z - shot.pos[2]) * (shot.look[2] - shot.pos[2]);
      const at = project(shot, [v.x, v.y + GROUND, v.z], w, h);
      expect(front > 0 && at.x > 0 && at.x < w && at.y > 0 && at.y < h).toBe(false);
    }
  });

  it("knows what ground the roads take", () => {
    expect(onRoad(45, -100)).toBe(true); expect(onRoad(62.5, 160)).toBe(true); expect(onRoad(10, 0)).toBe(false);
    expect(onRoad(57.5, -100, WIDTH.ramp / 2)).toBe(true); expect(onRoad(66, 10)).toBe(false);
  });
});
