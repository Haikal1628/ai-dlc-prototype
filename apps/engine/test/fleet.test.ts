import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import type { Viewer } from "@starterkit/shared/aidlc/run";
import type { Agents } from "../src/agents";
import { Engine } from "../src/engine";
import { DEFAULT_RUN_CAP, Fleet, QUEUE_MAX, oneAtATime } from "../src/fleet";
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

  test("keputusan 14 (pesanan A7): 2 agent steps at once across projects, a queue of 5 per project", () => {
    expect([DEFAULT_RUN_CAP, QUEUE_MAX]).toEqual([2, 5]);
  });

  test("a second run of the same project waits until the first has finished its turn", async () => {
    const s = slow(300);
    const fleet = await fleetOf("turn", ["a"], 2, s.agents);
    const one = (await fleet.submit("a", RINA, LIGHT.title, LIGHT.text)).id, two = (await fleet.submit("a", RINA, LIGHT.title, LIGHT.text)).id;
    const ended: number[] = [];
    let activeMax = 0;
    const watch = setInterval(() => { activeMax = Math.max(activeMax, fleet.active().length); }, 10);
    const first = fleet.advance("a", one).then((r) => { ended.push(one); return r; });
    const second = fleet.advance("a", two).then((r) => { ended.push(two); return r; });
    // while the first works, the second has not started: no agent of it runs, and it is not among the active runs
    for (let i = 0; i < 200 && fleet.active().length === 0; i++) await Bun.sleep(10);
    expect(fleet.active()).toEqual([`a:${one}`]);
    expect((await Promise.all([first, second])).map((r) => r.stage)).toEqual(["verified", "verified"]);
    clearInterval(watch);
    expect(ended).toEqual([one, two]);
    expect([s.seen.max, activeMax]).toEqual([1, 1]);
  });

  test("the sixth run waiting in one project's queue is refused; the five before it still get their turn", async () => {
    const s = slow(150);
    const fleet = await fleetOf("queue", ["a", "b"], 2, s.agents);
    const ids: number[] = [];
    for (let i = 0; i < QUEUE_MAX + 2; i++) ids.push((await fleet.submit("a", RINA, LIGHT.title, LIGHT.text)).id);
    const other = (await fleet.submit("b", RINA, LIGHT.title, LIGHT.text)).id;
    // one works, five wait, the seventh call finds the queue full; another project's queue is its own
    const calls = ids.map((id) => fleet.advance("a", id).then((r) => r.stage, (e: Error) => e.message));
    const b = fleet.advance("b", other);
    const out = await Promise.all(calls);
    expect(out.slice(0, QUEUE_MAX + 1)).toEqual(Array(QUEUE_MAX + 1).fill("verified"));
    expect(out[QUEUE_MAX + 1]).toMatch(/queue of project a is full: 5 runs already wait/i);
    expect((await b).stage).toBe("verified");
    // once the queue has room again, the refused run gets its turn
    expect((await fleet.advance("a", ids[QUEUE_MAX + 1]!)).stage).toBe("verified");
  });

  test("automatic checks run one at a time across projects", async () => {
    const slot = oneAtATime();
    let now = 0, max = 0;
    const job = () => slot(async () => { now++; max = Math.max(max, now); await Bun.sleep(30); now--; return 1; });
    expect(await Promise.all([job(), job(), job()])).toEqual([1, 1, 1]);
    expect(max).toBe(1);
    // a job that throws frees the slot
    await expect(slot(async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    expect(await job()).toBe(1);
  });

  test("an engine runs its automatic checks through the slot it is given", async () => {
    const dir = await freshProject("ci-slot"), home = track(`${dir}.aidlc-home`);
    rmSync(home, { recursive: true, force: true });
    let through = 0;
    const engine = new Engine({ dir, home, agents: stubAgents(), ciSlot: async (f) => { through++; return f(); } });
    const run = await engine.submit(RINA, LIGHT.title, LIGHT.text);
    expect((await engine.advance(run.id)).stage).toBe("verified");
    expect(through).toBe(1);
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
