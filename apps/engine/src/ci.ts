import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { git, names } from "./git";
import { projectEnv, sh, type Ran } from "./proc";
import type { ProjectConfig } from "./project";
import type { ChangeFound } from "./security-change";

export interface CiCommand { command: string; exit: number; ms: number; tail: string }
/** `failed`: the tests that failed in the last command, by file and name, when it is a `bun test` that says so. `unseen`: of the files asked about, those no output names. `security`: what the scanners see in the change, when they ran. */
export interface CiRun { pass: boolean; ms: number; commands: CiCommand[]; failed?: string[]; unseen?: string[]; security?: ChangeFound }

/** A test file as `bun test` finds one. A browser's own end-to-end tests and files kept for a test to read are none for it. */
export const TEST_FILE = /[._](?:test|spec)\.[cm]?[jt]sx?$/;
const NOT_ITS = /(?:^|\/)(?:e2e|node_modules|fixtures|__fixtures__)\//;
/** Windows takes about 32,000 characters in one command. */
const LINE_MAX = 20_000;
/** Flags of `bun test` whose next word is their value, not a file. */
const TAKES = /^(?:--(?:timeout|preload|require|import|rerun-each|retry|seed|coverage-reporter|coverage-dir|reporter|reporter-outfile|max-concurrency|cwd|config|conditions|env-file|define|loader|test-name-pattern|path-ignore-patterns|tsconfig-override)|-[rtcdl])$/;
/** The words of a `bun test` after those two: its files, and everything else. */
function wordsOf(c: readonly string[]): { files: string[]; flags: string[]; byName: boolean } {
  const files: string[] = [], flags: string[] = [];
  let byName = false;
  for (let i = 2; i < c.length; i++) {
    const a = c[i]!;
    if (!a.startsWith("-")) { files.push(a); continue; }
    byName ||= /^(?:-t|--test-name-pattern)(?:=|$)/.test(a);
    flags.push(a);
    if (TAKES.test(a) && i + 1 < c.length) flags.push(c[++i]!);
  }
  return { files, flags, byName };
}
export const isBunTest = (c: readonly string[]) => c[0] === "bun" && c[1] === "test";
/** A script of package.json that is one plain `bun test`, in its place: what it leaves out can be seen then. */
function opened(c: string[], scripts: Readonly<Record<string, unknown>>): string[] {
  const name = ["bun", "npm", "pnpm", "yarn"].includes(c[0]!) ? (c[1] === "run" && c.length === 3 ? c[2] : c[0] !== "bun" && c[1] === "test" && c.length === 2 ? "test" : undefined) : undefined;
  const line = name === undefined ? undefined : scripts[name];
  return typeof line === "string" && /^bun test(?: [\w./@=:-]+)*$/.test(line.trim()) ? line.trim().split(/ +/) : c;
}
/** `extra`: the added command that runs tests no command named. `unsure`: another tool or script decides which tests run. */
export interface CiPlan { commands: string[][]; extra: string[] | null; unsure: boolean }
/**
 * The commands a run is checked with. A project made from an empty repository keeps the starter's placeholder check
 * (`git diff --check`: whitespace only), so the locked acceptance tests would never run (first real web run, 23 Dec 2026):
 * while the placeholder is all there is, the tracked acceptance tests run after it. The tests the Software Engineer wrote, in
 * this request and those before, run after those (PRD 19.1 Q-4): `tracked`, every file git holds. They run too where the project's own
 * `bun test`, also as a script (`scripts`), names some files only. Any other check of its own is left as it is: only the project
 * knows what its tests need, and QA is told that nobody saw whether these ran.
 */
export function ciPlan(ci: readonly string[][], acceptance: readonly string[], tracked: readonly string[] = [], scripts: Readonly<Record<string, unknown>> = {}): CiPlan {
  const placeholder = ci.every((c) => c.join(" ") === "git diff --check"), run = (files: readonly string[], flags: readonly string[] = []) => ["bun", "test", ...flags, ...files.map((f) => `./${f}`)];
  const locked = acceptance.filter((f) => /\.test\.[cm]?[jt]sx?$/.test(f)), open = ci.map((c) => opened(c, scripts)), own = open.filter(isBunTest).map(wordsOf);
  const out = placeholder && locked.length ? [...ci, run(locked)] : [...ci], as = (extra: string[] | null, unsure = false): CiPlan => ({ commands: extra ? [...out, extra] : out, extra, unsure });
  if (own.some((w) => !w.files.length && !w.byName)) return as(null);
  // Another test tool beside it has tests of its own, in files of the same names.
  const others = open.some((c) => !isBunTest(c) && /\b(?:test|tests|vitest|jest|mocha|ava|tap|playwright|cypress)\b/i.test(c.join(" ")));
  if (!placeholder && (!own.length || others)) return as(null, true);
  const covered = (f: string) => own.some((w) => !w.byName && w.files.some((a) => `./${f}`.includes(a.replaceAll("\\", "/"))));
  const left = tracked.filter((f) => TEST_FILE.test(f) && !NOT_ITS.test(f) && !acceptance.includes(f) && !covered(f));
  if (!left.length) return as(null);
  // Run as the project runs its own: with the same setup and time.
  const flags = own.find((w) => !w.byName)?.flags ?? [];
  if (run(left, flags).join(" ").length <= LINE_MAX) return as(run(left, flags));
  const all = ["bun", "test", ...flags];
  return { commands: [...ci, all], extra: all, unsure: false };
}

