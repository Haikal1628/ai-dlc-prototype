import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import type { Viewer } from "@starterkit/shared/aidlc/run";
import type { Agents } from "../src/agents";
import { Fleet } from "../src/fleet";
import { git } from "../src/git";
import { sh } from "../src/proc";
import { stubAgents } from "../src/stub";
import { freshProject, SCRATCH, track } from "./helpers";

setDefaultTimeout(120_000);
const RINA: Viewer = { person: "Rina", role: "Owner" };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
const FULL = { title: "Add a farewell message", text: "Users get a farewell message with their name when they leave." };

/** Stub agents that take a while and count how many agent calls run at the same moment, across every project. */
function slow(ms: number) {
  const seen = { now: 0, max: 0 };
  const wrap = (a: Agents): Agents => {
    const timed = <T>(f: () => Promise<T>) => async () => { seen.now++; seen.max = Math.max(seen.max, seen.now); await Bun.sleep(ms); try { return await f(); } finally { seen.now--; } };
    return { models: a.models, planner: (i) => timed(() => a.planner(i))(), builder: (i) => timed(() => a.builder(i))(), qa: (i) => timed(() => a.qa(i))() };
  };
  return { seen, agents: () => wrap(stubAgents()) };
}
async function fleetOf(name: string, projects: string[], cap: number, agents: () => Agents) {
  const home = track(path.join(SCRATCH, `${name}-fleet-home`));
  rmSync(home, { recursive: true, force: true });
  const fleet = new Fleet({ home, agents, cap });
  for (const p of projects) fleet.add(p, await freshProject(`${name}-${p}`));
  return fleet;
}

describe("fleet: parallel runs across projects (level 1)", () => {
  test("runs of three projects advance at the same time, each in its own working copy, with no cross-talk", async () => {
    const s = slow(400);
    const fleet = await fleetOf("par", ["a", "b", "c"], 3, s.agents);
    const ids = await Promise.all(["a", "b", "c"].map(async (p) => [p, (await fleet.submit(p, RINA, LIGHT.title, LIGHT.text)).id] as const));
    expect(new Set(ids.map(([, id]) => id)).size).toBe(3);
    let activeMax = 0;
    const watch = setInterval(() => { activeMax = Math.max(activeMax, fleet.active().length); }, 10);
    const done = await fleet.advanceAll();
    clearInterval(watch);
    expect(done.map((r) => r.stage)).toEqual(["verified", "verified", "verified"]);
    expect(activeMax).toBe(3);
    for (const [p, id] of ids) {
      const dir = fleet.dir(p);
      const branches = (await git(dir, "branch", "--list", "aidlc/*", "--format=%(refname:short)")).out.trim().split(/\r?\n/);
      expect(branches).toEqual([`aidlc/run-${id}`]);
      for (const [, other] of ids) if (other !== id) expect(existsSync(path.join(dir, `.aidlc/runs/${other}`))).toBe(false);
    }
    const sum = await fleet.summary();
    expect(sum).toMatchObject({ projects: 3, runs: 3, waitingOnHumans: 3, parked: 0, merged: 0, queued: [] });
    expect(sum.byStage.verified).toBe(3);
  });

  test("the cap holds: never more runs working than the cap, the others wait queued with an event", async () => {
    const s = slow(300);
    const fleet = await fleetOf("cap", ["a", "b", "c"], 2, s.agents);
    for (const p of ["a", "b", "c"]) await fleet.submit(p, RINA, LIGHT.title, LIGHT.text);
    let queuedSeen = 0, activeMax = 0;
    const watch = setInterval(() => { queuedSeen = Math.max(queuedSeen, fleet.queued().length); activeMax = Math.max(activeMax, fleet.active().length); }, 10);
    const done = await fleet.advanceAll();
    clearInterval(watch);
    expect(done.every((r) => r.stage === "verified")).toBe(true);
    expect(s.seen.max).toBeLessThanOrEqual(2);
    expect(activeMax).toBe(2);
    expect(queuedSeen).toBeGreaterThanOrEqual(1);
    const queued = await Promise.all(["a", "b", "c"].map(async (p) => {
      const id = (await fleet.runsOf(p))[0]!;
      return (await fleet.with(p, (e) => e.since(id, {}))).events.some((e) => e.title === "Queued" && e.kind === "queue");
    }));
    const queuedRuns = queued.filter(Boolean);
    expect(queuedRuns.length).toBeGreaterThanOrEqual(1);
  });

  test("the kill switch stops active and queued runs in every project, and no new run starts", async () => {
    const s = slow(500);
    const fleet = await fleetOf("kill", ["a", "b"], 1, s.agents);
    await fleet.submit("a", RINA, FULL.title, FULL.text);
    await fleet.submit("b", RINA, FULL.title, FULL.text);
    const running = fleet.advanceAll();
    for (let i = 0; i < 200 && fleet.queued().length === 0; i++) await Bun.sleep(10);
    expect(fleet.queued().length).toBe(1);
    await expect(fleet.killAll(RINA, "stop")).rejects.toThrow(/Admin/);
    await fleet.killAll({ person: "Sari", role: "Admin" }, "Budget alarm");
    await running;
    const sum = await fleet.summary();
    expect(sum.byStage.killed).toBe(2);
    await expect(fleet.submit("a", RINA, LIGHT.title, LIGHT.text)).rejects.toThrow(/kill switch/i);
  });

  test("the run counter gives unique numbers to writers in separate processes", async () => {
    const home = track(path.join(SCRATCH, "counter-home"));
    rmSync(home, { recursive: true, force: true });
    const script = path.resolve(import.meta.dir, "counter-worker.ts");
    const outs = await Promise.all([1, 2, 3, 4].map(() => sh(["bun", script, home, "6"], import.meta.dir, 60_000)));
    const ids = outs.flatMap((o) => o.stdout!.trim().split(/\s+/).map(Number));
    expect(ids).toHaveLength(24);
    expect(new Set(ids).size).toBe(24);
    expect(Math.max(...ids)).toBe(24);
  });
});
