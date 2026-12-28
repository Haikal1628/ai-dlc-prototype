import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { runCi } from "../src/ci";
import { apply, gate, ticksOnly } from "../src/gate";
import { git, head } from "../src/git";
import { readProject } from "../src/project";
import { freshProject, SCRATCH } from "./helpers";

const write = (dir: string, file: string, text: string) => { mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); writeFileSync(path.join(dir, file), text); };
const noKill = path.join(SCRATCH, "no-such-kill-file");

describe("sample project", () => {
  test("is a git repository on main with a clean tree, a project config and green tests", async () => {
    const dir = await freshProject("fixture");
    expect((await git(dir, "status", "--porcelain")).out.trim()).toBe("");
    expect((await git(dir, "rev-parse", "--abbrev-ref", "HEAD")).out.trim()).toBe("main");
    const cfg = await readProject(dir);
    expect(cfg.ci.length).toBeGreaterThan(0);
    expect(cfg.lockedPaths).toContain("test/acceptance/");
    const ci = await runCi(dir, cfg);
    expect(ci.pass).toBe(true);
    expect(ci.commands[0]).toMatchObject({ exit: 0 });
    expect(ci.commands[0]!.ms).toBeGreaterThan(0);
  });
});

describe("CI runner", () => {
  test("fails when a test fails and keeps the output tail", async () => {
    const dir = await freshProject("ci-red");
    write(dir, "src/greet.ts", "export function greet(name: string): string { return `Bye, ${name}`; }\n");
    const ci = await runCi(dir, await readProject(dir));
    expect(ci.pass).toBe(false);
    expect(ci.commands[0]!.exit).not.toBe(0);
    expect(ci.commands[0]!.tail.length).toBeGreaterThan(0);
  });
});

