import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { askQuestion, gateTimeout, qaResult, triaged, intakeDone, newRun, type RunState } from "@starterkit/shared/aidlc/run";
import { DESKS, TABLE, TABLE_ANGLE, tableSeat } from "../office-layout";
import { FULL, M, atCi, atG1, atQa, building, designing, green, merged, tell, verified, type Hand } from "../office-story.test-util";
import { OFFICE_WHO, restScene, type OfficeWho } from "../office-model";
import type { Worker } from "../office-story";
import { PACE } from "../office-walk";
import { buildCarried, layOf } from "./carried";
import { createCrew, type Say } from "./crew";
import type { Kit } from "./outside";
import { makeShapes } from "./shapes";

/** The people of the 3D office run without a screen: real rigs, real chairs, real walks, one frame at a time. */
const s = new THREE.Scene();
const kit: Kit = {
  ...makeShapes(), s, dark: false,
  M: (c) => new THREE.MeshStandardMaterial({ color: c }), E: (c) => new THREE.MeshStandardMaterial({ color: c }),
  rb: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  put: (p, geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => { const k = new THREE.Mesh(geo, m); k.position.set(x, y, z); k.rotation.set(rx, ry, rz); p.add(k); return k; },
  G: (x = 0, y = 0, z = 0, ry = 0, p = s) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; p.add(g); return g; },
};
const DT = 1 / 12;

/** `drawn`: the bodies take their poses too; each frame rebuilds every limb, so only where a test looks at them. */
function office(drawn = false) {
  const desk = new Map((Object.keys(DESKS) as Worker[]).map((w) => { const g = kit.G(0, 0, 0.7, 0, kit.G(DESKS[w].x, 0, DESKS[w].z, DESKS[w].ry)); return [w, g as THREE.Object3D]; }));
  const table = new Map(OFFICE_WHO.map((w) => { const c = tableSeat(w); return [w, kit.G(c.x, 0, c.z, Math.atan2(c.x - TABLE.x, c.z - TABLE.z)) as THREE.Object3D]; }));
  const base = [...desk.values(), ...table.values()].map((g) => [g, g.position.clone(), g.rotation.y] as const);
  const went: string[] = [], said: Say[] = [], jumps: string[] = [], carried = buildCarried(kit), at = new THREE.Vector3();
  const crew = createCrew(kit, { desk, table }, carried, { say: (x) => { if (x) said.push(x); }, away: (w, place) => went.push(`${w}:${place}`) });
  if (!drawn) for (const b of crew.people.values()) b.rig.apply = () => undefined;
  let t = 0, cleaning = false;
  const step = () => {
    const was = new Map([...crew.people].map(([w, b]) => [w, b.rig.g.visible ? b.rig.g.position.clone() : null]));
    t += DT;
    crew.tick(DT, t, null, cleaning); carried.tick(DT);
    for (const [w, b] of crew.people) { const p = was.get(w); if (p && b.rig.g.visible && p.distanceTo(b.rig.g.position) > PACE * DT + 0.02) jumps.push(`${w} at ${t.toFixed(1)}`); }
  };
  return {
    crew, went, said, jumps, carried, base, step, clean(on: boolean) { cleaning = on; },
    show(r: RunState, hands?: readonly Hand[], atOnce = false, seed: string | null = null) { const x = tell(r, hands); crew.show(x.scene, null, x.story, atOnce, seed); return x; },
    /** Until nothing moves any more; the seconds it took. */
    rest(max = 180) { const from = t; for (let i = 0; i < 3; i++) step(); while (t - from < max && !(crew.calm() && carried.still())) step(); return t - from; },
    folder: () => carried.above(at)?.clone().setY(0) ?? null,
  };
}
const until = (o: ReturnType<typeof office>, ok: () => boolean, max = 60) => { let n = 0; while (!ok() && n++ < max / DT) o.step(); return ok(); };

describe("a replay's scene (PRD §12.12)", () => {
  it("is played only once its hand-over is over; settled at once, the next one plays its own", () => {
    const o = office();
    o.show(atCi(), FULL, true); o.step();
    expect(o.crew.played()).toBe(true);
    o.show(atQa(), FULL); o.step();
    expect(o.crew.played()).toBe(false);
    expect(until(o, () => o.crew.played(), 120)).toBe(true);
    expect(o.crew.folderAt()).toBe("qa");
  });
});

