import { describe, expect, it } from "vitest";
import { POLICY, buildReady, intakeDone, newRun, runCost, runCostText, stepCutOff, stepInterrupted, triaged } from "./run";
import { toEvents } from "./events";
import { MemoryRunStore } from "./store";
import { RUN_STORE_CONTRACT } from "./store-contract";

const T = 1_800_000_000_000;

describe("RunStore contract on the in-memory store (the same cases every store runs)", () => {
  for (const [name, check] of Object.entries(RUN_STORE_CONTRACT)) it(name, () => check(async () => new MemoryRunStore()));
  it("a contract case throws when a store breaks the rule (the cases are not vacuous)", async () => {
    class NoStaleCheck extends MemoryRunStore {
      override async save(...a: Parameters<MemoryRunStore["save"]>) { const rec = await this.load(a[0].run.id); return super.save(a[0], a[1], rec!.seq); }
    }
    await expect(RUN_STORE_CONTRACT["a save from a stale read is refused and changes nothing (first writer wins)"]!(async () => new NoStaleCheck())).rejects.toThrow();
  });
});

describe("an interrupted step: cost unknown, never shown as exact", () => {
  it("logs the interruption as system evidence and marks the run's cost as a lower bound", () => {
    const r0 = buildReady(triaged(intakeDone(newRun({ id: 1, title: "Fix typo in a label", text: "The label says Recieve.", requester: "Rina", at: T, policy: POLICY }), T), T), T, { cost: 0.4, ms: 5 });
    expect(r0.costLowerBound).toBe(false);
    expect(runCostText(r0)).toBe("$0.40");
    const r = stepInterrupted(r0, T, "Builder", 2);
    expect(r.log.at(-1)).toMatchObject({ actor: "Orchestrator", title: "Step interrupted, cost unknown" });
    expect(r.log.at(-1)?.text).toMatch(/Software Engineer, attempt 2/);
    expect(r.costLowerBound).toBe(true);
    expect(runCost(r)).toBeCloseTo(0.4);
    expect(runCostText(r)).toBe("at least $0.40");
    expect(toEvents(r).at(-1)).toMatchObject({ source: "system", basis: "evidence" });
  });
  it("cut off by a person: the same mark, its own reason, and the run stays where it was, so the step runs again", () => {
    const r0 = triaged(intakeDone(newRun({ id: 1, title: "Fix typo in a label", text: "The label says Recieve.", requester: "Rina", at: T, policy: POLICY }), T), T);
    const r = stepCutOff(r0, T + 5, "Builder", 2);
    expect(r).toEqual({ ...r0, costLowerBound: true, log: r.log });
    expect(r.log.slice(0, -1)).toEqual(r0.log);
    expect(r.log.at(-1)).toEqual({ actor: "Orchestrator", title: "Step interrupted, cost unknown", at: T + 5,
      text: "Software Engineer, attempt 2, was cut off because a person stopped the work. Nothing of it was kept. Its cost is unknown, so the run's cost is shown as a lower bound. The step runs again once the run goes on." });
    // The plan check is none of the agents and has no attempts.
    expect(stepCutOff(r0, T, null).log.at(-1)?.text).toMatch(/^The plan check was cut off because a person stopped the work\. /);
  });
});

describe("logEvents: a record's new log entries as its next events (the engine and the API write them the same way)", () => {
  it("one event per entry past `logged`, seq continuing; a person's entry is a decision; an agent's carries its model and effort", async () => {
    const { contractRecord } = await import("./store-contract");
    const { decideG1, planReady, withBaseline } = await import("./run");
    const { logEvents } = await import("./store");
    const rec = { ...contractRecord(1, 4), effort: { Planner: "high" } };
    let run = withBaseline(planReady(triaged(intakeDone(rec.run, T), T), T, { cost: 0.2, ms: 9 }), "a".repeat(64));
    rec.logged = rec.run.log.length;
    run = decideG1(run, { person: "Ana", role: "Owner" }, "approve", "", T + 5)!;
    const out = logEvents({ ...rec, run }, "p1");
    expect(out.logged).toBe(run.log.length);
    expect(out.events.map((e) => e.seq)).toEqual(Array.from({ length: out.events.length }, (_, i) => 5 + i));
    const plan = out.events.find((e) => e.actor === "Planner")!;
    expect(plan).toMatchObject({ kind: "step", model: run.models.Planner, effort: "high", cost: 0.2 });
    expect(out.events.at(-1)).toMatchObject({ kind: "decision", person: "Ana", title: "G1 approved", version: "a".repeat(64), at: T + 5, policyVersion: "p1" });
    expect(logEvents({ ...rec, run, logged: run.log.length }, "p1").events).toEqual([]);
  });
});

describe("requestRecord and recordWith: how anything outside the engine writes a run (the API), so the engine adopts it", () => {
  it("carries the project's conditional agents, so a run sent from the web calls them (the terminal's --roles)", async () => {
    const { requestRecord } = await import("./store");
    expect(requestRecord({ id: 4, title: "Add a guest book", text: "A page where visitors leave a note.", requester: "u-1", at: T, roles: ["Security", "Designer"] }).record.run.roles)
      .toEqual(["Designer", "Security"]);
    expect(requestRecord({ id: 5, title: "Add a guest book", text: "A page where visitors leave a note.", requester: "u-1", at: T }).record.run.roles).toBeUndefined();
  });
  it("a new request: its branch still to create, its first events numbered from 1, counters matching", async () => {
    const { requestRecord } = await import("./store");
    const out = requestRecord({ id: 3, title: " Fix the label ", text: "The label reads wrong for every user.", requester: "u-1", at: T });
    expect(out.record.run).toMatchObject({ id: 3, title: "Fix the label", requester: "u-1", stage: "intake", applying: { kind: "start" } });
    expect(out.record).toMatchObject({ base: "", lockedAt: "", head: "", seq: out.events.length, logged: out.record.run.log.length, open: null, exported: null });
    expect(out.events.map((e) => e.seq)).toEqual(out.events.map((_, i) => i + 1));
    const store = new MemoryRunStore();
    await store.create(out.record, out.events);
    expect((await store.load(3))!.run.applying).toEqual({ kind: "start" });
  });
  it("a changed run: its new log entries become the next events, the rest of the record kept", async () => {
    const { recordWith, requestRecord } = await import("./store");
    const { record } = requestRecord({ id: 1, title: "A title", text: "A need described in one sentence.", requester: "u-1", at: T });
    const run = intakeDone(record.run, T + 1);
    const out = recordWith({ ...record, findings: ["kept"] }, run);
    expect(out.record).toMatchObject({ run, findings: ["kept"], seq: record.seq + out.events.length, logged: run.log.length });
    expect(out.events[0]!.seq).toBe(record.seq + 1);
  });
  it("APPLYING_PROBLEM is the words a decision gets while an effect is pending", async () => {
    const { APPLYING_PROBLEM } = await import("./run");
    expect(APPLYING_PROBLEM).toBe("A decision on this request is being applied. Wait for it to finish.");
  });
});
