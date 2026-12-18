import { describe, expect, it } from "vitest";
import { DESKS } from "./office-layout";
import { IDLE_ACTS, IDLE_EVERY, idleAct } from "./office-idle";

const agents = Object.keys(DESKS) as (keyof typeof DESKS)[];

describe("idle activities in the 3D office (PRD 12.12.7)", () => {
  it("every agent has more than one activity from the approved list", () => {
    const approved = new Set(["coffee", "eat", "game", "book", "film", "stretch"]);
    for (const a of agents) {
      expect(IDLE_ACTS[a].length).toBeGreaterThan(1);
      for (const x of IDLE_ACTS[a]) expect(approved.has(x)).toBe(true);
    }
  });
  it("an agent changes activity from time to time, and the same moment gives the same activity", () => {
    for (const a of agents) {
      const seen = new Set(Array.from({ length: 12 }, (_, i) => idleAct(a, i * IDLE_EVERY + 0.5)));
      expect(seen.size).toBeGreaterThan(1);
      expect(idleAct(a, 37.2)).toBe(idleAct(a, 37.2));
    }
  });
  it("the office never shows everyone doing the same thing at once", () => {
    for (let t = 0; t < 200; t += 3.7) expect(new Set(agents.map((a) => idleAct(a, t))).size).toBeGreaterThan(1);
  });
});