describe("the crew (PRD §12.12.4)", () => {
  it("a run opened midway: everyone is in their place and the folder lies where it is, nothing is played", () => {
    const o = office();
    o.show(atQa(), FULL, true);
    o.step();
    expect(o.crew.calm()).toBe(true);
    expect(o.crew.folderAt()).toBe("qa");
    const lies = layOf("qa");
    expect(o.folder()!.distanceTo(new THREE.Vector3(lies.x, 0, lies.z))).toBeLessThan(0.01);
    expect(o.said).toEqual([]);
  });

  it("the whole way of a run, as its log grows: every hand-over is walked, the folder ends where the log says, nobody jumps, gets stuck or leaves a chair out", () => {
    const o = office();
    o.show(atG1(), FULL, true);
    for (const [r, at] of [[designing(), "designer"], [building(), "builder"], [atCi(), "rack"], [green(), "security"], [atQa(), "qa"], [verified(), "table"], [merged(), "archive"]] as const) {
      const { story } = o.show(r, FULL);
      expect(story.folder!.at).toBe(at);
      expect(o.rest(), `settles at ${at}`).toBeLessThan(90);
      expect(o.crew.folderAt()).toBe(at);
      for (const [g, p] of o.base) expect(g.position.distanceTo(p)).toBeLessThan(1e-6);
    }
    expect(o.jumps).toEqual([]);
    for (const [g, , ry] of o.base) expect(g.rotation.y).toBeCloseTo(ry);
    // Every giver said something of theirs, and the checks spoke at the rack.
    expect(o.said.map((x) => x.who)).toEqual(["architect", "designer", "rack", "builder", "security"]);
  }, 30_000);

  it("a hand-over: the giver stands beside the desk, the receiver's chair turns to them, the folder lands on the desk", () => {
    const o = office(true);
    o.show(green(), FULL.slice(0, 4), true);
    expect(o.crew.folderAt()).toBe("security");
    o.show(atQa(), FULL);
    expect(until(o, () => o.said.length > 0)).toBe(true);
    const giver = o.crew.people.get("security")!, qa = o.crew.people.get("qa")!;
    expect(giver.spot).toEqual({ kind: "beside", who: "qa" });
    expect(o.crew.folderAt()).toBe("security"); // still in their hand, held out over the desk's side
    expect(o.folder()!.distanceTo(giver.rig.g.position.clone().setY(0))).toBeLessThan(0.75);
    for (let i = 0; i < 1.5 / DT; i++) o.step();
    const me = qa.rig.g, to = Math.atan2(me.position.x - giver.rig.g.position.x, me.position.z - giver.rig.g.position.z);
    expect(Math.abs(me.rotation.y)).toBeGreaterThan(0.6);
    expect(Math.sign(me.rotation.y)).toBe(Math.sign(to));
    expect(qa.chairs[0]!.g.rotation.y).toBeCloseTo(qa.swivel);
    o.rest();
    expect(o.crew.folderAt()).toBe("qa");
    expect(Math.abs(me.rotation.y)).toBeLessThan(0.05);
    expect(giver.spot).toEqual({ kind: "desk", who: "security" });
  });

  it("getting up: the chair rolls back before the first step, and the body turns before it walks", () => {
    const o = office();
    o.show(building(), FULL.slice(0, 3), true);
    o.show(askQuestion(building(), "Builder", { text: "Which date?", options: ["Sent", "Paid"], blocking: true }, 8), FULL.slice(0, 3));
    const b = o.crew.people.get("builder")!, seat = b.rig.g.position.clone();
    expect(until(o, () => b.sit < 1)).toBe(true);
    expect(until(o, () => b.sit === 0)).toBe(true);
    expect(b.rig.g.position.distanceTo(seat)).toBe(0);
    expect(b.chairs[0]!.g.position.z).toBeGreaterThan(0.95);
    expect(until(o, () => b.rig.g.position.distanceTo(seat) > 0.01)).toBe(true);
    expect(Math.abs(Math.abs(b.rig.g.rotation.y) - Math.PI)).toBeLessThan(0.4);
  });

  it("the Owner sits first: no agent sits at the table before them", () => {
    const o = office(), r = (r: RunState) => r;
    o.crew.show(restScene(), null, null, true);
    o.step();
    o.show(r(triaged(intakeDone(newRun({ id: 7, title: "Add a date filter", text: "New filter", requester: "rina", at: 0 }), 1), 2)), []);
    const agents = OFFICE_WHO.filter((w) => w !== "owner" && w !== "approver");
    expect(until(o, () => agents.some((w) => o.crew.seated(w)))).toBe(true);
    expect(o.crew.seated("owner")).toBe(true);
    o.rest();
    expect(o.jumps).toEqual([]);
  });

  it("time out: the folder goes from the table to the waiting shelf; an unclear review brings it to the table", () => {
    const o = office();
    o.show(atG1(), FULL.slice(0, 1), true);
    o.show(gateTimeout(gateTimeout(atG1(), 20), 30), FULL.slice(0, 1));
    o.rest();
    expect(o.crew.folderAt()).toBe("shelf");
    expect(o.crew.people.get("owner")).toMatchObject({ spot: null, riding: true });
    const p = office();
    p.show(atQa(), FULL, true);
    p.show(qaResult(atQa(), "INCONCLUSIVE", 11, M), FULL);
    p.rest();
    expect(p.crew.folderAt()).toBe("table");
    expect([...o.jumps, ...p.jumps]).toEqual([]);
  });

  it("another run while something is carried: at once, with nothing left of the one before", () => {
    const o = office();
    o.show(green(), FULL.slice(0, 4), true);
    o.show(atQa(), FULL);
    for (let i = 0; i < 3 / DT; i++) o.step();
    o.show(atG1(), FULL.slice(0, 1), true);
    o.step();
    expect(o.crew.calm()).toBe(true);
    expect(o.crew.folderAt()).toBe("table");
    for (const [w, a] of Object.entries(TABLE_ANGLE) as [OfficeWho, number][]) {
      const b = o.crew.people.get(w)!;
      if (b.spot?.kind === "table") expect(Math.hypot(b.rig.g.position.x - TABLE.x - Math.cos(a) * TABLE.seat, b.rig.g.position.z - TABLE.z - Math.sin(a) * TABLE.seat)).toBeLessThan(1e-6);
    }
  });
});

