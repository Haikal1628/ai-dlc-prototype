import { describe, expect, it } from "bun:test";
import { POLICY } from "@starterkit/shared/aidlc/run";
import type { Stage } from "@starterkit/shared/aidlc/stages";
import { AGENT_SLOTS, agentSettings, budgetStop, engineSettings, overUsual, stepLimits, laneOf, slaDue, mayWorkIn, QUEUE_MAX, queueFull, queueFullIn, queuedAtOf, repoPathProblem, slotHolder, type SlotRun, stepNeeds, wakeable, WHOLE_APP } from "../../rules";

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

describe("agentSettings: a live run's agents and limits from the project (owner, 22 Dec 2026, two layers)", () => {
  const none = { agentRoles: null, stepTurns: null, stepMinutes: null, stepUsdCents: null, runLimitCents: null };
  it("nothing set: no conditional agent, the safety $15 / 60 minutes / 120 turns, a $20 hard run limit", () => {
    expect(agentSettings(none)).toEqual({ roles: [], safety: { turns: 120, minutes: 60, usd: 15 }, runLimitUsd: 20 });
  });
  it("the project's agents, its own safety and its own hard limit", () => {
    expect(agentSettings({ agentRoles: ["Security", "Designer"], stepTurns: 60, stepMinutes: 30, stepUsdCents: 450, runLimitCents: 1000 }))
      .toEqual({ roles: ["Security", "Designer"], safety: { turns: 60, minutes: 30, usd: 4.5 }, runLimitUsd: 10 });
  });
});

describe("budgetStop and stepLimits: the hard run limit", () => {
  it("goes on while what is left covers the next agent's usual cost; stops when it does not", () => {
    expect(budgetStop(7, 3, 10)).toBeNull();
    expect(budgetStop(7.01, 3, 10)).toMatch(/^This run has spent \$7\.01 of its \$10\.00 limit; the \$2\.99 left does not cover its next agent step \(usually up to \$3\.00\)\./);
    expect(budgetStop(9.2, 0.5, 10)).toBeNull();
    expect(budgetStop(10.4, 0.5, 10)).toMatch(/the \$0\.00 left/);
  });
  it("a step's dollars are the safety, cut to what the run has left", () => {
    expect(stepLimits({ turns: 120, minutes: 60, usd: 15 }, 0, 20)).toEqual({ turns: 120, minutes: 60, usd: 15 });
    expect(stepLimits({ turns: 120, minutes: 60, usd: 15 }, 6.505, 10)).toEqual({ turns: 120, minutes: 60, usd: 3.49 });
  });
});

describe("overUsual: a step past its role's usual cost or time", () => {
  const usual = (a: string) => (a === "Builder" ? { usd: 3, minutes: 20 } : a === "QA" ? { usd: 1, minutes: 10 } : null);
  it("names each step over its cost or its time; other actors and steps within the usual are left out", () => {
    expect(overUsual([
      { actor: "Builder", cost: 4.2, ms: 1_000 }, { actor: "QA", cost: 0.5, ms: 11 * 60_000 }, { actor: "Orchestrator", cost: 9 }, { actor: "Builder", cost: 3, ms: 20 * 60_000 },
    ], usual)).toEqual([
      { actor: "Builder", kind: "cost", value: 4.2, usual: 3 }, { actor: "QA", kind: "time", value: 11 * 60_000, usual: 10 * 60_000 },
    ]);
  });
});