describe("deterministic gate", () => {
  const setup = async (name: string) => {
    const dir = await freshProject(name);
    return { dir, cfg: await readProject(dir), base: await head(dir) };
  };
  test("a Builder change inside its paths passes and is applied by the Orchestrator, not the agent", async () => {
    const { dir, cfg, base } = await setup("gate-ok");
    write(dir, "src/greet.ts", "export function greet(name: string): string { return `Hello, ${name}!`; }\n");
    const g = await gate(dir, { role: "builder", runId: 1, cfg, base, killFile: noKill });
    expect(g).toMatchObject({ ok: true, files: ["src/greet.ts"] });
    await apply(dir, "aidlc run 1: Builder attempt 1");
    expect(await head(dir)).not.toBe(base);
    expect((await git(dir, "log", "-1", "--format=%an %s")).out.trim()).toBe("aidlc-orchestrator aidlc run 1: Builder attempt 1");
  });
  test("the UI/UX Designer writes design.md and its sketch.svg, nothing else; the System Analyst never its sketch (pesanan C4 a)", async () => {
    const own = await setup("gate-designer");
    write(own.dir, ".aidlc/runs/1/design.md", "# Design\n");
    write(own.dir, ".aidlc/runs/1/sketch.svg", "<svg></svg>\n");
    expect(await gate(own.dir, { role: "designer", runId: 1, cfg: own.cfg, base: own.base, killFile: noKill })).toMatchObject({ ok: true });
    const other = await setup("gate-designer-plan");
    write(other.dir, ".aidlc/runs/1/plan.md", "# Plan\n");
    expect((await gate(other.dir, { role: "designer", runId: 1, cfg: other.cfg, base: other.base, killFile: noKill })).ok).toBe(false);
    const planner = await setup("gate-planner-sketch");
    write(planner.dir, ".aidlc/runs/1/sketch.svg", "<svg></svg>\n");
    expect((await gate(planner.dir, { role: "planner", runId: 1, cfg: planner.cfg, base: planner.base, killFile: noKill })).ok).toBe(false);
  });
  test("a Builder change to a locked acceptance test is refused and undone", async () => {
    const { dir, cfg, base } = await setup("gate-locked");
    write(dir, "test/acceptance/greet.accept.test.ts", "// weakened\n");
    const g = await gate(dir, { role: "builder", runId: 1, cfg, base, killFile: noKill });
    expect(g.ok).toBe(false);
    if (!g.ok) expect(g.reason).toMatch(/locked/i);
    expect((await git(dir, "status", "--porcelain")).out.trim()).toBe("");
  });
  test("a Builder change outside its paths (engine files) is refused", async () => {
    const { dir, cfg, base } = await setup("gate-path");
    write(dir, ".aidlc/notes.json", "{}");
    const g = await gate(dir, { role: "builder", runId: 1, cfg, base, killFile: noKill });
    expect(g.ok).toBe(false);
    if (!g.ok) expect(g.reason).toMatch(/not allowed/i);
  });
  // Kontrak G3 section 9: deploy is set up by an ordinary request, so the Builder writes the settings' deploy key; the CI
  // commands, paths and limits stay the person's.
  describe("the Builder changes the deploy settings in .aidlc/project.json, nothing else there", () => {
    const FILE = ".aidlc/project.json";
    const settings = (dir: string) => JSON.parse(readFileSync(path.join(dir, FILE), "utf8")) as Record<string, unknown>;
    const DEPLOY = { staging: { command: ["bun", "serve.ts"], health: "http://127.0.0.1:4801/health" }, production: { command: ["bun", "serve.ts"], health: "http://127.0.0.1:4802/health" } };
    test("adding the deploy key passes, and the change counts its lines", async () => {
      const { dir, cfg, base } = await setup("gate-deploy");
      write(dir, FILE, JSON.stringify({ ...settings(dir), deploy: DEPLOY }, null, 2));
      const g = await gate(dir, { role: "builder", runId: 1, cfg, base, killFile: noKill });
      expect(g).toMatchObject({ ok: true, files: [FILE] });
      expect(g.ok && g.lines).toBeGreaterThan(0);
    });
    for (const [what, change] of [
      ["a CI command", (o: Record<string, unknown>) => ({ ...o, ci: [["true"]] })],
      ["the Builder's own paths", (o: Record<string, unknown>) => ({ ...o, builderPaths: ["./"] })],
      ["the locked paths", (o: Record<string, unknown>) => ({ ...o, lockedPaths: [] })],
      ["a key it adds besides deploy", (o: Record<string, unknown>) => ({ ...o, soloDeveloper: true })],
    ] as const) {
      test(`changing ${what} with the deploy key is refused`, async () => {
        const { dir, cfg, base } = await setup("gate-deploy-other");
        write(dir, FILE, JSON.stringify({ ...change(settings(dir)), deploy: DEPLOY }, null, 2));
        const g = await gate(dir, { role: "builder", runId: 1, cfg, base, killFile: noKill });
        expect(g.ok).toBe(false);
        if (!g.ok) expect(g.reason).toMatch(/only change the deploy settings/);
        expect((await git(dir, "status", "--porcelain")).out.trim()).toBe("");
      });
    }
    test("a settings file that no longer parses, or is removed, is refused", async () => {
      for (const text of ["{ not json", null]) {
        const { dir, cfg, base } = await setup("gate-deploy-bad");
        if (text === null) rmSync(path.join(dir, FILE)); else write(dir, FILE, text);
        const g = await gate(dir, { role: "builder", runId: 1, cfg, base, killFile: noKill });
        expect(g.ok).toBe(false);
      }
    });
  });
  // Design decision (a), 2026-12-18: the Builder may tick its own run's tasks.md checkboxes, nothing else.
  describe("the Builder ticks its own run's tasks.md, nothing else", () => {
    const TASKS = ".aidlc/runs/1/tasks.md", LIST = "# Tasks\n\n- [ ] T1 farewell(name)\n- [ ] T2 show it on the page\n";
    const planned = async (name: string, list = LIST) => {
      const s = await setup(name);
      write(s.dir, TASKS, list);
      return { ...s, base: await apply(s.dir, "aidlc run 1: Planner") };
    };
    const builder = (s: { dir: string; cfg: Awaited<ReturnType<typeof readProject>>; base: string }) => gate(s.dir, { role: "builder", runId: 1, cfg: s.cfg, base: s.base, killFile: noKill });
    test("one tick passes, with the code beside it", async () => {
      const s = await planned("gate-tick");
      write(s.dir, TASKS, LIST.replace("- [ ] T1", "- [x] T1"));
      write(s.dir, "src/greet.ts", "export function greet(name: string): string { return `Hello, ${name}!`; }\n");
      expect(await builder(s)).toMatchObject({ ok: true });
    });
    for (const [what, list] of [
      ["an untick", LIST.replace("- [ ] T1", "- [x] T1")],
      ["a changed title", null],
      ["an added line", null],
    ] as const) {
      test(`${what} is refused and undone`, async () => {
        const s = await planned(`gate-tick-${what.replace(/\W+/g, "-")}`, list ?? LIST);
        const after = what === "an untick" ? LIST : what === "a changed title" ? LIST.replace("- [ ] T1 farewell(name)", "- [x] T1 farewell(anyone)") : `${LIST.replace("- [ ] T1", "- [x] T1")}- [x] T3 done already\n`;
        write(s.dir, TASKS, after);
        const g = await builder(s);
        expect(g.ok).toBe(false);
        if (!g.ok) expect(g.reason).toMatch(/tasks\.md/);
        expect((await git(s.dir, "status", "--porcelain")).out.trim()).toBe("");
      });
    }
    test("another run's tasks.md and any other .aidlc file are refused", async () => {
      const s = await planned("gate-tick-other");
      write(s.dir, ".aidlc/runs/2/tasks.md", LIST.replace("- [ ] T1", "- [x] T1"));
      expect((await builder(s)).ok).toBe(false);
      const t = await planned("gate-tick-plan");
      write(t.dir, ".aidlc/runs/1/plan.md", "# Plan\n");
      expect((await builder(t)).ok).toBe(false);
    });
    test("ticksOnly: line endings do not count; only [ ] to [x] on a checklist line does", () => {
      expect(ticksOnly("- [ ] A\n- [ ] B\n", "- [x] A\r\n- [ ] B\r\n")).toBe(true);
      expect(ticksOnly("- [ ] A\n", "- [ ] A\r\n")).toBe(false);
      expect(ticksOnly("Plan: [ ] later\n", "Plan: [x] later\n")).toBe(false);
    });
    test("a tasks.md the Planner never wrote is not the Builder's to create", async () => {
      const s = await setup("gate-tick-new");
      write(s.dir, TASKS, "- [x] T1 made up\n");
      expect((await gate(s.dir, { role: "builder", runId: 1, cfg: s.cfg, base: s.base, killFile: noKill })).ok).toBe(false);
    });
  });
  test("QA may change nothing", async () => {
    const { dir, cfg, base } = await setup("gate-qa");
    write(dir, "src/greet.ts", "x");
    expect((await gate(dir, { role: "qa", runId: 1, cfg, base, killFile: noKill })).ok).toBe(false);
  });
  test("the Planner may write its run folder and acceptance tests before G1, only its run folder on a replan", async () => {
    const { dir, cfg, base } = await setup("gate-planner");
    write(dir, ".aidlc/runs/1/goal-baseline.md", "# Goal");
    write(dir, "test/acceptance/run-1.accept.test.ts", "// new");
    expect((await gate(dir, { role: "planner", runId: 1, cfg, base, killFile: noKill })).ok).toBe(true);
    await apply(dir, "plan");
    const base2 = await head(dir);
    write(dir, "test/acceptance/run-1.accept.test.ts", "// changed on replan");
    expect((await gate(dir, { role: "replanner", runId: 1, cfg, base: base2, killFile: noKill })).ok).toBe(false);
    write(dir, ".aidlc/runs/2/plan.md", "other run");
    expect((await gate(dir, { role: "planner", runId: 1, cfg, base: base2, killFile: noKill })).ok).toBe(false);
  });
  test("the System Analyst adds this request's locked tests; one that is there already only a person changes (PRD 7.3)", async () => {
    const { dir, cfg, base } = await setup("gate-planner-old");
    const old = "test/acceptance/greet.accept.test.ts", was = readFileSync(path.join(dir, old), "utf8");
    const planner = (at: string) => gate(dir, { role: "planner", runId: 1, cfg, base: at, from: base, killFile: noKill });
    for (const change of ["", `${was}// weakened\n`, null]) {
      if (change === null) rmSync(path.join(dir, old));
      else write(dir, old, change);
      expect(await planner(base)).toEqual({ ok: false, reason: `The System Analyst changed a locked acceptance test: ${old}.` });
      expect(readFileSync(path.join(dir, old), "utf8")).toBe(was);
    }
    // Its own it writes again while the plan is being agreed.
    write(dir, "test/acceptance/run-1.accept.test.ts", "// first");
    expect((await planner(base)).ok).toBe(true);
    await apply(dir, "plan");
    write(dir, "test/acceptance/run-1.accept.test.ts", "// second");
    expect((await planner(await head(dir))).ok).toBe(true);
  });

  test("CI runs the project's code without the person's home folder (no sign-in files to read)", async () => {
    const { dir, cfg } = await setup("ci-home");
    const probe = { ...cfg, ci: [["bun", "-e", "console.log(JSON.stringify([process.env.HOME ?? '', process.env.USERPROFILE ?? '']))"]] };
    const r = await runCi(dir, probe);
    const seen = JSON.parse(r.commands[0]!.tail.trim().split(/\r?\n/).at(-1)!) as string[];
    for (const real of [process.env.HOME, process.env.USERPROFILE].filter(Boolean)) expect(seen).not.toContain(real);
  });

  test("a replan may rewrite plan and tasks only: a Goal Baseline or spec change needs G1", async () => {
    const { dir, cfg, base } = await setup("gate-replan-baseline");
    write(dir, ".aidlc/runs/1/plan.md", "# Plan v2");
    write(dir, ".aidlc/runs/1/tasks.md", "# Tasks v2");
    expect((await gate(dir, { role: "replanner", runId: 1, cfg, base, killFile: noKill })).ok).toBe(true);
    await apply(dir, "replan");
    const base2 = await head(dir);
    write(dir, ".aidlc/runs/1/goal-baseline.md", "# Goal, quietly widened");
    const g = await gate(dir, { role: "replanner", runId: 1, cfg, base: base2, killFile: noKill });
    expect(g.ok).toBe(false);
    if (!g.ok) expect(g.reason).toMatch(/goal-baseline\.md/);
  });
  test("a diff over the size limit is refused", async () => {
    const { dir, cfg, base } = await setup("gate-size");
    write(dir, "src/big.ts", Array.from({ length: cfg.maxDiffLines + 1 }, (_, i) => `export const v${i} = ${i};`).join("\n"));
    const g = await gate(dir, { role: "builder", runId: 1, cfg, base, killFile: noKill });
    expect(g.ok).toBe(false);
    if (!g.ok) expect(g.reason).toMatch(/lines/i);
  });
  // T1 (update-haikal.md 4.1): run #3 lost a whole screen design of 515 lines to a limit meant for code.
  test("the run's documents and sketches do not count against the size limit; what is written beside them does", async () => {
    const { dir, cfg, base } = await setup("gate-size-docs");
    const long = (n: number, line: string) => Array.from({ length: n }, (_, i) => `${line} ${i}`).join("\n");
    write(dir, ".aidlc/runs/1/design.md", long(cfg.maxDiffLines, "- screen"));
    write(dir, ".aidlc/runs/1/sketch.svg", long(cfg.maxDiffLines, "<rect/>"));
    const drawn = await gate(dir, { role: "designer", runId: 1, cfg, base, killFile: noKill });
    expect(drawn).toMatchObject({ ok: true, files: [".aidlc/runs/1/design.md", ".aidlc/runs/1/sketch.svg"], lines: 2 * cfg.maxDiffLines });
    const plan = await setup("gate-size-plan");
    write(plan.dir, ".aidlc/runs/1/spec.md", long(cfg.maxDiffLines, "- rule"));
    write(plan.dir, "test/acceptance/run-1.accept.test.ts", long(cfg.maxDiffLines + 1, "// check"));
    const planned = await gate(plan.dir, { role: "planner", runId: 1, cfg, base: plan.base, killFile: noKill });
    expect(planned).toMatchObject({ ok: false, reason: `The change has ${cfg.maxDiffLines + 1} lines, over the limit of ${cfg.maxDiffLines}.` });
  });
  test("an agent that committed by itself is refused", async () => {
    const { dir, cfg, base } = await setup("gate-commit");
    write(dir, "src/greet.ts", "export const x = 1;\n");
    await git(dir, "add", "-A");
    await git(dir, "commit", "-m", "agent commit");
    const g = await gate(dir, { role: "builder", runId: 1, cfg, base, killFile: noKill });
    expect(g.ok).toBe(false);
    if (!g.ok) expect(g.reason).toMatch(/commit/i);
    expect(await head(dir)).toBe(base);
  });
  test("an active kill switch refuses every change", async () => {
    const { dir, cfg, base } = await setup("gate-kill");
    const kill = path.join(dir, "..", `KILL-${path.basename(dir)}`);
    writeFileSync(kill, "stop");
    write(dir, "src/greet.ts", "export const x = 1;\n");
    const g = await gate(dir, { role: "builder", runId: 1, cfg, base, killFile: kill });
    expect(g.ok).toBe(false);
    if (!g.ok) expect(g.reason).toMatch(/kill switch/i);
    expect(existsSync(kill)).toBe(true);
    expect(readFileSync(path.join(dir, "src/greet.ts"), "utf8")).not.toBe("export const x = 1;\n");
  });
});

describe("child process lines", () => {
  test("onLine gets each stdout line as it comes, the result still holds all of it, a throwing watcher changes nothing", async () => {
    const { sh } = await import("../src/proc");
    const seen: string[] = [];
    const r = await sh([process.execPath, "-e", "process.stdout.write('a\\r\\nb\\n'); await Bun.sleep(20); process.stdout.write('c')"], process.cwd(), 30_000, undefined, {
      onLine: (l) => {
        seen.push(l);
        if (l === "a") throw new Error("watcher broke");
      },
    });
    expect(seen).toEqual(["a", "b", "c"]);
    expect(r.exit).toBe(0);
    expect(r.stdout).toBe("a\r\nb\nc");
  });
});