describe("free time (PRD §12.12.7, §12.12.7a)", () => {
  const AGENTS = OFFICE_WHO.filter((w): w is Worker => w !== "owner" && w !== "approver");
  const on = (o: ReturnType<typeof office>, w: Worker) => o.crew.people.get(w)!;
  const corner = (at: string, n = 0) => ({ kind: "corner", at, n });

  it("a quarter of an hour without a run: agents go to the corners and back by themselves, nobody jumps, every chair is back in its place", () => {
    const o = office(), free = new Set<string>();
    o.crew.show(restScene(), null, null, true, "resting");
    for (let i = 0; i < 900 / DT; i++) {
      o.step();
      // Nobody stands where someone else is.
      const there = AGENTS.map((w) => on(o, w)).filter((b) => b.spot && !b.walk).map((b) => JSON.stringify(b.spot));
      expect(new Set(there).size).toBe(there.length);
    }
    for (const x of o.went) if (!x.endsWith(":null")) free.add(x.split(":")[1]!);
    expect(free.size).toBeGreaterThan(3);
    expect(o.jumps).toEqual([]);
    for (const w of AGENTS) o.crew.sendTo(w, null);
    expect(until(o, () => o.crew.calm(), 90)).toBe(true);
    for (const w of AGENTS) expect(on(o, w)).toMatchObject({ spot: { kind: "desk", who: w }, sit: 1 });
    for (const [g, at] of o.base) expect(g.position.distanceTo(at)).toBeLessThan(1e-6);
  }, 60_000);

  it("work wins: called to the table from the corners, they stop at once and all get there after the Owner", () => {
    const o = office();
    o.crew.show(restScene(), null, null, true);
    o.step();
    expect([o.crew.sendTo("builder", "arcade"), o.crew.sendTo("qa", "coffee"), o.crew.sendTo("designer", "reading")]).toEqual([true, true, true]);
    expect(until(o, () => o.crew.corners().arcade)).toBe(true);
    const { scene } = o.show(triaged(intakeDone(newRun({ id: 7, title: "Add a date filter", text: "New filter", requester: "rina", at: 0 }), 1), 2), []);
    o.step();
    expect(o.crew.free("builder")).toBe(false);
    expect(o.crew.sendTo("builder", "coffee")).toBe(false);
    expect(o.crew.corners().arcade).toBe(false);
    expect(until(o, () => AGENTS.some((w) => o.crew.seated(w)))).toBe(true);
    expect(o.crew.seated("owner")).toBe(true);
    o.rest();
    // Whoever this request needs is where it wants them; the others may go on with what they were doing.
    for (const w of AGENTS) if (scene.who[w].doing !== "idle") expect(on(o, w).spot!.kind, w).toBe(scene.who[w].place);
    expect(AGENTS.filter((w) => scene.who[w].place === "table").length).toBeGreaterThan(2);
    expect(o.jumps).toEqual([]);
  });

  it("a folder on its way calls the one it is for back to their desk; it is handed over there, never at the arcade", () => {
    const o = office();
    o.show(green(), FULL.slice(0, 4), true);
    o.step();
    expect(o.crew.sendTo("qa", "arcade")).toBe(true);
    expect(until(o, () => o.crew.corners().arcade)).toBe(true);
    o.show(atQa(), FULL);
    expect(until(o, () => o.said.length > 0)).toBe(true);
    expect(on(o, "qa")).toMatchObject({ spot: { kind: "desk", who: "qa" }, sit: 1 });
    o.rest();
    expect(o.crew.folderAt()).toBe("qa");
    expect(o.jumps).toEqual([]);
  });

  it("two sent to the table tennis play opposite each other with a bat in hand, then go back", () => {
    const o = office();
    o.crew.show(restScene(), null, null, true);
    o.step();
    o.crew.sendTo("qa", "pingpong"); o.crew.sendTo("security", "pingpong");
    expect(until(o, () => o.crew.corners().pong !== null)).toBe(true);
    expect([on(o, "qa").spot, on(o, "security").spot]).toEqual([corner("pingpong", 0), corner("pingpong", 1)]);
    expect(o.crew.corners().bats).toBe(true);
    expect(o.crew.place("builder", "pingpong")).toBe("taken");
    expect(until(o, () => !o.crew.corners().bats, 90)).toBe(true);
    expect(until(o, () => on(o, "qa").spot?.kind === "desk" && on(o, "qa").sit === 1)).toBe(true);
  });

  it("the reader takes a book from the shelf, sits down in the armchair with it, and puts it back", () => {
    const o = office(), seen: string[] = [];
    o.crew.show(restScene(), null, null, true);
    o.step();
    o.crew.sendTo("planner", "reading");
    until(o, () => { const b = on(o, "planner"), at = b.walk ? null : JSON.stringify(b.spot); if (at && seen.at(-1) !== at) seen.push(at); return seen.length > 1 && b.spot?.kind === "desk" && !b.walk; }, 200);
    expect(seen.map((x) => { const p = JSON.parse(x); return p.kind === "corner" ? p.n : p.kind; })).toEqual(["desk", 1, 0, 1, "desk"]);
  });

  it("while the cleaner is at the dispenser nobody is let near the pantry", () => {
    const o = office();
    o.crew.show(restScene(), null, null, true);
    o.clean(true); o.step();
    expect(o.crew.place("qa", "coffee")).toBe("closed");
    expect(o.crew.sendTo("qa", "water")).toBe(false);
    o.clean(false); o.step();
    expect(o.crew.sendTo("qa", "water")).toBe(true);
  });

  it("the same run shown again every second: they can still be sent somewhere and held up; a change of theirs settles first", () => {
    const o = office();
    o.show(atG1(), FULL.slice(0, 1), true);
    const security = (r: RunState) => { o.show(r, FULL.slice(0, 2)); o.step(); return o.crew.free("security"); };
    expect(security(designing())).toBe(false);
    o.rest();
    for (let i = 0; i < 20; i++) expect(security(designing()), `second ${i}`).toBe(true);
    expect(o.crew.sendTo("security", "arcade")).toBe(true);
  });

  it("held up by the viewer they stay where they were, and set off when let go", () => {
    const o = office();
    o.crew.show(restScene(), null, null, true);
    o.step();
    const b = on(o, "qa"), at = b.rig.g.position.clone();
    o.crew.lift("qa"); o.crew.sendTo("qa", "arcade");
    for (let i = 0; i < 2 / DT; i++) o.step();
    expect([b.rig.g.position.x, b.rig.g.position.z]).toEqual([at.x, at.z]);
    expect(b.rig.g.position.y).toBeGreaterThan(0.25);
    o.crew.lift(null); o.step();
    expect(b.rig.g.position.y).toBe(0);
    expect(until(o, () => b.rig.g.position.distanceTo(at) > 1)).toBe(true);
  });
});