describe("one run per project at a time (PRD keputusan 14, Q1)", () => {
  const run = (id: string, number: number, stage: Stage, queuedAt: number | null = null): SlotRun => ({ id, number, stage, queuedAt, lane: WHOLE_APP });
  it("the holder is the slot's run only while it works and is not queued", () => {
    const runs = [run("a", 1, "building"), run("b", 2, "g1"), run("c", 3, "intake", 50)];
    expect(slotHolder("a", runs)).toBe("a");
    expect(slotHolder("b", runs)).toBeNull(); // waiting at a gate holds nothing
    // Woken and given the turn, its "Queued" line stays until its step saves: it holds the turn meanwhile (review B3).
    expect(slotHolder("c", runs)).toBe("c");
    expect(slotHolder("gone", runs)).toBeNull();
    expect(slotHolder(null, runs)).toBeNull();
  });
  it("a run outside a working stage always steps: a gate's clock, a decision's effect", () => {
    expect(mayWorkIn(run("b", 2, "verified"), { [WHOLE_APP]: "a" }, [run("a", 1, "building")])).toBe(true);
    expect(mayWorkIn(run("b", 2, "g1"), { [WHOLE_APP]: "a" }, [run("a", 1, "building")])).toBe(true);
  });
  it("while another run holds the slot, a working run waits; the holder goes on", () => {
    const runs = [run("a", 1, "building"), run("b", 2, "intake")];
    expect(mayWorkIn(runs[1]!, { [WHOLE_APP]: "a" }, runs)).toBe(false);
    expect(mayWorkIn(runs[0]!, { [WHOLE_APP]: "a" }, runs)).toBe(true);
  });
  it("a free slot goes in arrival order: the first queued, then runs that never queued", () => {
    const runs = [run("a", 1, "building", 300), run("b", 2, "intake", 100), run("c", 3, "intake")];
    expect(mayWorkIn(runs[0]!, { [WHOLE_APP]: null }, runs)).toBe(false);
    expect(mayWorkIn(runs[1]!, { [WHOLE_APP]: null }, runs)).toBe(true);
    expect(mayWorkIn(runs[2]!, { [WHOLE_APP]: null }, runs)).toBe(false);
    expect((wakeable({}, runs)[0] ?? null)).toBe("b");
    expect((wakeable({}, [run("c", 3, "intake")])[0] ?? null)).toBeNull();
    // Two runs queued at the same moment: the lower number first.
    expect((wakeable({}, [run("y", 9, "intake", 5), run("x", 8, "intake", 5)])[0] ?? null)).toBe("x");
  });
  it("two fresh runs and no one queued: the one stepping first takes the slot", () => {
    const runs = [run("a", 1, "intake"), run("b", 2, "intake")];
    expect(mayWorkIn(runs[1]!, { [WHOLE_APP]: null }, runs)).toBe(true);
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

describe("one run per part at a time (PRD 1.08, keputusan 14 changed; pesanan B3)", () => {
  const run = (id: string, number: number, lane: string, stage: Stage = "building", queuedAt: number | null = null): SlotRun => ({ id, number, stage, queuedAt, lane });
  it("a run's lane: its part, or the whole app with no part, a part the project no longer has, or shared code touched", () => {
    const parts = ["billing", "reports"];
    expect(laneOf({ area: { id: "billing" }, log: [] }, parts)).toBe("billing");
    expect(laneOf({ log: [] }, parts)).toBe(WHOLE_APP);
    expect(laneOf({ area: { id: "gone" }, log: [] }, parts)).toBe(WHOLE_APP);
    expect(laneOf({ area: { id: "billing" }, log: [{ title: "Touches shared code" }] }, parts)).toBe(WHOLE_APP);
  });
  it("runs of two parts work at once; a second run of one part waits", () => {
    const runs = [run("a", 1, "billing"), run("b", 2, "reports"), run("c", 3, "billing", "intake")];
    const slots = { billing: "a" };
    expect(mayWorkIn(runs[1]!, slots, runs)).toBe(true);
    expect(mayWorkIn(runs[2]!, slots, runs)).toBe(false);
    expect(mayWorkIn(runs[0]!, slots, runs)).toBe(true);
  });
  it("a whole-app run waits until every part is empty, and while it works no part run starts", () => {
    const runs = [run("a", 1, "billing"), run("w", 2, WHOLE_APP, "intake")];
    expect(mayWorkIn(runs[1]!, { billing: "a" }, runs)).toBe(false);
    expect(mayWorkIn(runs[1]!, {}, [runs[1]!])).toBe(true);
    const later = [run("w", 2, WHOLE_APP), run("b", 3, "reports", "intake")];
    expect(mayWorkIn(later[1]!, { [WHOLE_APP]: "w" }, later)).toBe(false);
  });
  it("a whole-app run queued first is not overtaken by part runs that came after it", () => {
    const runs = [run("a", 1, "billing"), run("w", 2, WHOLE_APP, "intake", 100), run("b", 3, "reports", "intake", 200)];
    expect(mayWorkIn(runs[2]!, { billing: "a" }, runs)).toBe(false);
  });
  it("a run that touched shared code in its part waits for the other parts to empty", () => {
    const runs = [run("a", 1, WHOLE_APP), run("b", 2, "reports")];
    expect(mayWorkIn(runs[0]!, { billing: "a", reports: "b" }, runs)).toBe(false);
    expect(mayWorkIn(runs[0]!, { billing: "a" }, [runs[0]!])).toBe(true);
  });
  it("a part's holder that touched shared code goes on while nobody else works, even with a run queued behind it (review B3)", () => {
    const runs = [run("a", 1, WHOLE_APP), run("c", 2, "checkout", "intake", 100)];
    expect(mayWorkIn(runs[0]!, { checkout: "a" }, runs)).toBe(true);
    // The run behind it is not woken while it works.
    expect(wakeable({ checkout: "a" }, runs)).toEqual([]);
  });
  it("when it must wait for another part, the one queued behind it in its old part is woken once it queued", () => {
    const queued = [run("a", 1, WHOLE_APP, "building", 300), run("c", 2, "checkout", "intake", 100), run("b", 3, "reports")];
    // a is queued now (its "Queued" line), so it no longer holds checkout: c takes it, b goes on, a waits for both.
    expect(wakeable({ reports: "b" }, queued)).toEqual(["c"]);
    expect(mayWorkIn(queued[0]!, { reports: "b", checkout: "c" }, queued)).toBe(false);
  });
  it("a run whose part was removed while it held the whole app's turn, or whose lane became a part, keeps going", () => {
    const runs = [run("a", 1, "billing"), run("c", 2, "billing", "intake", 100)];
    expect(mayWorkIn(runs[0]!, { [WHOLE_APP]: "a" }, runs)).toBe(true);
  });
  it("the holder of a part keeps its turn after a gate: a run that came back from G1 waits behind it", () => {
    const runs = [run("a", 1, "billing"), run("b", 2, "billing")];
    expect(mayWorkIn(runs[0]!, { billing: "b" }, runs)).toBe(false);
  });
  it("who to wake once a turn is free: in each lane the first in line that may work now", () => {
    const runs = [run("b", 2, "billing", "intake", 100), run("c", 3, "billing", "intake", 50), run("r", 4, "reports", "intake", 70), run("w", 5, WHOLE_APP, "intake", 900)];
    expect(wakeable({}, runs).sort()).toEqual(["c", "r"]);
    expect(wakeable({ reports: "r" }, [...runs.slice(0, 2), run("r", 4, "reports")])).toEqual(["c"]);
  });
  it("each part holds 5 waiting requests; the whole app holds 5 of its own", () => {
    const waiting = (k: number, lane: string) => Array.from({ length: k }, (_, i) => run(`${lane}${i}`, i + 2, lane, "intake", i));
    expect(queueFullIn("billing", { billing: "a" }, [run("a", 1, "billing"), ...waiting(5, "reports"), ...waiting(4, "billing")])).toBe(false);
    expect(queueFullIn("billing", { billing: "a" }, [run("a", 1, "billing"), ...waiting(5, "billing")])).toBe(true);
    expect(queueFullIn(WHOLE_APP, {}, waiting(5, WHOLE_APP))).toBe(false);
    expect(queueFullIn(WHOLE_APP, {}, waiting(6, WHOLE_APP))).toBe(true);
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
