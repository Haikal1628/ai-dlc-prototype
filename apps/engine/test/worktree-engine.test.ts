import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import path from "node:path";
import { decideG2, type RunState, type Viewer } from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord } from "@starterkit/shared/aidlc/store";
import { Engine } from "../src/engine";
import { freeLocks, git } from "../src/git";
import { sh } from "../src/proc";
import { FileRunStore, type EngineRecord } from "../src/store";
import { stubAgents, type StubScript } from "../src/stub";
import { freshProject } from "./helpers";

/**
 * A working folder per run (kontrak-agent-0.79 section 4, pesanan B3): with `worktrees` set, each run works in its own git
 * worktree on its branch, so two runs of one project build at the same time; main moves only by the merge, under the merge
 * lock, and the project's own working copy is left alone.
 */
setDefaultTimeout(120_000);
const DIMAS: Viewer = { person: "Dimas", role: "Approver" };
const ADMIN: Viewer = { person: "Sari", role: "Admin" };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
const FULL = { title: "Add a farewell message", text: "Users get a farewell message with their name when they leave." };
const WAVE = {
  "src/wave.ts": "export function wave(name: string): string {\n  return `Waves at ${name}`;\n}\n",
  "test/wave.test.ts": 'import { expect, test } from "bun:test";\nimport { wave } from "../src/wave";\n\ntest("waves by name", () => {\n  expect(wave("Ana")).toBe("Waves at Ana");\n});\n',
};

async function project(name: string) {
  const dir = await freshProject(name);
  const home = `${dir}-home`, worktrees = path.join(home, "work"), store = new FileRunStore(path.join(home, "runs"));
  const engine = (script: StubScript = {}) => new Engine({ dir, home, agents: stubAgents(script), store, worktrees });
  const submit = async (id: number, need: { title: string; text: string } = LIGHT) => {
    const out = requestRecord({ id, ...need, requester: "Rina", at: Date.now() });
    await store.create(out.record as EngineRecord, out.events);
  };
  const approve = async (id: number) => {
    const rec = (await store.load(id))!;
    const out = recordWith(rec, decideG2(rec.run, DIMAS, "approve", "Evidence read", Date.now()) as RunState);
    await store.save(out.record, out.events, rec.seq);
  };
  return { dir, home, worktrees, store, engine, submit, approve, folder: (id: number) => path.join(worktrees, `run-${id}`) };
}

