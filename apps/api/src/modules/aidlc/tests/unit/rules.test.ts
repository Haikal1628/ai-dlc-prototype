import { describe, expect, it } from "bun:test";
import { POLICY } from "@starterkit/shared/aidlc/run";
import type { Stage } from "@starterkit/shared/aidlc/stages";
import { AGENT_SLOTS, engineSettings, slaDue, mayWork, nextInQueue, QUEUE_MAX, queueFull, queuedAtOf, repoPathProblem, slotHolder, type SlotRun, stepNeeds } from "../../rules";

describe("repoPathProblem", () => {
  const root = "/home/dev/ai-dlc-prototype";
  it("refuses this repository, a folder inside it, and a folder that contains it", () => {
    expect(repoPathProblem(root, root)).toMatch(/outside/);
    expect(repoPathProblem(`${root}/apps/api`, root)).toMatch(/outside/);
    expect(repoPathProblem(`${root}/.superpowers/scratch`, root)).toMatch(/outside/);
    expect(repoPathProblem("/home/dev", root)).toMatch(/outside/);
  });
  it("allows a project folder in the gitignored scratch area (AGENTS §1: target projects live there)", () => {
    expect(repoPathProblem(`${root}/.superpowers/scratch/tasks-app`, root)).toBeNull();
    expect(repoPathProblem(`${root}/.superpowers/scratch/../../apps`, root)).toMatch(/outside/);
  });
  it("allows a sibling folder whose name only starts the same", () => {
    expect(repoPathProblem("/home/dev/ai-dlc-prototype-target", root)).toBeNull();
    expect(repoPathProblem("/srv/aidlc/tasks", root)).toBeNull();
  });
});

describe("engineSettings: the project's triage settings as the engine reads them", () => {
  const base = { slaHours: 24, highRiskPaths: null, lightMaxFiles: null, lightMaxLines: null };
  it("the org policy and the repository's own high-risk list when the project sets nothing", () => {
    const s = engineSettings(base);
    expect(s.policy).toMatchObject({ version: "aidlc-policy-2", gateTimeoutMs: 24 * 3_600_000, lightMaxFiles: POLICY.lightMaxFiles, lightMaxLines: POLICY.lightMaxLines });
    expect(s.highRiskPaths).toBeUndefined();
  });
  it("the project's own limits and list win", () => {
    const s = engineSettings({ ...base, highRiskPaths: ["billing/"], lightMaxFiles: 5, lightMaxLines: 200 });
    expect(s.policy).toMatchObject({ lightMaxFiles: 5, lightMaxLines: 200 });
    expect(s.highRiskPaths).toEqual(["billing/"]);
  });
});

