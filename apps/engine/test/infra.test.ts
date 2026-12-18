import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { runCi } from "../src/ci";
import { apply, gate } from "../src/gate";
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
    write(dir, ".aidlc/project.json", "{}");
    const g = await gate(dir, { role: "builder", runId: 1, cfg, base, killFile: noKill });
    expect(g.ok).toBe(false);
    if (!g.ok) expect(g.reason).toMatch(/not allowed/i);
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
    const r = await sh([process.execPath, "-e", "process.stdout.write('a\\r\\nb\\n'); await Bun.sleep(20); process.stdout.write('c')"], process.cwd(), 30_000, undefined, (l) => {
      seen.push(l);
      if (l === "a") throw new Error("watcher broke");
    });
    expect(seen).toEqual(["a", "b", "c"]);
    expect(r.exit).toBe(0);
    expect(r.stdout).toBe("a\r\nb\nc");
  });
});
