import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ARTIFACTS, runDir } from "@starterkit/shared/aidlc/events";
import { decideG1, decideG2, decideParked, gateTimeout, systemStop, type RunState, type Viewer } from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord } from "@starterkit/shared/aidlc/store";
import { Engine } from "../src/engine";
import { sh } from "../src/proc";
import { git, ORCHESTRATOR } from "../src/git";
import { FileRunStore, type EngineRecord } from "../src/store";
import { stubAgents } from "../src/stub";
import { freshProject } from "./helpers";

/**
 * Design ruling on WB 4 (Option A): the API decides in the store, the engine (the worker) applies the git effect afterwards.
 * Conditions: the decision stores what was approved and git is compared with it; every effect is recorded as its own event
 * and never applied twice (a crash after the merge records it, no second merge); git that moved parks the run, "Changed
 * after the decision", the decision kept and marked not applied. A run made outside the engine is adopted through the
 * RunStore alone.
 */
setDefaultTimeout(300_000);
const RINA: Viewer = { person: "Rina", role: "Owner" }, ANA: Viewer = { person: "Ana", role: "Owner" };
const DIMAS: Viewer = { person: "Dimas", role: "Approver" };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
const FULL = { title: "Add a farewell message", text: "Users get a farewell message with their name when they leave." };

async function setup(name: string) {
  const dir = await freshProject(name);
  const store = new FileRunStore(path.join(`${dir}-home`, "runs"));
  return { dir, store, engine: new Engine({ dir, home: `${dir}-home`, agents: stubAgents(), store }) };
}
/** What the API does for a request: the shared requestRecord, written through the store. */
async function apiSubmit(store: FileRunStore, id: number, t = LIGHT) {
  const out = requestRecord({ id, ...t, requester: "Rina", at: Date.now() });
  await store.create(out.record as EngineRecord, out.events);
}
/** What the API does for a decision: the shared rule on the stored record, saved with its events from the read seq. */
async function apiDecide(store: FileRunStore, id: number, f: (r: RunState) => RunState | null) {
  const rec = (await store.load(id))!;
  const run = f(rec.run);
  if (!run) throw new Error("decision refused");
  const out = recordWith(rec, run);
  await store.save(out.record, out.events, rec.seq);
}
const titles = async (store: FileRunStore, id: number) => (await store.events(id)).events.map((e) => e.title);
const mergesOf = async (dir: string, id: number) => (await git(dir, "log", "main", "--merges", "--format=%s")).out.split("\n").filter((l) => l === `Merge run ${id}: ${LIGHT.title}`).length;