describe("a working folder per run", () => {
  test("two runs of one project build at the same time, each in its own folder; the project's working copy stays as it was", async () => {
    const p = await project("wt-two");
    const before = { head: (await git(p.dir, "rev-parse", "HEAD")).out.trim(), status: (await git(p.dir, "status", "--porcelain")).out };
    await p.submit(1);
    await p.submit(2);
    const [one, two] = await Promise.all([p.engine().advance(1), p.engine({ good: WAVE }).advance(2)]);
    expect([one.stage, two.stage]).toEqual(["verified", "verified"]);
    expect(existsSync(path.join(p.folder(1), "src/farewell.ts"))).toBe(true);
    expect(existsSync(path.join(p.folder(1), "src/wave.ts"))).toBe(false);
    expect(existsSync(path.join(p.folder(2), "src/wave.ts"))).toBe(true);
    expect((await git(p.folder(2), "rev-parse", "--abbrev-ref", "HEAD")).out.trim()).toBe("aidlc/run-2");
    expect((await git(p.dir, "rev-parse", "HEAD")).out.trim()).toBe(before.head);
    expect((await git(p.dir, "status", "--porcelain")).out).toBe(before.status);
  });

  test("both merge: the second syncs with main first; main holds both changes and each run's folder goes when it ends", async () => {
    const p = await project("wt-merge");
    await p.submit(1);
    await p.submit(2);
    const one = p.engine(), two = p.engine({ good: WAVE });
    await Promise.all([one.advance(1), two.advance(2)]);
    await p.approve(1);
    await p.approve(2);
    const [a, b] = await Promise.all([one.advance(1), two.advance(2)]);
    expect([a.stage, b.stage]).toEqual(["merged", "merged"]);
    const files = (await git(p.dir, "ls-tree", "-r", "--name-only", "main")).out;
    expect(files).toContain("src/farewell.ts");
    expect(files).toContain("src/wave.ts");
    expect(b.log.some((e) => e.title === "Synced with main") || a.log.some((e) => e.title === "Synced with main")).toBe(true);
    expect(existsSync(p.folder(1))).toBe(false);
    expect(existsSync(p.folder(2))).toBe(false);
    expect((await git(p.dir, "log", "-1", "--format=%s", "main")).out).toMatch(/^Merge run [12]: Fix typo/);
  });

  test("a project working copy that has main checked out is brought along by the merge, not left looking undone", async () => {
    const p = await project("wt-main-out");
    await git(p.dir, "checkout", "-q", "main");
    await p.submit(1);
    const e = p.engine();
    await e.advance(1);
    await p.approve(1);
    expect((await e.advance(1)).stage).toBe("merged");
    expect(readFileSync(path.join(p.dir, "src/farewell.ts"), "utf8")).toContain("farewell");
    expect((await git(p.dir, "status", "--porcelain")).out.trim()).toBe("");
  });

  test("a run branch left checked out in the project's working copy (the one-folder mode) is let go, and the run goes on", async () => {
    const p = await project("wt-handover");
    await p.submit(1);
    const single = new Engine({ dir: p.dir, home: p.home, agents: stubAgents(), store: p.store });
    await single.step(1);
    expect((await git(p.dir, "rev-parse", "--abbrev-ref", "HEAD")).out.trim()).toBe("aidlc/run-1");
    expect((await p.engine().advance(1)).stage).toBe("verified");
    expect((await git(p.folder(1), "rev-parse", "--abbrev-ref", "HEAD")).out.trim()).toBe("aidlc/run-1");
  });

  test("a run that names a part main no longer has ends before its branch or folder exists", async () => {
    const p = await project("wt-no-area");
    const out = requestRecord({ id: 1, title: "Fix typo in the greeting label", text: "The greeting label has a typo.", requester: "Rina", at: Date.now(), area: "billing" });
    await p.store.create(out.record as EngineRecord, out.events);
    const r = await p.engine().advance(1);
    expect(r.log.at(-1)?.title).toBe("Area not found");
    expect(existsSync(p.folder(1))).toBe(false);
    expect((await sh(["git", "rev-parse", "--verify", "--quiet", "refs/heads/aidlc/run-1"], p.dir)).exit).not.toBe(0);
  });

  test("the kill switch stops every run, whichever folder it works in, and drops their folders", async () => {
    const p = await project("wt-kill");
    await p.submit(1);
    await p.submit(2);
    await Promise.all([p.engine().advance(1), p.engine({ good: WAVE }).advance(2)]);
    const e = p.engine();
    await e.killAll(ADMIN, "Stop everything.");
    expect((await e.load(1)).stage).toBe("killed");
    expect((await e.load(2)).stage).toBe("killed");
    expect(existsSync(p.folder(1))).toBe(false);
    expect(existsSync(p.folder(2))).toBe(false);
  });
});

describe("a broken run folder", () => {
  test("a folder whose git link is gone is made again on the next step", async () => {
    const p = await project("wt-broken");
    await p.submit(1, FULL);
    expect((await p.engine().advance(1)).stage).toBe("g1");
    // The folder's .git file points at an admin entry that is gone (pruned by hand, half removed).
    writeFileSync(path.join(p.folder(1), ".git"), "gitdir: ./nowhere\n");
    expect((await p.engine().load(1)).stage).toBe("g1");
    expect((await git(p.folder(1), "rev-parse", "--abbrev-ref", "HEAD")).out.trim()).toBe("aidlc/run-1");
  });

  /** What git keeps of the run's folder; its lock files are there while a git command works. */
  const stateOf = async (folder: string) => path.resolve(folder, (await git(folder, "rev-parse", "--git-dir")).out.trim());
  const hourOld = (file: string, text = "") => { writeFileSync(file, text); utimesSync(file, new Date(Date.now() - 3_600_000), new Date(Date.now() - 3_600_000)); };

  test("the locks of a git that was cut off do not stop the run for good", async () => {
    const p = await project("wt-locks");
    await p.submit(1, FULL);
    expect((await p.engine().advance(1)).stage).toBe("g1");
    const state = await stateOf(p.folder(1)), heads = path.join(p.dir, ".git", "refs", "heads");
    const locks = [path.join(state, "index.lock"), path.join(state, "HEAD.lock"), path.join(heads, "aidlc", "run-1.lock"), path.join(heads, "main.lock")];
    for (const f of locks) hourOld(f);
    // The project's own working copy may be a person's: its lock is not the engine's to take away.
    hourOld(path.join(p.dir, ".git", "index.lock"));
    expect((await p.engine().load(1)).stage).toBe("g1");
    expect(locks.filter((f) => existsSync(f))).toEqual([]);
    expect(existsSync(path.join(p.dir, ".git", "index.lock"))).toBe(true);
  });

  test("a lock a git still holds is waited for, never taken from it", async () => {
    const p = await project("wt-lock-held");
    await p.submit(1, FULL);
    await p.engine().advance(1);
    const lock = path.join(await stateOf(p.folder(1)), "index.lock");
    writeFileSync(lock, "a git at work");
    let ended = 0;
    setTimeout(() => { expect(existsSync(lock)).toBe(true); rmSync(lock); ended = Date.now(); }, 700);
    await freeLocks(p.folder(1), "aidlc/run-1", 20_000);
    expect(ended).toBeGreaterThan(0);
    // One nobody holds any more goes after its time.
    writeFileSync(lock, "");
    await freeLocks(p.folder(1), "aidlc/run-1", 400);
    expect(existsSync(lock)).toBe(false);
  });

  test("a folder whose making was cut off is made again, whole", async () => {
    const p = await project("wt-half");
    await p.submit(1, FULL);
    await p.engine().advance(1);
    const cutOff = async () => {
      hourOld(path.join(await stateOf(p.folder(1)), "locked"), "initializing");
      rmSync(path.join(p.folder(1), "package.json"));
    };
    await cutOff();
    expect((await p.engine().load(1)).stage).toBe("g1");
    expect(existsSync(path.join(p.folder(1), "package.json"))).toBe(true);
    expect((await git(p.dir, "worktree", "list", "--porcelain")).out).not.toContain("locked");
    // The same with the folder itself gone since.
    await cutOff();
    rmSync(p.folder(1), { recursive: true, force: true });
    expect((await p.engine().load(1)).stage).toBe("g1");
    expect(existsSync(path.join(p.folder(1), "package.json"))).toBe(true);
  });
});

