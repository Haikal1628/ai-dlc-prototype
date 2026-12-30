import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { projectEnv, sh, type Ran } from "./proc";
import type { ProjectConfig } from "./project";

export interface CiCommand { command: string; exit: number; ms: number; tail: string }
export interface CiRun { pass: boolean; ms: number; commands: CiCommand[] }

/**
 * The commands a run is checked with. A project made from an empty repository keeps the starter's placeholder check
 * (`git diff --check`: whitespace only), so the locked acceptance tests would never run (first real web run, 23 Dec 2026):
 * while the placeholder is all there is, the tracked acceptance tests run after it. A project that names its own checks
 * is left as it is.
 */
export function ciCommands(ci: readonly string[][], acceptance: readonly string[]): string[][] {
  const placeholder = ci.every((c) => c.join(" ") === "git diff --check");
  const tests = acceptance.filter((f) => /\.test\.[cm]?[jt]sx?$/.test(f));
  return placeholder && tests.length ? [...ci, ["bun", "test", ...tests.map((f) => `./${f}`)]] : [...ci];
}

/** How long one command may take. */
const LIMIT_MS = 120_000;
/** What the engine had to do to end a command, for the Software Engineer who can repair the test and for QA. */
const endedBy = (r: Ran, limitMs: number): string[] =>
  r.stopped === "time" ? [`It was still running after ${Math.round(limitMs / 1000)} seconds, so the engine stopped it.`]
  : r.left ? [`It ended but left a program running, which the engine ${r.left === "stopped" ? "stopped" : "could not stop"}. A test has to stop what it starts.`] : [];

/**
 * Runs the project's CI commands in order and stops at the first failure; keeps the last lines of each output.
 * The commands run code an agent wrote, so they get an empty home folder: no sign-in or key files of the person to read.
 * `bun` is the engine's own runtime, started by its path: behind Windows' `bun.cmd` what a test left running is not found.
 * `signal`: a person stopped the work, so the command at work ends and none follows; what is returned is then no result.
 */
export async function runCi(dir: string, cfg: ProjectConfig, limitMs = LIMIT_MS, signal?: AbortSignal): Promise<CiRun> {
  const home = mkdtempSync(path.join(tmpdir(), "aidlc-ci-home-")), env = projectEnv(home);
  const commands: CiCommand[] = [];
  try {
    for (const cmd of cfg.ci) {
      const r = await sh(cmd[0] === "bun" ? [process.execPath, ...cmd.slice(1)] : cmd, dir, limitMs, env, { group: true, signal });
      commands.push({ command: cmd.join(" "), exit: r.exit, ms: r.ms, tail: [...r.out.trim().split(/\r?\n/).slice(-20), ...endedBy(r, limitMs)].join("\n").trim() });
      if (r.exit !== 0) break;
    }
  } finally {
    // A package manager keeps its downloads there; a program that would not stop may still hold a file of it open.
    try { rmSync(home, { recursive: true, force: true, maxRetries: 3 }); } catch { /* the system's own temp folder */ }
  }
  return { pass: commands.every((c) => c.exit === 0), ms: commands.reduce((n, c) => n + c.ms, 0), commands };
}
