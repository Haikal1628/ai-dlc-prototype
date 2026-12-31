import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { runCost, runCostText, type RunState, type Viewer } from "@starterkit/shared/aidlc/run";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import type { Agents } from "../src/agents";
import { Engine } from "../src/engine";
import { git, ORCHESTRATOR } from "../src/git";
import type { RunStore } from "@starterkit/shared/aidlc/store";
import type { CiRun } from "../src/ci";
import type { QaOut } from "../src/agents";
import { FileRunStore, type EngineRecord } from "../src/store";
import { stubAgents } from "../src/stub";
import { freshProject } from "./helpers";

/**
 * Design ruling E5.2b (option A): the store is the only source of truth for run state, decisions and events; git holds
 * code and artifacts. Conditions: the evidence bundle carries the event log exported at G2 with its hash; a step applied to
 * git but never recorded is retried in the open with both costs counted; G1 and G2 are checked against git when decided.
 */
setDefaultTimeout(300_000);
const RINA: Viewer = { person: "Rina", role: "Owner" };
const DIMAS: Viewer = { person: "Dimas", role: "Approver" };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
const FULL = { title: "Add a farewell message", text: "Users get a farewell message with their name when they leave." };

/** A store whose next `failAt`-th save throws after nothing was written, as a database that went away would. */
class FailingStore implements RunStore<CiRun, QaOut> {
  saves = 0;
  constructor(private readonly inner: RunStore<CiRun, QaOut>, public failAt: number | null) {}
  ids() { return this.inner.ids(); }
  load(id: number) { return this.inner.load(id); }
  create(rec: EngineRecord, e: RunEvent[]) { return this.inner.create(rec, e); }
  events(id: number, a?: { at?: number; seq?: number }) { return this.inner.events(id, a); }
  async save(rec: EngineRecord, e: RunEvent[], expected: number) {
    if (++this.saves === this.failAt) throw new Error("The database is not answering.");
    return this.inner.save(rec, e, expected);
  }
}
/** Stub agents whose Builder costs $0.25 a call, so a lost call shows in the run's cost. */
function paidBuilder(): Agents {
  const a = stubAgents();
  return { ...a, async builder(i) { const out = await a.builder(i); return { ...out, meter: { cost: 0.25, ms: 5 } }; } };
}
async function setup(name: string, agents: Agents = stubAgents()) {
  const dir = await freshProject(name);
  const home = `${dir}-home`;
  const store = new FileRunStore(path.join(home, "runs"));
  return { dir, home, store, engine: new Engine({ dir, home, agents, store }) };
}