describe("the early clash warning at G1 (kontrak-agent-0.79 section 4)", () => {
  const warnings = (r: RunState) => r.log.filter((e) => e.title === "Same files as another run");
  test("a plan naming a file another active run plans gets one warning naming that run and file; nothing is blocked", async () => {
    const p = await project("wt-clash");
    await p.submit(1, FULL);
    await p.submit(2, FULL);
    expect((await p.engine({ plannedFiles: ["src/greeting.ts", "src/farewell.ts"] }).advance(1)).stage).toBe("g1");
    const two = await p.engine({ plannedFiles: ["src/farewell.ts", "src/other.ts"] }).advance(2);
    expect(two.stage).toBe("g1");
    expect(warnings(two)).toHaveLength(1);
    expect(warnings(two)[0]).toMatchObject({ clash: [{ run: 1, files: ["src/farewell.ts"] }], text: expect.stringMatching(/^Run #1 also changes src\/farewell.ts\. Nothing is blocked/) });
    expect(warnings(await p.engine().load(1))).toHaveLength(0);
  });

  test("files another run already changed count too, and disjoint plans get no warning", async () => {
    const p = await project("wt-clash-changed");
    await p.submit(1);
    await p.submit(2, FULL);
    await p.submit(3, FULL);
    expect((await p.engine().advance(1)).stage).toBe("verified");
    const two = await p.engine({ plannedFiles: ["src/farewell.ts"] }).advance(2);
    expect(warnings(two)[0]?.clash).toEqual([{ run: 1, files: ["src/farewell.ts"] }]);
    const three = await p.engine({ plannedFiles: ["src/elsewhere.ts"] }).advance(3);
    expect(three.stage).toBe("g1");
    expect(warnings(three)).toHaveLength(0);
  });

  test("an ended run is no clash: once run 1 merged, a plan naming its file is not warned", async () => {
    const p = await project("wt-clash-ended");
    await p.submit(1);
    const e = p.engine();
    await e.advance(1);
    await p.approve(1);
    expect((await e.advance(1)).stage).toBe("merged");
    await p.submit(2, FULL);
    expect(warnings(await p.engine({ plannedFiles: ["src/farewell.ts"] }).advance(2))).toHaveLength(0);
  });

  test("a merged run in the deploy (test server, release) is no clash either: its change is in main already (review B3)", async () => {
    const p = await project("wt-clash-deploy");
    await p.submit(1);
    expect((await p.engine().advance(1)).stage).toBe("verified");
    // As the merge leaves a project with deploy settings: run 1 on its test server, its branch still there.
    const rec = (await p.store.load(1))!;
    const out = recordWith(rec, { ...rec.run, stage: "staging" });
    await p.store.save(out.record, out.events, rec.seq);
    await p.submit(2, FULL);
    expect(warnings(await p.engine({ plannedFiles: ["src/farewell.ts"] }).advance(2))).toHaveLength(0);
  });
});
