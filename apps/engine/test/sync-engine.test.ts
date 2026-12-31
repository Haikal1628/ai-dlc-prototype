import { describe, expect, setDefaultTimeout, test } from "bun:test";
import path from "node:path";
import { decideG2, type RunState, type Viewer } from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord } from "@starterkit/shared/aidlc/store";
import { Engine } from "../src/engine";
import { rmSync } from "node:fs";
import { git, ORCHESTRATOR } from "../src/git";
import { withMergeLock } from "../src/lock";
import { FileRunStore, type EngineRecord } from "../src/store";
import { stubAgents, type StubScript } from "../src/stub";
import { freshProject } from "./helpers";

/**
 * Sync before merge (PRD section 7; kontrak-agent-0.79 section 2; pesanan B1). Two runs pass on their own and are approved
 * back to back. The first merges. The second finds main moved: its branch takes the latest main, CI and QA run again, and
 * it merges on the approval already given when no file overlaps, or waits for a new final approval when one does.
 */
setDefaultTimeout(300_000);
const DIMAS: Viewer = { person: "Dimas", role: "Approver" };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
const GOODBYE = "export function farewell(name: string): string {\n  return `Goodbye, ${name}`;\n}\n";
const WAVE = {
  "src/wave.ts": "export function wave(name: string): string {\n  return `Waves at ${name}`;\n}\n",
  "test/wave.test.ts": 'import { expect, test } from "bun:test";\nimport { wave } from "../src/wave";\n\ntest("waves by name", () => {\n  expect(wave("Ana")).toBe("Waves at Ana");\n});\n',
};

async function submit(store: FileRunStore, id: number) {
  const out = requestRecord({ id, ...LIGHT, requester: "Rina", at: Date.now() });
  await store.create(out.record as EngineRecord, out.events);
}
async function decide(store: FileRunStore, id: number, f: (r: RunState) => RunState | null) {
  const rec = (await store.load(id))!;
  const run = f(rec.run);
  if (!run) throw new Error("decision refused");
  const out = recordWith(rec, run);
  await store.save(out.record, out.events, rec.seq);
}
const titles = async (store: FileRunStore, id: number) => (await store.events(id)).events.map((e) => e.title);

/** Run 1 (the sample farewell) and run 2 (`second`) both verified and approved; run 1 merged first. */
async function twoApproved(name: string, second: StubScript) {
  const dir = await freshProject(name);
  const home = `${dir}-home`, store = new FileRunStore(path.join(home, "runs"));
  const one = new Engine({ dir, home, agents: stubAgents(), store });
  const two = new Engine({ dir, home, agents: stubAgents(second), store });
  await submit(store, 1);
  await submit(store, 2);
  await one.advance(1);
  expect((await two.advance(2)).stage).toBe("verified");
  for (const id of [1, 2]) await decide(store, id, (r) => decideG2(r, DIMAS, "approve", "Evidence read", Date.now()));
  expect((await one.advance(1)).stage).toBe("merged");
  return { dir, store, two };
}