describe("Option A: the worker applies decisions made in the store", () => {
  test("a run made outside the engine: the worker creates its branch and request, records it, and runs it", async () => {
    const { dir, store, engine } = await setup("fx-adopt");
    await apiSubmit(store, 7);
    expect((await engine.advance(7)).stage).toBe("verified");
    expect(await titles(store, 7)).toContain("Run branch created");
    expect((await git(dir, "show", `aidlc/run-7:${runDir(7)}${ARTIFACTS.request}`)).out).toContain("Requested by Rina.");
  });

  test("a start retried after a crash (the branch exists, nothing recorded) is recorded once", async () => {
    const { dir, store, engine } = await setup("fx-start-again");
    await apiSubmit(store, 8);
    await git(dir, "branch", "aidlc/run-8", "main");
    await engine.advance(8);
    expect((await titles(store, 8)).filter((t) => t === "Run branch created")).toHaveLength(1);
  });

  test("G2 approved in the store: the worker merges, once, as its own event", async () => {
    const { dir, store, engine } = await setup("fx-merge");
    await apiSubmit(store, 1);
    await engine.advance(1);
    await apiDecide(store, 1, (r) => decideG2(r, DIMAS, "approve", "Evidence read", Date.now()));
    expect((await store.load(1))!.run).toMatchObject({ stage: "verified", applying: { kind: "merge", by: "Dimas" } });
    expect((await engine.advance(1)).stage).toBe("merged");
    expect(await mergesOf(dir, 1)).toBe(1);
    // The sample project has no deploy settings: the run ends at the merge and says so (kontrak G3 section 1).
    expect((await titles(store, 1)).slice(-3)).toEqual(["G2 approved", "Merged", "No deploy set up"]);
  });

  test("a crash after the merge, before its event: the retry records the merge and does not merge again", async () => {
    const { dir, store, engine } = await setup("fx-crash");
    await apiSubmit(store, 1);
    await engine.advance(1);
    await apiDecide(store, 1, (r) => decideG2(r, DIMAS, "approve", "Evidence read", Date.now()));
    await git(dir, "checkout", "-q", "main");
    await git(dir, ...ORCHESTRATOR, "merge", "-q", "--no-ff", "-m", `Merge run 1: ${LIGHT.title}`, "aidlc/run-1");
    expect((await engine.advance(1)).stage).toBe("merged");
    expect(await mergesOf(dir, 1)).toBe(1);
    expect((await titles(store, 1)).filter((t) => t === "Merged")).toHaveLength(1);
  });

  test("a run parked with its approved merge pending waits for a person: a step merges nothing", async () => {
    const { dir, store, engine } = await setup("fx-parked");
    await apiSubmit(store, 1);
    await engine.advance(1);
    await apiDecide(store, 1, (r) => decideG2(r, DIMAS, "approve", "Evidence read", Date.now()));
    await apiDecide(store, 1, (r) => systemStop(r, "stepFailed", "It was tried several times and failed each time.", Date.now()));
    expect(await engine.step(1)).toMatchObject({ more: false, run: { stage: "parked", applying: { kind: "merge" } } });
    expect(await mergesOf(dir, 1)).toBe(0);
    await apiDecide(store, 1, (r) => decideParked(r, { person: "Sari", role: "Admin" }, "resume", "", Date.now()));
    expect((await engine.advance(1)).stage).toBe("merged");
  });

  test("code that moved after G2 is not merged: the run parks for an Approver, the decision marked not applied", async () => {
    const { dir, store, engine } = await setup("fx-moved");
    await apiSubmit(store, 1);
    await engine.advance(1);
    await apiDecide(store, 1, (r) => decideG2(r, DIMAS, "approve", "Evidence read", Date.now()));
    await git(dir, "checkout", "-q", "aidlc/run-1");
    writeFileSync(path.join(dir, "src", "late.ts"), "export const late = true;\n");
    await git(dir, "add", "-A");
    await git(dir, "-c", "user.name=someone", "-c", "user.email=someone@example.test", "commit", "-q", "-m", "late change");
    const r = await engine.advance(1);
    expect(r).toMatchObject({ stage: "parked", parkCause: "changed", applying: null });
    expect(await mergesOf(dir, 1)).toBe(0);
    const ev = (await store.events(1)).events;
    expect(ev.at(-2)).toMatchObject({ title: "G2 approval not applied" });
    expect(ev.at(-1)!.card).toMatchObject({ what: "Changed after the decision.", causedBy: "system" });
    expect(ev.at(-1)!.card!.cause).toMatch(/Dimas approved G2.*src\/late\.ts/);
  });

  test("a Goal Baseline changed after G1 is not locked: the run parks for an Owner and G1 is asked again on the new version", async () => {
    const { dir, store, engine } = await setup("fx-baseline");
    await apiSubmit(store, 1, FULL);
    const atG1 = await engine.advance(1);
    expect(atG1.stage).toBe("g1");
    await apiDecide(store, 1, (r) => decideG1(r, ANA, "approve", "", Date.now()));
    expect((await store.load(1))!.run.applying).toEqual({ kind: "lock", version: atG1.baselineVersion, by: "Ana" });
    await git(dir, "checkout", "-q", "aidlc/run-1");
    writeFileSync(path.join(dir, runDir(1), ARTIFACTS.goalBaseline), "# Changed after G1\n");
    await git(dir, "add", "-A");
    await git(dir, "-c", "user.name=someone", "-c", "user.email=someone@example.test", "commit", "-q", "-m", "edit baseline");
    const r = await engine.advance(1);
    expect(r).toMatchObject({ stage: "parked", parkCause: "changed" });
    expect((await titles(store, 1)).at(-2)).toBe("G1 approval not applied");
    await apiDecide(store, 1, (x) => decideParked(x, RINA, "resume", "Read the new baseline.", Date.now()));
    const back = (await store.load(1))!.run;
    expect(back.stage).toBe("g1");
    expect(back.baselineVersion).not.toBe(atG1.baselineVersion);
    expect(back.baselineVersion).toMatch(/^[0-9a-f]{64}$/);
  });

  test("a new plan for a run whose G1 went past its time waits at G1 again: no code before a person approves", async () => {
    const { dir, store, engine } = await setup("fx-replan-g1");
    await apiSubmit(store, 1, FULL);
    expect((await engine.advance(1)).stage).toBe("g1");
    for (let i = 0; i < 2; i++) await apiDecide(store, 1, (r) => gateTimeout(r, Date.now()));
    await apiDecide(store, 1, (r) => decideParked(r, RINA, "replan", "Keep it to one line.", Date.now()));
    const again = await engine.advance(1);
    expect(again).toMatchObject({ stage: "g1", baselineVersion: expect.stringMatching(/^[0-9a-f]{64}$/) });
    const seen = await titles(store, 1);
    expect(seen.filter((t) => t === "Goal Baseline, spec and acceptance tests ready")).toHaveLength(2);
    for (const code of ["Acceptance tests locked", "Replan ready", "Code and self-tests pushed"]) expect(seen).not.toContain(code);
    expect((await git(dir, "diff", "--name-only", "main..aidlc/run-1", "--", "src")).out.trim()).toBe("");
    await apiDecide(store, 1, (r) => decideG1(r, ANA, "approve", "", Date.now()));
    expect((await engine.advance(1)).stage).toBe("verified");
  });
});