describe("one run per project at a time (PRD keputusan 14, Q1)", () => {
  const run = (id: string, number: number, stage: Stage, queuedAt: number | null = null): SlotRun => ({ id, number, stage, queuedAt });
  it("the holder is the slot's run only while it works and is not queued", () => {
    const runs = [run("a", 1, "building"), run("b", 2, "g1"), run("c", 3, "intake", 50)];
    expect(slotHolder("a", runs)).toBe("a");
    expect(slotHolder("b", runs)).toBeNull(); // waiting at a gate holds nothing
    expect(slotHolder("c", runs)).toBeNull(); // queued
    expect(slotHolder("gone", runs)).toBeNull();
    expect(slotHolder(null, runs)).toBeNull();
  });
  it("a run outside a working stage always steps: a gate's clock, a decision's effect", () => {
    expect(mayWork(run("b", 2, "verified"), "a", [run("a", 1, "building")])).toBe(true);
    expect(mayWork(run("b", 2, "g1"), "a", [run("a", 1, "building")])).toBe(true);
  });
  it("while another run holds the slot, a working run waits; the holder goes on", () => {
    const runs = [run("a", 1, "building"), run("b", 2, "intake")];
    expect(mayWork(runs[1]!, "a", runs)).toBe(false);
    expect(mayWork(runs[0]!, "a", runs)).toBe(true);
  });
  it("a free slot goes in arrival order: the first queued, then runs that never queued", () => {
    const runs = [run("a", 1, "building", 300), run("b", 2, "intake", 100), run("c", 3, "intake")];
    expect(mayWork(runs[0]!, null, runs)).toBe(false);
    expect(mayWork(runs[1]!, null, runs)).toBe(true);
    expect(mayWork(runs[2]!, null, runs)).toBe(false);
    expect(nextInQueue(runs)).toBe("b");
    expect(nextInQueue([run("c", 3, "intake")])).toBeNull();
    // Two runs queued at the same moment: the lower number first.
    expect(nextInQueue([run("y", 9, "intake", 5), run("x", 8, "intake", 5)])).toBe("x");
  });
  it("two fresh runs and no one queued: the one stepping first takes the slot", () => {
    const runs = [run("a", 1, "intake"), run("b", 2, "intake")];
    expect(mayWork(runs[1]!, null, runs)).toBe(true);
  });
  it("a project's queue holds 5: the 6th request is refused; the holder and runs at a gate don't count", () => {
    const waiting = (k: number) => Array.from({ length: k }, (_, i) => run(`q${i}`, i + 2, "intake", i));
    expect(QUEUE_MAX).toBe(5);
    expect(queueFull("a", [run("a", 1, "building"), run("g", 9, "g1"), ...waiting(4)])).toBe(false);
    expect(queueFull("a", [run("a", 1, "building"), ...waiting(5)])).toBe(true);
    // No one works yet: the first of them takes the turn, so 5 wait only once there are 6.
    expect(queueFull(null, waiting(5))).toBe(false);
    expect(queueFull(null, waiting(6))).toBe(true);
  });
  it("the global step limits: agent stages share 2 slots, CI goes one at a time, the rest needs neither", () => {
    expect(AGENT_SLOTS).toBe(2);
    expect(stepNeeds({ stage: "building", applying: null })).toBe("agent");
    expect(stepNeeds({ stage: "planning", applying: null })).toBe("agent");
    expect(stepNeeds({ stage: "qa", applying: null })).toBe("agent");
    expect(stepNeeds({ stage: "ci", applying: null })).toBe("ci");
    expect(stepNeeds({ stage: "building", applying: { kind: "g1" } })).toBeNull(); // a decision's git effect, no agent
    expect(stepNeeds({ stage: "intake", applying: null })).toBeNull();
    expect(stepNeeds({ stage: "g1", applying: null })).toBeNull();
  });
  it("a queued run is one whose last event says so", () => {
    expect(queuedAtOf({ log: [{ title: "Run branch created", at: 1 }, { title: "Queued", at: 7 }] })).toBe(7);
    expect(queuedAtOf({ log: [{ title: "Queued", at: 7 }, { title: "Triage", at: 9 }] })).toBeNull();
    expect(queuedAtOf({ log: [] })).toBeNull();
  });
});

describe("the gate clock (Q2, PRD §4.4: escalate after one SLA, park after the next)", () => {
  const H = 3_600_000;
  it("a run at G1, a question or G2 is due one SLA after it got there, and the second SLA once escalated", () => {
    expect(slaDue({ stage: "g1", at: 1000, escalated: false }, 24)).toBe(1000 + 24 * H);
    expect(slaDue({ stage: "needsInput", at: 1000, escalated: false }, 8)).toBe(1000 + 8 * H);
    expect(slaDue({ stage: "verified", at: 1000, escalated: true }, 24)).toBe(1000 + 48 * H);
  });
  it("nothing else has a clock: a working run, a parked or ended one, or a gate whose decision is being applied", () => {
    for (const stage of ["building", "parked", "merged", "intake"] as const) expect(slaDue({ stage, at: 0, escalated: false }, 24)).toBeNull();
    expect(slaDue({ stage: "verified", at: 0, escalated: false, applying: { kind: "g2" } }, 24)).toBeNull();
  });
});