describe("sync before merge: main moved after the second run was checked", () => {
  test("no file overlaps: synced, CI and QA run again, merged on the approval already given", async () => {
    const { dir, store, two } = await twoApproved("sync-disjoint", { good: WAVE });
    const r = await two.advance(2);
    expect(r).toMatchObject({ stage: "merged", synced: null });
    const t = await titles(store, 2);
    const synced = t.indexOf("Synced with main");
    expect(synced).toBeGreaterThan(-1);
    expect(t.indexOf("CI green", synced)).toBeGreaterThan(synced);
    expect(t.indexOf("QA verdict: PASS", synced)).toBeGreaterThan(synced);
    const after = t.indexOf("Merging after the sync", synced);
    expect(after).toBeGreaterThan(t.indexOf("QA verdict: PASS", synced));
    expect(t.indexOf("Merged", after)).toBeGreaterThan(after);
    // main has both changes, and no second final approval was asked
    expect((await git(dir, "show", "main:src/wave.ts")).out).toMatch(/Waves at/);
    expect((await git(dir, "show", "main:src/farewell.ts")).out).toMatch(/Goodbye/);
    expect(t.filter((x) => x === "G2 approved")).toHaveLength(1);
  });

  test("a file overlaps without a clash: re-checked, then the final approval is asked again; a new approval merges", async () => {
    const { dir, store, two } = await twoApproved("sync-overlap", { good: { ...WAVE, "src/farewell.ts": GOODBYE } });
    const main = (await git(dir, "rev-parse", "main")).out.trim();
    const r = await two.advance(2);
    expect(r).toMatchObject({ stage: "verified", applying: null, synced: { overlap: ["src/farewell.ts"] } });
    const t = await titles(store, 2);
    expect(t.indexOf("Final approval asked again")).toBeGreaterThan(t.lastIndexOf("QA verdict: PASS"));
    expect(t).not.toContain("Merging after the sync");
    expect((await git(dir, "rev-parse", "main")).out.trim()).toBe(main); // nothing merged on the old approval
    // G2 is now bound to the commit QA checked after the sync, which holds main
    await git(dir, "merge-base", "--is-ancestor", main, r.reviewSha!); // throws unless main is in it
    await decide(store, 2, (x) => decideG2(x, DIMAS, "approve", "Read the new evidence", Date.now()));
    expect((await two.advance(2)).stage).toBe("merged");
    expect((await git(dir, "show", "main:src/wave.ts")).out).toMatch(/Waves at/);
  });

  test("QA fails after the sync: the fix is checked again and waits for a new final approval, never merged on the old one", async () => {
    const { dir, store, two } = await twoApproved("sync-qa-fail", { good: WAVE, qa: [{ verdict: "PASS" }, { verdict: "FAIL" }, { verdict: "PASS" }] });
    const main = (await git(dir, "rev-parse", "main")).out.trim();
    const r = await two.advance(2);
    expect(r).toMatchObject({ stage: "verified", applying: null, synced: null, verdict: "PASS" });
    expect(await titles(store, 2)).not.toContain("Merging after the sync");
    expect((await git(dir, "rev-parse", "main")).out.trim()).toBe(main);
  });

  test("after the sync QA reads only this run's change, not what reached main meanwhile", async () => {
    const dir = await freshProject("sync-diff");
    const home = `${dir}-home`, store = new FileRunStore(path.join(home, "runs"));
    const seen: string[] = [];
    const agents = stubAgents({ good: WAVE }), qa = agents.qa.bind(agents);
    agents.qa = async (i) => { seen.push(i.diff ?? ""); return qa(i); };
    const one = new Engine({ dir, home, agents: stubAgents(), store }), two = new Engine({ dir, home, agents, store });
    await submit(store, 1);
    await submit(store, 2);
    await one.advance(1);
    await two.advance(2);
    for (const id of [1, 2]) await decide(store, id, (r) => decideG2(r, DIMAS, "approve", "Evidence read", Date.now()));
    await one.advance(1);
    expect((await two.advance(2)).stage).toBe("merged");
    expect(seen).toHaveLength(2);
    expect(seen.at(-1)).toContain("src/wave.ts");
    expect(seen.at(-1)).not.toContain("src/farewell.ts");
  });

  test("a merge reached after the sync is pushed like any G2 merge", async () => {
    const dir = await freshProject("sync-push");
    const bare = `${dir}-remote.git`;
    rmSync(bare, { recursive: true, force: true });
    await git(dir, "init", "-q", "--bare", bare);
    await git(dir, "remote", "add", "origin", bare);
    const home = `${dir}-home`, store = new FileRunStore(path.join(home, "runs"));
    const one = new Engine({ dir, home, agents: stubAgents(), store, pushTo: "origin" });
    const two = new Engine({ dir, home, agents: stubAgents({ good: WAVE }), store, pushTo: "origin" });
    await submit(store, 1);
    await submit(store, 2);
    await one.advance(1);
    await two.advance(2);
    for (const id of [1, 2]) await decide(store, id, (r) => decideG2(r, DIMAS, "approve", "Evidence read", Date.now()));
    await one.advance(1);
    expect((await two.advance(2)).stage).toBe("merged");
    expect((await git(bare, "rev-parse", "main")).out.trim()).toBe((await git(dir, "rev-parse", "main")).out.trim());
    expect((await titles(store, 2)).filter((t) => t === "Pushed to the remote")).toHaveLength(1);
    rmSync(bare, { recursive: true, force: true });
  });

  test("a sync whose save was lost (a crash after the git merge) is recorded from git, not read as commits after G2", async () => {
    const { dir, store, two } = await twoApproved("sync-crash", { good: WAVE });
    await git(dir, "checkout", "-q", "aidlc/run-2");
    await git(dir, ...ORCHESTRATOR, "merge", "-q", "--no-ff", "-m", "Run 2: synced with main", "main");
    const main = (await git(dir, "rev-parse", "main")).out.trim();
    const r = await two.advance(2);
    expect(r.stage).toBe("merged");
    const t = await titles(store, 2);
    expect(t.filter((x) => x === "Synced with main")).toHaveLength(1);
    expect(t).not.toContain("G2 approval not applied");
    // From the recorded sync on, the run's own change is measured against the main it took, not the old fork.
    expect((await store.load(2))!.base).toBe(main);
  });

  test("the merge waits while another merge on the repository holds the lock", async () => {
    const { dir, store, two } = await twoApproved("sync-held", { good: WAVE });
    let release!: () => void;
    const held = new Promise<void>((r) => { release = r; });
    const other = withMergeLock(dir, () => held);
    await new Promise((r) => setTimeout(r, 50));
    const step = two.advance(2);
    await new Promise((r) => setTimeout(r, 600));
    expect(await titles(store, 2)).not.toContain("Synced with main");
    release();
    await other;
    expect((await step).stage).toBe("merged");
  });

  test("main did not move: merged at once, no sync", async () => {
    const dir = await freshProject("sync-none");
    const home = `${dir}-home`, store = new FileRunStore(path.join(home, "runs"));
    const engine = new Engine({ dir, home, agents: stubAgents(), store });
    await submit(store, 1);
    await engine.advance(1);
    await decide(store, 1, (r) => decideG2(r, DIMAS, "approve", "Evidence read", Date.now()));
    expect((await engine.advance(1)).stage).toBe("merged");
    expect(await titles(store, 1)).not.toContain("Synced with main");
  });
});