describe("engine: the store is the source of truth (E5.2b)", () => {
  test("state and events live in the store; git holds no state.json; since() reads the store", async () => {
    const { dir, store, engine } = await setup("store-truth");
    const id = (await engine.submit(RINA, LIGHT.title, LIGHT.text)).id;
    expect((await engine.advance(id)).stage).toBe("verified");
    const rec = (await store.load(id))!;
    expect(rec.run.stage).toBe("verified");
    expect((await git(dir, "ls-tree", "-r", "--name-only", `aidlc/run-${id}`)).out).not.toMatch(/state\.json/);
    expect(rec.head).toBe((await git(dir, "rev-parse", `aidlc/run-${id}`)).out.trim());
    expect((await engine.since(id, {})).events).toEqual((await store.events(id)).events);
    expect(await engine.runs()).toEqual([id]);
  });

  test("at G2 the evidence bundle carries events.jsonl exported from the store, with its sha256 recorded", async () => {
    const { dir, store, engine } = await setup("store-export");
    const id = (await engine.submit(RINA, LIGHT.title, LIGHT.text)).id;
    await engine.advance(id);
    const rec = (await store.load(id))!;
    const file = readFileSync(path.join(dir, `.aidlc/runs/${id}/events.jsonl`));
    expect(rec.exported?.sha256).toBe(createHash("sha256").update(file).digest("hex"));
    expect(file.toString().trim().split("\n")).toHaveLength(rec.exported!.seq);
    expect(readFileSync(path.join(dir, `.aidlc/runs/${id}/evidence.md`), "utf8")).toContain(rec.exported!.sha256);
  });

  test("a step applied to git but not recorded is undone and retried in the open; the run's cost counts both calls", async () => {
    const dir = await freshProject("store-retry");
    const home = `${dir}-home`;
    const failing = new FailingStore(new FileRunStore(path.join(home, "runs")), null);
    const engine = new Engine({ dir, home, agents: paidBuilder(), store: failing });
    const id = (await engine.submit(RINA, LIGHT.title, LIGHT.text)).id;
    failing.saves = 0;
    failing.failAt = 4; // saves 1-2: intake, triage; 3: the Builder started; 4: its step, already applied to git
    expect(await engine.advance(id).then(() => "ok", (e: Error) => e.message)).toMatch(/not answering/);
    failing.failAt = null;
    const r: RunState = await engine.advance(id);
    expect(r.stage).toBe("verified");
    const retried = r.log.find((e) => e.title === "Step retried");
    expect(retried).toMatchObject({ actor: "Orchestrator", cost: 0.25 });
    expect(runCost(r)).toBeCloseTo(0.5);
    const { events } = await engine.since(id, {});
    expect(events.find((e) => e.title === "Step retried")).toMatchObject({ source: "system", basis: "evidence" });
  });

  test("a process that dies during a reviewer's call leaves its diff file: the next load removes it, nothing commits it, the run goes on", async () => {
    const dir = await freshProject("store-diff-left");
    const home = `${dir}-home`;
    const a = paidBuilder();
    // The QA call "dies" after the Claude adapter wrote the diff it reads (claude.ts).
    const dying = new Engine({ dir, home, agents: { ...a, qa: (i) => { writeFileSync(path.join(i.dir, i.runDir, "change.diff"), "diff --git a/x b/x\n"); return new Promise(() => {}); } } });
    const id = (await dying.submit(RINA, LIGHT.title, LIGHT.text)).id;
    void dying.advance(id);
    const store = new FileRunStore(path.join(home, "runs"));
    for (let i = 0; i < 2_000 && (await store.load(id))?.open?.agent !== "QA"; i++) await Bun.sleep(25);
    for (let i = 0; i < 2_000 && !existsSync(path.join(dir, `.aidlc/runs/${id}/change.diff`)); i++) await Bun.sleep(25);
    expect((await store.load(id))?.open).toEqual({ agent: "QA", attempt: 1 });
    expect(existsSync(path.join(dir, `.aidlc/runs/${id}/change.diff`))).toBe(true);
    // Loading the run cleans what git does not track (checkout: reset and clean) before anything is applied.
    const next = new Engine({ dir, home, agents: a });
    const r = await next.advance(id);
    expect(r.stage).toBe("verified");
    expect(existsSync(path.join(dir, `.aidlc/runs/${id}/change.diff`))).toBe(false);
    expect((await git(dir, "log", "--all", "--name-only", "--format=")).out).not.toContain("change.diff");
  });

  test("a process that dies during an agent call: the next load logs the step as interrupted, cost unknown, and the run's cost becomes a lower bound", async () => {
    const dir = await freshProject("store-interrupt");
    const home = `${dir}-home`;
    const a = paidBuilder();
    // The first engine's Builder never returns: the process "dies" there. Its Builder had been paid $0.25 before.
    const dying = new Engine({ dir, home, agents: { ...a, builder: () => new Promise(() => {}) } });
    const id = (await dying.submit(RINA, LIGHT.title, LIGHT.text)).id;
    void dying.advance(id);
    const store = new FileRunStore(path.join(home, "runs"));
    for (let i = 0; i < 2_000 && (await store.load(id))?.open == null; i++) await Bun.sleep(25);
    expect((await store.load(id))?.open).toEqual({ agent: "Builder", attempt: 1 });
    const tries: unknown[] = [];
    const next = new Engine({ dir, home, agents: { ...a, builder: (i) => { tries.push([i.attempt, i.tries]); return a.builder(i); } } });
    const r = await next.advance(id);
    expect(r.stage).toBe("verified");
    expect(tries).toEqual([[2, 1]]); // the second call, and still the first try
    expect(r.log.find((e) => e.title === "Step interrupted, cost unknown")?.text).toMatch(/Software Engineer, attempt 1/);
    expect(r.costLowerBound).toBe(true);
    expect(runCostText(r)).toBe("at least $0.25");
    expect(r.log.some((e) => e.title === "Step retried")).toBe(false);
    expect(readFileSync(path.join(dir, `.aidlc/runs/${id}/evidence.md`), "utf8")).toContain("at least $0.25");
    const started = (await next.since(id, {})).events.filter((e) => e.title === "Step started");
    expect(started.map((e) => e.text)).toEqual(expect.arrayContaining(["Builder, attempt 1.", "Builder, attempt 2."]));
  });

  test("G1 and G2 are checked against git at decision time", async () => {
    const { dir, engine } = await setup("store-git-check");
    const id = (await engine.submit(RINA, FULL.title, FULL.text)).id;
    const g1 = await engine.advance(id);
    expect(g1.stage).toBe("g1");
    writeFileSync(path.join(dir, `.aidlc/runs/${id}/goal-baseline.md`), "# Goal Baseline\n\nSomething else.\n");
    await git(dir, "add", "-A");
    await git(dir, ...ORCHESTRATOR, "commit", "-q", "-m", "edited outside the engine");
    expect(await engine.decideG1(id, RINA, "approve", "", g1.baselineVersion!).then(() => "ok", (e: Error) => e.message)).toMatch(/Goal Baseline in git/);

    const b = await setup("store-git-check-g2");
    const id2 = (await b.engine.submit(RINA, LIGHT.title, LIGHT.text)).id;
    expect((await b.engine.advance(id2)).stage).toBe("verified");
    writeFileSync(path.join(b.dir, "src/greet.ts"), "export const greet = (n: string) => `Hey ${n}`;\n");
    await git(b.dir, "add", "-A");
    await git(b.dir, ...ORCHESTRATOR, "commit", "-q", "-m", "code changed after QA");
    expect(await b.engine.decideG2(id2, DIMAS, "approve", "ok").then(() => "ok", (e: Error) => e.message)).toMatch(/code changed after QA/);
  });
});