/**
 * PRD 0.17 section 7, "Bentrok saat merge": two runs change the same file; the first merges, the second's change no longer
 * fits main. main is never touched, nothing is half merged, the G2 approval lapses and the run parks (mergeConflict) with a
 * card; trying again restarts the run's branch from the latest main, keeping the run's own files.
 */
describe("merge conflict: two runs change the same file", () => {
  const OTHER = {
    "src/farewell.ts": "export function farewell(name: string): string {\n  return `See you, ${name}`;\n}\n",
    "test/farewell.test.ts": 'import { expect, test } from "bun:test";\nimport { farewell } from "../src/farewell";\n\ntest("says see you by name", () => {\n  expect(farewell("Ana")).toBe("See you, Ana");\n});\n',
  };
  async function twoRuns(name: string) {
    const { dir, store, engine } = await setup(name);
    const second = new Engine({ dir, home: `${dir}-home`, agents: stubAgents({ good: OTHER }), store });
    await apiSubmit(store, 1);
    await apiSubmit(store, 2);
    await engine.advance(1);
    expect((await second.advance(2)).stage).toBe("verified");
    await apiDecide(store, 1, (r) => decideG2(r, DIMAS, "approve", "Evidence read", Date.now()));
    await apiDecide(store, 2, (r) => decideG2(r, DIMAS, "approve", "Evidence read", Date.now()));
    expect((await engine.advance(1)).stage).toBe("merged");
    return { dir, store, second };
  }

  test("the second run parks with mergeConflict and a card; main and the working copy are untouched", async () => {
    const { dir, store, second } = await twoRuns("fx-conflict");
    const main = (await git(dir, "rev-parse", "main")).out.trim();
    const r = await second.advance(2);
    expect(r).toMatchObject({ stage: "parked", parkCause: "mergeConflict", applying: null });
    expect((await git(dir, "rev-parse", "main")).out.trim()).toBe(main);
    expect((await git(dir, "status", "--porcelain")).out.trim()).toBe("");
    expect((await git(dir, "show", "main:src/farewell.ts")).out).toMatch(/Goodbye/);
    const ev = (await store.events(2)).events;
    expect(ev.at(-2)).toMatchObject({ title: "G2 approval not applied" });
    expect(ev.at(-1)!.card).toMatchObject({ what: "This change clashes with another run that is already in the app.", causedBy: "system" });
    expect(ev.at(-1)!.card!.cause).toMatch(/src\/farewell\.ts/);
  });

  test.each([["another place", "Rule A: one.\n\nx\n\ny\n\nRule B: other.\n", true], ["the same place", "Rule A: 3.\n\nx\n\ny\n\nRule B: two.\n", false]] as const)(
    "the product rule its plan changed comes along when main changed %s of the PRD", async (where, onMain, fits) => {
      const PRD = "docs/product/prd.md", rules = (a: string, b: string) => `Rule A: ${a}.\n\nx\n\ny\n\nRule B: ${b}.\n`;
      const { dir, store, engine } = await setup(`fx-rules-${fits}`), stub = stubAgents({ good: OTHER });
      const commit = async (text: string) => {
        mkdirSync(path.join(dir, "docs/product"), { recursive: true });
        writeFileSync(path.join(dir, PRD), text);
        await git(dir, "add", PRD);
        await git(dir, ...ORCHESTRATOR, "commit", "-q", "-m", "rules");
      };
      await commit(rules("one", "two"));
      const second = new Engine({ dir, home: `${dir}-home`, store, agents: { ...stub, planner: async (i) => {
        const done = await stub.planner(i);
        if (i.attempt === 1) writeFileSync(path.join(i.dir, PRD), rules("2", "two"));
        return done;
      } } });
      await apiSubmit(store, 1);
      await apiSubmit(store, 2, FULL);
      await engine.advance(1);
      const asked = await second.advance(2);
      await apiDecide(store, 2, (r) => decideG1(r, RINA, "approve", "", Date.now(), asked.baselineVersion!));
      expect((await second.advance(2)).stage).toBe("verified");
      await apiDecide(store, 1, (r) => decideG2(r, DIMAS, "approve", "Evidence read", Date.now()));
      await apiDecide(store, 2, (r) => decideG2(r, DIMAS, "approve", "Evidence read", Date.now()));
      expect((await engine.advance(1)).stage).toBe("merged");
      const side = `${dir}-side`;
      await git(dir, "worktree", "add", "-q", "--detach", side, "main");
      writeFileSync(path.join(side, PRD), onMain);
      await git(side, ...ORCHESTRATOR, "commit", "-q", "-am", `rules by hand in ${where}`);
      await git(side, "update-ref", "refs/heads/main", "HEAD");
      expect((await second.advance(2)).parkCause).toBe("mergeConflict");
      await apiDecide(store, 2, (x) => decideParked(x, DIMAS, "resume", "", Date.now()));
      const r = await second.advance(2), held = (await git(dir, "show", `aidlc/run-2:${PRD}`)).stdout;
      // Both rules, or main's own and the plan asked again: never the code of a rule the PRD does not hold.
      expect([r.stage, held]).toEqual(fits ? ["verified", rules("2", "other")] : ["g1", onMain]);
    });

  test("trying again restarts the branch from the latest main, keeps the run's files, and can merge after a new G2", async () => {
    const { dir, store, second } = await twoRuns("fx-conflict-again");
    await second.advance(2);
    await apiDecide(store, 2, (x) => decideParked(x, DIMAS, "resume", "Build it again on the new version.", Date.now()));
    expect((await store.load(2))!.run).toMatchObject({ stage: "building", applying: { kind: "rebase" } });
    const r = await second.advance(2);
    expect(r.stage).toBe("verified");
    expect(await titles(store, 2)).toContain("Run branch restarted from main");
    const main = (await git(dir, "rev-parse", "main")).out.trim();
    expect((await git(dir, "merge-base", "main", "aidlc/run-2")).out.trim()).toBe(main);
    expect((await git(dir, "show", `aidlc/run-2:${runDir(2)}${ARTIFACTS.request}`)).out).toContain("Requested by Rina.");
    // The computer may go off at any moment of it: the branch never stood on a commit without the run's own files.
    const stood = (await git(dir, "reflog", "show", "--format=%H", "aidlc/run-2")).out.trim().split(/\r?\n/);
    expect(stood).toContain((await git(dir, "rev-parse", "aidlc/run-2")).out.trim());
    const without: string[] = [];
    // The oldest one is where the branch was made, before the run wrote anything.
    for (const c of stood.slice(0, -1)) if ((await sh(["git", "cat-file", "-e", `${c}:${runDir(2)}${ARTIFACTS.request}`], dir)).exit !== 0) without.push(c);
    expect(without).toEqual([]);
    await apiDecide(store, 2, (x) => decideG2(x, DIMAS, "approve", "Evidence read again", Date.now()));
    expect((await second.advance(2)).stage).toBe("merged");
    expect((await git(dir, "show", "main:src/farewell.ts")).out).toMatch(/See you/);
  });
});

describe("step: one unit of work per worker job (WB 5)", () => {
  test("each step makes one transition and is saved; stepping until no more work ends where advance ends", async () => {
    const { store, engine } = await setup("fx-step");
    await apiSubmit(store, 9);
    const first = await engine.step(9);
    expect(first.more).toBe(true);
    expect(await titles(store, 9)).toContain("Run branch created");
    expect(first.run.stage).toBe("intake"); // the start effect alone, nothing after it
    const stages = [first.run.stage];
    let out = first;
    for (let i = 0; out.more && i < 60; i++) { out = await engine.step(9); stages.push(out.run.stage); }
    expect(out.more).toBe(false);
    expect(out.run.stage).toBe("verified");
    expect(stages).toContain("triage");
    expect(stages).toContain("building");
    expect((await engine.step(9)).more).toBe(false); // waiting for G2: nothing to do
  });
});