describe("one merge at a time per repository", () => {
  test("a second merge waits for the first to let go of the lock", async () => {
    const dir = await freshProject("sync-lock");
    const order: string[] = [];
    const held = Promise.withResolvers<void>(), entered = Promise.withResolvers<void>();
    const first = withMergeLock(dir, async () => { order.push("first in"); entered.resolve(); await held.promise; order.push("first out"); });
    // Finding the lock's place starts git, which takes as long as it takes: the first one says itself when it is in.
    await Promise.race([entered.promise, first]);
    const second = withMergeLock(dir, async () => { order.push("second in"); }, { pollMs: 10 });
    await new Promise((r) => setTimeout(r, 1_000));
    expect(order).toEqual(["first in"]);
    held.resolve();
    await Promise.all([first, second]);
    expect(order).toEqual(["first in", "first out", "second in"]);
  });

  test("a lock left by a process that is gone is taken over", async () => {
    const dir = await freshProject("sync-lock-stale");
    const { lockPath } = await import("../src/lock");
    const { mkdirSync, writeFileSync } = await import("node:fs");
    const p = await lockPath(dir);
    mkdirSync(p, { recursive: true });
    writeFileSync(path.join(p, "pid"), "999999999");
    let ran = false;
    await withMergeLock(dir, async () => { ran = true; }, { pollMs: 10 });
    expect(ran).toBe(true);
  });

  test("a lock older than any merge is taken over even when its PID belongs to a live process (a reused PID)", async () => {
    const dir = await freshProject("sync-lock-old");
    const { lockPath, LOCK_MAX_AGE_MS } = await import("../src/lock");
    const { mkdirSync, utimesSync, writeFileSync } = await import("node:fs");
    const p = await lockPath(dir);
    mkdirSync(p, { recursive: true });
    writeFileSync(path.join(p, "pid"), String(process.pid));
    const old = (Date.now() - LOCK_MAX_AGE_MS - 60_000) / 1000;
    utimesSync(p, old, old);
    let ran = false;
    await withMergeLock(dir, async () => { ran = true; }, { pollMs: 10, waitMs: 1_000 });
    expect(ran).toBe(true);
  });

  test("a lock a live process holds is waited for, and the wait ends with an error past its limit", async () => {
    const dir = await freshProject("sync-lock-live");
    const { lockPath } = await import("../src/lock");
    const { mkdirSync, writeFileSync } = await import("node:fs");
    const p = await lockPath(dir);
    mkdirSync(p, { recursive: true });
    writeFileSync(path.join(p, "pid"), String(process.pid));
    let ran = false;
    const out = await withMergeLock(dir, async () => { ran = true; }, { pollMs: 10, waitMs: 100 }).catch((e: Error) => e.message);
    expect(out).toBe("Another merge on this repository did not finish in time.");
    expect(ran).toBe(false);
  });
});