/** The failed tests of a `bun test`, each as its file and name; null when something failed that is no single test (a file that does not load). */
export function failedTests(out: string): string[] | null {
  const failed = new Set<string>();
  let file = "";
  for (const line of out.replaceAll("\\", "/").split(/\r?\n/)) {
    const at = /^(\S.*[._](?:test|spec)\.[cm]?[jt]sx?):$/.exec(line), no = /^\(fail\) (.+?)(?: \[[\d.]+m?s\])?$/.exec(line);
    if (at) file = at[1]!; else if (no) failed.add(`${file}: ${no[1]}`);
  }
  return failed.size && !/^ *[1-9]\d* errors?$/m.test(out) ? [...failed] : null;
}
/**
 * Which tests of `cmd` already failed at `base`, the version before the change: nobody ran them until now (PRD 19.1 Q-4), so they
 * are no fault of this request. The folder's files are put to that version and back to `head`; its packages stay.
 */
export async function failedBefore(dir: string, base: string, head: string, cmd: readonly string[], signal?: AbortSignal): Promise<string[]> {
  const had = new Set(await names(dir, "ls-tree", "-r", "--name-only", base)), files = cmd.filter((a) => a.startsWith("./"));
  const there = cmd.filter((a) => !a.startsWith("./") || had.has(a.slice(2)));
  // One that stops at its first failure does not say what else fails.
  if ((files.length && !there.some((a) => a.startsWith("./"))) || cmd.some((a) => a.startsWith("--bail"))) return [];
  const home = mkdtempSync(path.join(tmpdir(), "aidlc-ci-home-"));
  try {
    await git(dir, "read-tree", "-u", "--reset", base);
    const r = await sh([process.execPath, ...there.slice(1)], dir, LIMIT_MS, projectEnv(home), { group: true, signal });
    return r.stopped ? [] : failedTests(r.out) ?? [];
  } finally {
    await git(dir, "reset", "-q", "--hard", head);
    try { rmSync(home, { recursive: true, force: true, maxRetries: 3 }); } catch { /* the system's own temp folder */ }
  }
}

/**
 * The change's own tests on the code before it (PRD 19.9, K-5): which of them fail there, so passing now proves something. Null:
 * they could not be run that way (a test that needs a file only the change has).
 */
export async function provenBy(dir: string, base: string, head: string, tests: readonly string[], signal?: AbortSignal): Promise<string[] | null> {
  const home = mkdtempSync(path.join(tmpdir(), "aidlc-ci-home-"));
  try {
    await git(dir, "read-tree", "-u", "--reset", base);
    await git(dir, "checkout", "-q", head, "--", ...tests);
    const r = await sh([process.execPath, "test", ...tests.map((f) => `./${f}`)], dir, LIMIT_MS, projectEnv(home), { group: true, signal });
    return r.stopped ? null : r.exit === 0 ? [] : failedTests(r.out);
  } finally {
    await git(dir, "reset", "-q", "--hard", head);
    try { rmSync(home, { recursive: true, force: true, maxRetries: 3 }); } catch { /* the system's own temp folder */ }
  }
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
export async function runCi(dir: string, cfg: ProjectConfig, limitMs = LIMIT_MS, signal?: AbortSignal, watch: readonly string[] = []): Promise<CiRun> {
  const home = mkdtempSync(path.join(tmpdir(), "aidlc-ci-home-")), env = projectEnv(home);
  const commands: CiCommand[] = [], unseen = new Set(watch);
  let failed: string[] | null = null;
  try {
    for (const cmd of cfg.ci) {
      const r = await sh(cmd[0] === "bun" ? [process.execPath, ...cmd.slice(1)] : cmd, dir, limitMs, env, { group: true, signal });
      commands.push({ command: cmd.join(" "), exit: r.exit, ms: r.ms, tail: [...r.out.trim().split(/\r?\n/).slice(-20), ...endedBy(r, limitMs)].join("\n").trim() });
      for (const f of unseen) if (r.out.replaceAll("\\", "/").includes(f)) unseen.delete(f);
      if (r.exit !== 0) { failed = isBunTest(cmd) && !r.stopped ? failedTests(r.out) : null; break; }
    }
  } finally {
    // A package manager keeps its downloads there; a program that would not stop may still hold a file of it open.
    try { rmSync(home, { recursive: true, force: true, maxRetries: 3 }); } catch { /* the system's own temp folder */ }
  }
  return { pass: commands.every((c) => c.exit === 0), ms: commands.reduce((n, c) => n + c.ms, 0), commands, ...(failed ? { failed } : {}), ...(unseen.size ? { unseen: [...unseen] } : {}) };
}
