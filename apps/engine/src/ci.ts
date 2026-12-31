import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { dropWorktree, previewTree } from "./deploy";
import { git, gitRun, names } from "./git";
import { ignoredIn, isPackages } from "./leftovers";
import { freshPackages, installChanged, installs, isPackageList, kindOf, notItsFault, opensTo, packageProblem, packagesChanged, packagesDone, prepOf, scriptsOf, staysSo, withPrep, type Prep } from "./packages";
import { projectEnv, sh, type Ran } from "./proc";
import { testNames } from "./retired";
import { underAny as under } from "@starterkit/shared/aidlc/writable";
import type { ProjectConfig } from "./project";
import type { ChangeFound } from "./security-change";
import type { Untried } from "@starterkit/shared/aidlc/untried";

/** `notRun`: a tool for it is not on this computer, so it is neither passed nor failed (`toolchain.ts`). */
export interface CiCommand { command: string; exit: number; ms: number; tail: string; notRun?: true }
/** `failed`: the tests that failed in the last command, by file and name, when it is a `bun test` that says so. `unseen`: of the files asked about, those no output names. `rewrote`: files that decide what the tests prove and that a command changed; they were put back after it. `said`: all that a command said that failed. `broken`: the packages or the build did not come to an end for a reason that says nothing about the change. `security`: what the scanners see in the change, when they ran. */
export interface CiRun { pass: boolean; ms: number; commands: CiCommand[]; failed?: string[]; unseen?: string[]; rewrote?: string[]; said?: string; /** All that the last command said, whatever came of it. */ out?: string; broken?: string; security?: ChangeFound; /** An app in Flutter or Kotlin that was not built or tried, for a tool that is not here. */ untried?: Untried }

/** A test file as `bun test` finds one. A browser's own end-to-end tests and files kept for a test to read are none for it. */
export const TEST_FILE = /[._](?:test|spec)\.[cm]?[jt]sx?$/;
/** The settings of a test tool: what it loads before the tests, and which ones it runs. */
export const TEST_SETUP = /(?:^|\/)(?:\.?bunfig\.toml|\.(?:mocha|nyc)rc(?:\.\w+)?|(?:vite|vitest|jest|playwright|cypress|ava|karma)(?:[.-][\w-]+)*\.(?:[cm]?[jt]s|json)|(?:turbo|nx)\.json|(?:GNU)?Makefile|justfile|Taskfile\.ya?ml|pytest\.ini|conftest\.py|tox\.ini|setup\.cfg)$/i;
const TOOLS = ["jest", "vitest", "mocha", "ava"];
/** package.json at a commit, as far as it reads. */
async function packageAt(dir: string, rev: string): Promise<{ scripts: Record<string, unknown>; tools: string }> {
  const r = await gitRun(["show", `${rev}:package.json`], dir);
  let json: Record<string, unknown> | null = null;
  try { json = r.exit === 0 ? JSON.parse((r.stdout ?? r.out).replace(/^\uFEFF/, "")) as Record<string, unknown> : null; } catch { /* said elsewhere */ }
  return { scripts: (json?.scripts ?? {}) as Record<string, unknown>, tools: JSON.stringify(TOOLS.map((k) => json?.[k] ?? null)) };
}
/** The project's own files a text names in quotes, from its folder or from the root: what a setting loads, what a script imports. */
function namedIn(dir: string, file: string, text: string): string[] {
  const out = new Set<string>();
  for (const [, , w] of text.matchAll(/(["'`])((?:\.{0,2}\/)?[\w@.-][\w@./-]*)\1/g)) for (const at of [path.posix.dirname(file), "."]) {
    const f = path.posix.normalize(path.posix.join(at, w!));
    if (f.startsWith("..") || f.includes("node_modules/")) continue;
    const hit = ["", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", "/index.ts", "/index.js"].map((x) => f + x).find((x) => statSync(path.join(dir, x), { throwIfNoEntry: false })?.isFile());
    if (hit) { out.add(hit); break; }
  }
  return [...out];
}
/** More than any project's setup has; a text that names everything ends here. */
const SETUP_MAX = 60;
/**
 * What of a change decides how the tests run: settings of a test tool and what they load, what package.json says about them, every
 * script the checks come down to (`check` runs `unit`, and what npm and bun run before and after one), and a file of the change such
 * a script runs or imports. `code`: where the project's code is; a script may well import that, and it is no setup.
 */
export async function testSetup(dir: string, base: string, head: string, ci: readonly string[][], code: readonly string[] = []): Promise<string[]> {
  const files = await names(dir, "diff", "--name-only", "--no-renames", base, head), out = new Set(files.filter((f) => TEST_SETUP.test(f)));
  const [was, now] = [await packageAt(dir, base), await packageAt(dir, head)], opened = [...opensTo(ci, was.scripts), ...opensTo(ci, now.scripts)];
  const words = opened.filter((s) => !s.away).flatMap((s) => s.words).flatMap((w) => [w, ...w.split("=").slice(1)]).map((w) => w.replace(/^["']|["']$/g, "").replace(/^\.\//, ""));
  for (const f of words) if (files.includes(f) && !TEST_FILE.test(f)) out.add(f);
  const text = (f: string) => { try { return statSync(path.join(dir, f)).size < 500_000 ? readFileSync(path.join(dir, f), "utf8") : ""; } catch { return ""; } };
  const tops = readdirSync(dir).filter((f) => TEST_SETUP.test(f)), loaded = new Set([...tops.flatMap((f) => namedIn(dir, f, text(f))), ...namedIn(dir, "package.json", now.tools)]);
  const seen = new Set([...tops, ...loaded, ...words.filter((w) => /\.[cm]?[jt]sx?$/.test(w))]);
  for (const f of seen) if (seen.size < SETUP_MAX && !TEST_FILE.test(f) && !under(f, code)) for (const x of namedIn(dir, f, text(f))) seen.add(x);
  for (const f of seen) if (files.includes(f) && !TEST_FILE.test(f) && (loaded.has(f) || !under(f, code))) out.add(f);
  // A package of its own inside the project, whose tests a command at the root starts.
  for (const f of files.filter((x) => x.endsWith("/package.json"))) {
    const at = async (rev: string) => { const r = await gitRun(["show", `${rev}:${f}`], dir); return r.exit === 0 ? r.stdout ?? r.out : null; }, was = await at(base);
    if (was !== null && testsIn(was, true) !== testsIn(await at(head), true)) out.add(f);
  }
  const run = new Set(opened.flatMap((s) => (s.script ? [s.script, `pre${s.script}`, `post${s.script}`] : [])));
  for (const k of Object.keys(was.scripts)) if (/test/i.test(k)) run.add(k);
  if (files.includes("package.json") && (was.tools !== now.tools || [...run].some((k) => was.scripts[k] !== now.scripts[k]))) out.add("package.json");
  return [...out].sort();
}
const NOT_ITS = /(?:^|\/)(?:e2e|node_modules|fixtures|__fixtures__)\//;
/** Windows takes about 32,000 characters in one command. */
const LINE_MAX = 20_000;
/** Flags of `bun test` whose next word is their value, not a file. */
const TAKES = /^(?:--(?:timeout|preload|require|import|rerun-each|retry|seed|coverage-reporter|coverage-dir|reporter|reporter-outfile|max-concurrency|cwd|config|conditions|env-file|define|loader|test-name-pattern|path-ignore-patterns|tsconfig-override)|-[rtcdl])$/;
/** The words of a `bun test` after those two: its files, and everything else. */
export function wordsOf(c: readonly string[]): { files: string[]; flags: string[]; byName: boolean } {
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
/** A command the engine adds, with what the project's own sets for its tests. `at`: the folder it runs its files in, when that is not the project's. `files`: those files, as its output names them. */
export interface Added { command: string[]; env: Record<string, string>; at?: string; files?: string[] }
/** Flags that say how much is printed, count what the tests cover or leave some out: none of it belongs to a run of a few tests by name. */
const NOT_BY_NAME = /^--(?:coverage|only-failures|dots|reporter|bail|changed|shard|cwd)/;
const without = (flags: readonly string[]): string[] => flags.filter((f, i) => !NOT_BY_NAME.test(f) && !(NOT_BY_NAME.test(flags[i - 1] ?? "") && TAKES.test(flags[i - 1]!)));
/** What a script sets for a command, but for a value only a shell can work out. */
const plainEnv = (env: Readonly<Record<string, string>>) => Object.fromEntries(Object.entries(env).filter(([, v]) => !/[$%`"']/.test(v)));
/** As many commands as the files need: Windows takes only so long a line. */
function inLines(start: readonly string[], files: readonly string[]): { command: string[]; files: string[] }[] {
  const out: { command: string[]; files: string[] }[] = [];
  for (const f of files) {
    const last = out.at(-1);
    if (last && [...last.command, f].join(" ").length <= LINE_MAX) { last.command.push(`./${f}`); last.files.push(f); }
    else out.push({ command: [...start, `./${f}`], files: [f] });
  }
  return out;
}
/**
 * The locked tests one by one, whatever the project's own command makes of them: with the flags and the variables its checks at
 * `base` give `bun test`, and from the folder those run in, where the settings lie that they need.
 */
export async function byName(dir: string, base: string, ci: readonly string[][], locked: readonly string[]): Promise<Added[]> {
  const its = opensTo(ci, (await packageAt(dir, base)).scripts).filter((s) => s.dir !== null && isBunTest(s.words)).map((s) => ({ ...wordsOf(s.words), env: s.env, at: s.dir! })).filter((w) => !w.byName && !w.flags.some((f) => /["']/.test(f)));
  const inside = (f: string, at: string) => !at || f.startsWith(`${at}/`);
  /** Nobody can tell where the project runs them: where the nearest settings of `bun test` lie. */
  const nearest = (f: string) => { let at = path.posix.dirname(f); while (at !== "." && !existsSync(path.join(dir, at, "bunfig.toml"))) at = path.posix.dirname(at); return at === "." ? "" : at; };
  const groups = new Map<string, { at: string; files: string[]; how?: (typeof its)[number] }>();
  for (const f of locked) {
    const how = its.filter((w) => inside(f, w.at)).sort((a, b) => b.at.length - a.at.length)[0];
    const at = how?.at ?? (ci.every((c) => c.join(" ") === "git diff --check") ? "" : nearest(f)), g = groups.get(at) ?? { at, files: [], ...(how ? { how } : {}) };
    g.files.push(at ? f.slice(at.length + 1) : f);
    groups.set(at, g);
  }
  return [...groups.values()].flatMap(({ at, files, how }) => inLines(["bun", "test", ...(at ? [`--cwd=${at}`] : []), ...without(how?.flags ?? [])], files).map((x) => ({ ...x, env: plainEnv(how?.env ?? {}), ...(at ? { at } : {}) })));
}
const RUNNERS = ["bunx", "npx", "bun", "pnpm", "yarn", "npm", "exec", "x", "--bun", "--no-install", "--"];
/**
 * The same for locked tests of vitest or jest: one way for each step of the project's checks at `base` that runs such a tool, since only
 * one of them may know these files. The tool is the one of the project's own packages, with that step's settings, in its folder
 * (`bun x` takes no notice of `--cwd`, `bun run` does).
 */
export async function byOtherTool(dir: string, base: string, ci: readonly string[][], locked: readonly string[]): Promise<Added[]> {
  const out: Added[] = [];
  for (const s of opensTo(ci, (await packageAt(dir, base)).scripts)) {
    const n = s.words.findIndex((w) => w === "vitest" || w === "jest"), more = s.words.slice(n + 1);
    if (n < 0 || s.dir === null || !s.words.slice(0, n).every((w) => RUNNERS.includes(w)) || more.some((w) => /["'$]|^--(?:root|dir|rootDir)(?:=|$)/.test(w))) continue;
    const tool = s.words[n]!, at = s.dir, flags = more.flatMap((w, i) => (/^(?:-c|--(?:config|project|environment|selectProjects))$/.test(w) && more[i + 1] ? [w, more[i + 1]!] : /^--(?:config|project|environment|globals|selectProjects)(?:=|$)/.test(w) ? [w] : []));
    const files = locked.filter((f) => { const other = OTHERS.exec(readFileSync(path.join(dir, f), "utf8"))?.[0]; return (!at || f.startsWith(`${at}/`)) && (!other || other.includes(tool)); }).map((f) => (at ? f.slice(at.length + 1) : f));
    out.push(...inLines([...(at ? ["bun", `--cwd=${at}`, "run"] : ["bun", "x", "--no-install"]), tool, ...(tool === "vitest" ? ["run", "--reporter=verbose", "--coverage.enabled=false"] : ["--verbose", "--coverage=false"]), ...flags, ...(tool === "jest" ? ["--runTestsByPath"] : [])], files).map((x) => ({ ...x, env: plainEnv(s.env), ...(at ? { at } : {}) })));
  }
  return out;
}
const plainOut = (out: string): string[] => Bun.stripANSI(out).replaceAll("\\", "/").split(/\r?\n/);
const naming = (f: string): RegExp => new RegExp(`(?:^|[^\\w.-])${RegExp.escape(f)}(?![\\w-])`);
/** What jest says about each file below its name. */
function belowIn(lines: readonly string[], f: string): string[] | null {
  const from = lines.findIndex((l) => /^\s*(?:PASS|FAIL)\s/.test(l) && naming(f).test(l));
  if (from < 0) return null;
  const n = lines.slice(from + 1).findIndex((l) => /^\s*(?:PASS|FAIL)\s|^Test Suites:/.test(l));
  return lines.slice(from + 1, n < 0 ? undefined : from + 1 + n);
}
/**
 * Whether a test tool ran this file: only a line with a result counts. One that finds nothing repeats the names it was asked for
 * (`filter: a.test.ts`), and one told to skip them all names them too.
 */
export function sawRun(out: string, f: string): boolean {
  const lines = plainOut(out), name = naming(f), below = belowIn(lines, f);
  if (below && below.some((l) => /^\s*○/.test(l)) && !below.some((l) => /^\s*[✓√✔×✕✖✗✘]/.test(l))) return false;
  return lines.some((l) => (/^\s*(?:[✓√✔×✕✖✗✘❯]|PASS\b|FAIL\b|ok\b|not ok\b)/.test(l) || l.trimEnd().endsWith(`${f}:`)) && name.test(l));
}
/** Tests of a locked file that the tool skipped though the file itself does not. */
export function leftOut(out: string, f: string, text: string): string[] {
  // Then the file, or its test, decides by itself what runs here.
  if (/\b(?:skipIf|runIf)\b|\bdescribe\s*\.\s*(?:skip|todo)\b|\bx(?:it|test|describe)\b|\.\s*only\b/.test(text)) return [];
  const lines = plainOut(out).map((l) => l.replace(/\s*\[skipped\]\s*$/, "").replace(/\s+\(?\d+(?:\.\d+)?\s?m?s\)?$/, "").trimEnd()), below = belowIn(lines, f) ?? [];
  return testNames(text).filter((n) => lines.some((l) => /^\s*↓/.test(l) && naming(f).test(l) && l.endsWith(` > ${n}`)) || below.some((l) => /^\s*○/.test(l) && l.replace(/^\s*○\s+(?:skipped\s+)?/, "") === n.split(" > ").at(-1)));
}
/** The lines of vitest or jest that name what failed, without how long it took. */
const redLines = (out: string): string[] => Bun.stripANSI(out).replaceAll("\\", "/").split(/\r?\n/).flatMap((l) => (/^\s*(?:×|✕|✗|FAIL)\s/.test(l) ? [l.trim().replace(/\s*\(?\d+(?:\.\d+)?\s?m?s\)?$/, "").replace(/\s+/g, " ")] : []));
/** A test tool's own import. One without any is run by `bun test`, which gives `test` and `expect` by itself, when that is what the project's checks come down to. */
const OTHERS = /["'](?:vitest|@jest\/globals|node:test|mocha|ava|tap|uvu|@playwright\/test|cypress)(?:\/[\w/-]+)?["']/;
const isBuns = (text: string, bun: boolean): boolean => text.includes("bun:test") || (bun && !OTHERS.test(text));
/** Whether the checks come down to `bun test` and no other test tool; the starter's placeholder does, since the engine adds one. */
const testsWithBun = (ci: readonly string[][], scripts: Readonly<Record<string, unknown>>): boolean => {
  const all = opensTo(ci, scripts), others = /\b(?:vitest|jest|mocha|ava|tap|playwright|cypress)\b/i;
  return !all.some((s) => !isBunTest(s.words) && others.test(s.words.join(" "))) && (all.some((s) => isBunTest(s.words)) || all.every((s) => s.words.join(" ") === "git diff --check"));
};
/** `unrun`: the locked tests that the project's own `bun test` leaves out by the files it names. `extra`: the added command that runs tests no command named. `unsure`: another tool or script decides which tests run. */
export interface CiPlan { commands: string[][]; extra: string[] | null; unsure: boolean; unrun?: string[] }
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
  const locked = acceptance.filter((f) => TEST_FILE.test(f)), open = ci.map((c) => opened(c, scripts)), own = open.filter(isBunTest).map(wordsOf);
  const out = placeholder && locked.length ? [...ci, run(locked)] : [...ci], as = (extra: string[] | null, unsure = false): CiPlan => ({ commands: extra ? [...out, extra] : out, extra, unsure, ...(!unsure && unrun.length ? { unrun } : {}) });
  let unrun: string[] = [];
  if (own.some((w) => !w.files.length && !w.byName)) return as(null);
  // Another test tool beside it has tests of its own, in files of the same names.
  const others = open.some((c) => !isBunTest(c) && /\b(?:test|tests|vitest|jest|mocha|ava|tap|playwright|cypress)\b/i.test(c.join(" ")));
  if (!placeholder && (!own.length || others)) return as(null, true);
  // Also inside a script that does more, such as a set-up first: what it runs there needs no second run without it.
  const inside = opensTo(ci, scripts).filter((s) => isBunTest(s.words)).map((s) => ({ ...wordsOf(s.words), at: s.dir, loose: s.loose }));
  const covered = (f: string) => inside.some((w) => {
    if (w.byName || w.loose || (w.at && !f.startsWith(`${w.at}/`))) return false;
    const its = `./${w.at ? f.slice(w.at.length + 1) : f}`;
    return w.files.length ? w.files.some((a) => its.includes(a.replaceAll("\\", "/"))) : true;
  });
  const left = tracked.filter((f) => TEST_FILE.test(f) && !NOT_ITS.test(f) && !acceptance.includes(f) && !covered(f));
  if (!placeholder) unrun = acceptance.filter((f) => TEST_FILE.test(f) && !covered(f));
  if (!left.length) return as(null);
  // Run as the project runs its own: with the same setup and time.
  const flags = own.find((w) => !w.byName)?.flags ?? [];
  if (run(left, flags).join(" ").length <= LINE_MAX) return as(run(left, flags));
  const all = ["bun", "test", ...flags];
  return { commands: [...ci, all], extra: all, unsure: false, ...(unrun.length ? { unrun } : {}) };
}

const NO_LOAD = "does not load, or fails outside its tests";
/** The failed tests of a `bun test`, by file and name, each with what was said about it; null when something failed that no file can be named for. */
export function failuresOf(out: string): Map<string, string> | null {
  const failed = new Map<string, string>();
  let file = "", said: string[] = [], outside = 0;
  const add = (what: string) => { failed.set(`${file}: ${what}`, `${failed.get(`${file}: ${what}`) ?? ""}${said.join("\n")}\n`); said = []; };
  for (const line of out.replaceAll("\\", "/").split(/\r?\n/)) {
    const at = /^(\S.*[._](?:test|spec)\.[cm]?[jt]sx?):$/.exec(line), no = /^\(fail\) (.+?)(?: \[[\d.]+m?s\])?$/.exec(line);
    if (at) { file = at[1]!; said = []; }
    else if (no) add(no[1]!);
    else if (/^\((?:pass|skip|todo)\) /.test(line)) said = [];
    else if (line === "# Unhandled error between tests") { if (!file) return null; outside++; add(NO_LOAD); }
    else said.push(line);
  }
  return failed.size && outside >= Number(/^ *(\d+) errors?$/m.exec(out)?.[1] ?? 0) ? failed : null;
}
export const failedTests = (out: string): string[] | null => { const f = failuresOf(out); return f && [...f.keys()]; };
/** How long one command may take; installing packages and building get this many times as long (PRD 19.3 M-4). */
export const LIMIT_MS = 120_000, SLOW = 5;
export interface AtBase { ci: readonly string[][]; /** The folder is the run's own, not a person's. */ own: boolean; signal?: AbortSignal; limitMs?: number; /** This round went on without the packages, whose install was broken before too. */ uninstalled?: boolean }
type Run = (c: readonly string[], env?: Readonly<Record<string, string>>) => Promise<Ran>;
/**
 * The version before the change in a folder of its own, with its packages, for what is said to have been broken before: nothing the
 * change installed or built may be there, or its own fault would show up in the old version too. Null when that version cannot be
 * put up here, so nothing is known about it and nothing is excused.
 */
export async function atBase<T>(dir: string, base: string, o: AtBase, look: (at: string, run: Run, prep: Prep) => Promise<T | null>, bare = false): Promise<T | null> {
  // A person's working copy may hold what the tests need and git does not (`.env`): without it the old version would fail on that alone.
  if (!o.own && (await ignoredIn(dir)).some((f) => !isPackages(f))) return null;
  const tmp = mkdtempSync(path.join(tmpdir(), "aidlc-base-")), at = path.join(tmp, "v"), env = projectEnv(path.join(tmp, "home"));
  mkdirSync(path.join(tmp, "home"));
  const run: Run = (c, more = {}) => sh(c[0] === "bun" ? [process.execPath, ...c.slice(1)] : [...c], at, (o.limitMs ?? LIMIT_MS) * (kindOf(c, scriptsOf(at)) ? SLOW : 1), { ...env, ...more }, { group: true, signal: o.signal });
  try {
    if (!(await previewTree(dir, at, base).then(() => true, () => false))) return null;
    const prep = prepOf(at, o.ci), scripts = scriptsOf(at);
    // Its packages the way its own checks install them, when a command does just that.
    const its = prep.own ? o.ci.filter((c) => installs(c, scripts) && kindOf(c, scripts)?.alone) : [];
    if (!bare) for (const c of its.length ? its : prep.install ? [prep.install] : []) if ((await run(c)).exit !== 0 && !o.uninstalled) return null;
    return o.signal?.aborted ? null : await look(at, run, prep);
  } finally {
    await dropWorktree(dir, at).catch(() => {});
    try { rmSync(tmp, { recursive: true, force: true, maxRetries: 3 }); } catch { /* the system's own temp folder */ }
  }
}
/** Before `cmd` at the old version: what the checks do ahead of it. "no": a step of it failed; "unbuilt": only the build did. */
async function ahead(run: Run, prep: Prep, scripts: Readonly<Record<string, unknown>>, o: AtBase & { unbuilt?: boolean }, until?: string): Promise<"ok" | "unbuilt" | "no"> {
  let how: "ok" | "unbuilt" = "ok";
  const build = prep.build?.join(" ");
  for (const c of withPrep(o.ci, { ...prep, install: null, build: o.unbuilt ? null : prep.build }, scripts)) {
    if (c.join(" ") === until) break;
    if (c.join(" ") === "git diff --check" || isBunTest(c) || (installs(c, scripts) && kindOf(c, scripts)?.alone)) continue;
    const r = await run(c), tests = opensTo([c], scripts).some((s) => RUNS_TESTS.test(s.words.join(" ")));
    if (r.exit !== 0 && c.join(" ") === build && !r.stopped) how = "unbuilt";
    else if (r.exit !== 0 && (kindOf(c, scripts) || !tests)) return "no";
  }
  return how;
}
/** The files of a command that were there at `base`; null when none was, so the old version says nothing about them. */
async function thereAt(dir: string, base: string, cmd: Added): Promise<string[] | null> {
  const had = new Set(await names(dir, "ls-tree", "-r", "--name-only", base)), there = cmd.command.filter((a) => !a.startsWith("./") || had.has(path.posix.join(cmd.at ?? "", a.slice(2))));
  return cmd.command.some((a) => a.startsWith("./")) && !there.some((a) => a.startsWith("./")) ? null : there;
}
/** What a test says that looks at what a build makes. */
const BUILT = /["'`/](?:dist|build|out|output|public|\.next|\.output|\.svelte-kit)(?:["'`/])/;
/** The tests that failed at an old version, in the folder `at`; without its build, only the ones that have nothing to do with it. */
function redThere(out: string, how: "ok" | "unbuilt", at: string): string[] {
  const about = (name: string) => { try { return BUILT.test(readFileSync(path.join(at, name.slice(0, name.indexOf(": "))), "utf8")); } catch { return true; } };
  return [...failuresOf(out) ?? []].flatMap(([name, said]) => (how === "unbuilt" && (name.endsWith(NO_LOAD) || about(name) || /cannot find|no such file|ENOENT|not found/i.test(said)) ? [] : [name]));
}
/**
 * Which tests of `cmd` already failed at `base`, the version before the change: nobody ran them until now (PRD 19.1 Q-4), so they
 * are no fault of this request. Everything the checks do before them is done there first; when that fails, nothing is excused, but for
 * a build this change repaired: then only a test that has nothing to do with what a build makes. `unbuilt`: this round went on
 * without the build, which was broken before too.
 */
export async function failedBefore(dir: string, base: string, cmd: Added, o: AtBase & { unbuilt?: boolean }): Promise<string[]> {
  const there = await thereAt(dir, base, cmd);
  // One that stops at its first failure does not say what else fails.
  if (!there || cmd.command.some((a) => a.startsWith("--bail"))) return [];
  return (await atBase(dir, base, o, async (at, run, prep) => {
    const how = await ahead(run, prep, scriptsOf(at), o);
    if (how === "no") return null;
    const r = await run(there, cmd.env);
    return r.stopped ? null : redThere(r.out, how, path.join(at, cmd.at ?? ""));
  })) ?? [];
}
/** The same for vitest and jest, whose output names what failed on lines of its own. */
async function redBefore(dir: string, base: string, cmd: Added, o: AtBase & { unbuilt?: boolean }): Promise<string[]> {
  const there = await thereAt(dir, base, cmd);
  return (there && (await atBase(dir, base, o, async (at, run, prep) => {
    if ((await ahead(run, prep, scriptsOf(at), o)) !== "ok") return null;
    const r = await run(there, cmd.env);
    return r.stopped ? null : redLines(r.out);
  }))) ?? [];
}
/** Which of these locked tests vitest or jest found at the old version: true or false; a file that was not there yet has no answer. */
async function seenBefore(dir: string, base: string, ci: readonly string[][], files: readonly string[], o: AtBase & { unbuilt?: boolean }): Promise<Record<string, boolean>> {
  const had = new Set(await names(dir, "ls-tree", "-r", "--name-only", base)), old = files.filter((f) => had.has(f)), out: Record<string, boolean> = {};
  if (!old.length) return out;
  const ways = await byOtherTool(dir, base, ci, old);
  await atBase(dir, base, o, async (at, run) => {
    for (const f of old) out[f] = false;
    for (const w of ways) { const said = (await run(w.command, w.env)).out; for (const f of w.files!) { const its = path.posix.join(w.at ?? "", f); if (sawRun(said, f) && !leftOut(said, f, readFileSync(path.join(at, its), "utf8")).length) out[its] = true; } }
    return null;
  });
  return out;
}
/** An output line by line, without what differs from one run or one folder to the next: times, places in a file, made-up names. File names stay whole. */
function plainLines(out: string, dirs: readonly string[]): string[] {
  let text = Bun.stripANSI(out).replaceAll("\\", "/");
  for (const d of dirs) for (const f of [d, (() => { try { return realpathSync.native(d); } catch { return d; } })()]) { const its = f.replaceAll("\\", "/"); text = text.replaceAll(its, ".").replaceAll(encodeURI(its), "."); }
  // The home folder a round gets, and the log a package manager leaves there, have another name each time.
  text = text.replace(/(?:[A-Za-z]:)?[^\s"'(]*\/aidlc-(?:ci-home|base)-\w+(?:\/home)?/g, "~").replace(/^.*\bcomplete log of this run\b.*$/gm, "");
  return text.split(/\r?\n/).map((l) => l.replace(/\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,}\b/gi, "#").replace(/:\d+(?::\d+)?\b|\(\d+,\d+\)/g, ":0").replace(/\b\d+(?:\.\d+)?\s?(?:ms|s|kB|MB|B)\b/g, "0").replace(/\[\d+(?:\/\d+)?\]|\(\d+\/\d+\)|\b\d+(?= (?:packages?|installs?|modules|pages|files)\b)/g, "#").replace(/^\s*>?\s*\d+ [|│].*$/, "").replace(/^\s*\d+:\d+(?=\s)/, "0:0").replace(/\s+/g, " ").trim()).filter((l) => l && !/^\^+$/.test(l));
}
/** Settings of tools a build does not load. */
const NO_BUILD = /^(?:eslint|prettier|stylelint|playwright|cypress|vitest|jest|commitlint|lint-staged|knip|drizzle|release)\b/;
const SAYS_FAILED = /\b(?:error|errors|fail|failed|failure|cannot|could not|can't|couldn't|not found|no such|unable|denied|refused|invalid|ERR!|E[A-Z]{4,}|40[134])\b/i;
/** The packages a change adds or asks for in another version, by the names in its package.json files. */
async function addedPackages(dir: string, base: string): Promise<string[]> {
  const at = async (rev: string, f: string) => { try { const r = await gitRun(["show", `${rev}:${f}`], dir), p = JSON.parse(r.stdout ?? r.out) as Record<string, object | undefined>; return [p.dependencies, p.devDependencies, p.optionalDependencies, p.overrides, p.resolutions].flatMap((l) => Object.entries(l ?? {}).map(([n, v]) => `${n} ${JSON.stringify(v)}`)); } catch { return []; } };
  const out = new Set<string>();
  for (const f of (await names(dir, "diff", "--name-only", "--no-renames", base, "HEAD")).filter((f) => path.posix.basename(f) === "package.json")) { const had = await at(base, f); for (const n of await at("HEAD", f)) if (!had.includes(n)) out.add(n.slice(0, n.indexOf(" "))); }
  return [...out];
}
/** What broke an install or a build. `mine`: lines the old version did not say that name a file of the project; `other`: the rest of what is new. */
interface Broke { mine: string[]; other: string[] }
/**
 * Whether installing or building already failed before this change (nobody ran either until now, PRD 19.3 M-3): one that needs a key, or that
 * main left broken, would hold up every request of the project. `now`: what it said this time. Null when it worked before or nobody
 * can tell. Which words mean a fault nobody can know for every tool: a new line that names a file is held against the change, any
 * other is told to QA.
 */
export async function brokenBefore(dir: string, base: string, what: "install" | "build", now: string, o: AtBase): Promise<Broke | null> {
  if ((await gitRun(["cat-file", "-e", `${base}:package.json`], dir)).exit !== 0) return null;
  const files = (await names(dir, "ls-files")).filter((f) => /\.\w+$/.test(f)), gone = (await names(dir, "diff", "--name-only", "--no-renames", "--diff-filter=D", base, "HEAD")).map((f) => path.posix.basename(f).replace(/\.\w+$/, ""));
  // A tool names a file from the folder it runs in: that of the step, or of the package the file belongs to.
  const homes = files.filter((f) => path.posix.basename(f) === "package.json" && f.includes("/")).map((f) => `${path.posix.dirname(f)}/`);
  const lists = await packagesChanged(dir, base, "HEAD"), news = lists && what === "install" ? await addedPackages(dir, base) : [], touched = await names(dir, "diff", "--name-only", "--no-renames", base, "HEAD"), scripts = scriptsOf(dir);
  return atBase(dir, base, o, async (at, run, prep) => {
    const c = prep[what];
    if (!c || (what === "build" && (await ahead(run, prep, scriptsOf(at), o, c.join(" "))) !== "ok")) return null;
    const r = await run(c);
    if (r.exit === 0 || r.stopped) return null;
    // The change is in what this step itself runs: whatever it says anew comes from there, also when it names no file.
    const lines = (s: typeof scripts) => opensTo([c, ...(what === "install" ? ["preinstall", "install", "postinstall", "prepare"].filter((k) => typeof s[k] === "string").map((k) => ["bun", "run", k]) : [])], s).map((x) => x.words.join(" ")).join("\n");
    const itself = lines(scripts), own = itself !== lines(scriptsOf(at)) || touched.some((f) => itself.includes(path.posix.basename(f)) || (what === "install" && /^(?:\.npmrc|\.yarnrc(?:\.yml)?|bunfig\.toml|pnpm-workspace\.yaml)$/.test(f)));
    const settings = what === "build" && touched.some((f) => /^(?:[\w.-]+\.config\.\w+|tsconfig[\w.-]*\.json)$/.test(path.posix.basename(f)) && !NO_BUILD.test(path.posix.basename(f)));
    const at0 = opensTo([c], scripts).flatMap((s) => (s.dir ? [`${s.dir}/`] : [])), within = [...new Set([...at0, ...homes])];
    const spelled = [...new Set(files.flatMap((f) => [f, ...within.filter((h) => f.startsWith(h)).map((h) => f.slice(h.length))]))];
    const namesOne = (l: string) => spelled.some((f) => l.includes(f) && new RegExp(`(?:^|[^\\w-])${RegExp.escape(f)}(?![\\w-])`).test(l)) || gone.some((g) => new RegExp(`/${RegExp.escape(g)}(?![\\w-])`).test(l));
    // The same words about another address are no new trouble: a page the change adds fails for the key that was missing before.
    const words = (l: string) => l.replace(/(["'`])\/[^"'`]*\1/g, "''").replace(/(^|[\s(])\/[^\s"'`,:)]*/g, "$1/"), had = plainLines(r.out, [at]), knew = new Set(had.map(words));
    const was = new Map<string, number>(), mine: string[] = [], other: string[] = [];
    for (const l of had) was.set(l, (was.get(l) ?? 0) + 1);
    let before = "";
    for (const l of plainLines(now, [dir])) {
      const n = was.get(l) ?? 0, above = before;
      // What bun starts is no line about a file.
      before = l.startsWith("$ ") ? "" : l;
      if (n) { was.set(l, n - 1); continue; }
      // A compiler names the file on one line and says what is wrong with it on the next.
      const its = own || namesOne(l) || (above !== "" && namesOne(above) && !knew.has(words(l))) || (settings && !knew.has(words(l))) || (!/^(?:\+|installed) |^(?:npm )?warn(?:ing)?\b/i.test(l) && news.some((p) => new RegExp(`(?<![\\w@.-]|@[\\w.-]+/)${RegExp.escape(p)}(?![\\w-])`).test(l))) || (news.length > 0 && SAYS_FAILED.test(l) && !/^(?:npm )?warn(?:ing)?\b/i.test(l));
      (its ? mine : other).push(l);
    }
    return { mine, other };
  }, what === "install");
}
const RUNS_TESTS = /\b(?:tests?|vitest|jest|mocha|ava|tap|playwright|cypress)\b/i;
/**
 * The change's own tests on the code before it (PRD 19.9, K-5): which of them fail there, so passing now proves something. That
 * version stands in a folder of its own with its own packages and build, and the tests run as the project runs them, so nothing of
 * the change is there but the tests. Null: that says nothing, as for a test of another tool or one that does not even load there.
 */
export async function provenBy(dir: string, base: string, head: string, tests: readonly string[], o: AtBase): Promise<string[] | null> {
  const bun = testsWithBun(o.ci, scriptsOf(dir)), its = tests.filter((f) => isBuns(readFileSync(path.join(dir, f), "utf8"), bun));
  if (!its.length) return null;
  const ways = await byName(dir, base, o.ci, its);
  return atBase(dir, base, o, async (at, run, prep) => {
    const how = await ahead(run, prep, scriptsOf(at), o);
    if (how === "no") return null;
    await git(at, "checkout", "-q", head, "--", ...its.map((f) => `:(literal)${f}`));
    const out: string[] = [];
    let unknown = false;
    for (const w of ways) {
      const r = await run(w.command, w.env);
      if (r.stopped) return null;
      if (r.exit === 0) continue;
      const failed = [...redThere(r.out, how, path.join(at, w.at ?? ""))].filter((name) => !name.endsWith(NO_LOAD));
      if (!failed.length) unknown = true;
      out.push(...failed.map((name) => (w.at ? `${w.at}/${name}` : name)));
    }
    return out.length || !unknown ? out : null;
  });
}
/** What the engine had to do to end a command, for the Software Engineer who can repair the test and for QA. */
export const endedBy = (r: Ran, limitMs: number): string[] =>
  r.stopped === "time" ? [`It was still running after ${Math.round(limitMs / 1000)} seconds, so the engine stopped it.`]
  : r.left ? [`It ended but left a program running, which the engine ${r.left === "stopped" ? "stopped" : "could not stop"}. A test has to stop what it starts.`] : [];

/** What a script says about the tests, in package.json: its scripts and the settings of a test tool. */
const testsIn = (text: string | null, only = false): string | null => {
  try {
    const j = JSON.parse(text ?? "") as Record<string, unknown>, s = (j.scripts ?? {}) as Record<string, unknown>;
    // `only`: the scripts about tests, not the ones that start or build the app.
    return JSON.stringify([only ? Object.entries(s).filter(([k]) => /test|check|cek|lint|ci\b/i.test(k)) : j.scripts, ...TOOLS.map((k) => j[k])]);
  } catch { return null; }
};
interface Guard { /** Puts back what changed since, and names it. */ putBack: () => string[]; /** A locked test that only another tool than `bun test` runs. */ foreign: boolean }
/** The files that decide what the tests prove, as they are on disk: the locked tests, and at the root what says how tests run. */
export async function guarded(dir: string, lockedPaths: readonly string[], bun: boolean): Promise<Guard> {
  const locked = lockedPaths.length ? await names(dir, "ls-files", "--", ...lockedPaths) : [];
  const read = (f: string) => { try { return readFileSync(path.join(dir, f)); } catch { return null; } };
  const setup = () => readdirSync(dir).filter((f) => TEST_SETUP.test(f));
  const was = new Map([...locked, ...setup(), "package.json"].map((f) => [f, read(f)] as const));
  const same = (f: string) => {
    const [a, b] = [was.get(f) ?? null, read(f)];
    // Packages may be written there; how the tests run may not.
    if (f === "package.json") return testsIn(a && a.toString()) === testsIn(b && b.toString());
    return a === null || b === null ? a === b : a.equals(b);
  };
  return {
    foreign: locked.some((f) => TEST_FILE.test(f) && !isBuns(was.get(f)?.toString() ?? "", bun)),
    putBack: () => [...new Set([...was.keys(), ...setup()])].filter((f) => !same(f)).map((f) => {
      const a = was.get(f) ?? null, at = path.join(dir, f);
      if (a === null) rmSync(at, { recursive: true, force: true }); else { mkdirSync(path.dirname(at), { recursive: true }); writeFileSync(at, a); }
      return f;
    }),
  };
}

/**
 * Runs the project's CI commands in order and stops at the first failure; keeps the last lines of each output.
 * The commands run code an agent wrote, so they get an empty home folder: no sign-in or key files of the person to read.
 * `bun` is the engine's own runtime, started by its path: behind Windows' `bun.cmd` what a test left running is not found.
 * `seenIn`: a file outside the project where `bun test` lists the files it ran, whatever its settings let it print.
 * `ready`: called once the packages are in, before the first command that does something else.
 * `signal`: a person stopped the work, so the command at work ends and none follows; what is returned is then no result.
 */
export async function runCi(dir: string, cfg: ProjectConfig, limitMs = LIMIT_MS, signal?: AbortSignal, watch: readonly string[] = [], more: Readonly<Record<string, string>> = {}, seenIn?: string, ready?: () => Promise<void>): Promise<CiRun> {
  const home = mkdtempSync(path.join(tmpdir(), "aidlc-ci-home-")), env = { ...projectEnv(home), ...more };
  const commands: CiCommand[] = [], unseen = new Set(watch);
  const rewrote = new Set<string>();
  let failed: string[] | null = null, broken: string | null = null, said: string | undefined, out = "";
  const scripts = scriptsOf(dir), kinds = cfg.ci.map((c) => kindOf(c, scripts)), brings = kinds.findLastIndex((k) => k?.kind === "install" && k.alone);
  let readied = false;
  const guard = await guarded(dir, cfg.lockedPaths, testsWithBun(cfg.ci, scripts));
  try {
    for (const [n, cmd] of cfg.ci.entries()) {
      const what = kinds[n]!, kind = what?.alone ? what.kind : null, limit = what ? limitMs * SLOW : limitMs;
      // Not before the last command that brings packages; what git looks at needs none.
      if (!readied && n > brings && what?.kind !== "install" && cmd[0] !== "git") { await ready?.(); readied = true; }
      const listed = seenIn && isBunTest(cmd) ? ["test", "--reporter=junit", `--reporter-outfile=${seenIn}`, ...cmd.slice(2)] : cmd.slice(1);
      const run = () => sh(cmd[0] === "bun" ? [process.execPath, ...listed] : cmd, dir, limit, env, { group: true, signal });
      let r = await run();
      // Once more by itself: what was downloaded is kept, and a network comes back.
      if (kind === "install" && notItsFault(kind, r, limit)) { const first = r.ms; r = await run(); r.ms += first; }
      broken = kind && notItsFault(kind, r, limit);
      out = r.out;
      commands.push({ command: cmd.join(" "), exit: r.exit, ms: r.ms, tail: [...r.out.trim().split(/\r?\n/).slice(-20), ...endedBy(r, limit)].join("\n").trim() });
      const ran = `${r.out}${seenIn && existsSync(seenIn) ? readFileSync(seenIn, "utf8") : ""}`.replaceAll("\\", "/");
      for (const f of unseen) if (listed.some((a) => a.startsWith("--reporter-outfile=")) ? ran.includes(f) : sawRun(ran, f)) unseen.delete(f);
      // The folder is put back after the checks, so nobody would see that a build rewrote what the tests then ran. Put back at once,
      // a project whose formatter or tests always write there goes on; whoever asked runs the locked tests by name after it.
      const changed = guard.putBack(), last = commands.at(-1)!;
      for (const f of changed) rewrote.add(f);
      if (r.exit !== 0) { said = r.out; failed = isBunTest(cmd) && !r.stopped ? failedTests(r.out) : null; break; }
      if (!changed.length) continue;
      const which = changed.slice(0, 20).join(", ");
      // Only the command itself runs another tool's tests, so what it saw of them cannot be run again apart.
      if (guard.foreign && changed.some((f) => /\.[cm]?[jt]sx?$/.test(f)) && opensTo([cmd], scripts).some((s) => RUNS_TESTS.test(s.words.join(" ")))) {
        last.exit = 1;
        last.tail = `${last.tail}\nThis command changed files that decide what the tests prove, while it ran: ${which}. No build, script or test may write there.`.trim();
        break;
      }
      last.tail = `${last.tail}\nNOTE This command changed files that decide what the tests prove: ${which}. They were put back as they were after it.`.trim();
    }
    // One command that installs and tests leaves no moment between: then after it. Without the packages it would only say they are missing.
    if (!readied && !broken && commands.length > brings && !(commands.at(-1)?.exit && kinds[commands.length - 1]?.kind === "install" && kinds[commands.length - 1]!.alone) && !signal?.aborted) await ready?.();
  } finally {
    // A package manager keeps its downloads there; a program that would not stop may still hold a file of it open.
    try { rmSync(home, { recursive: true, force: true, maxRetries: 3 }); } catch { /* the system's own temp folder */ }
  }
  return { pass: commands.every((c) => c.exit === 0), ms: commands.reduce((n, c) => n + c.ms, 0), commands, out, ...(failed ? { failed } : {}), ...(said === undefined ? {} : { said }), ...(broken ? { broken } : {}), ...(rewrote.size ? { rewrote: [...rewrote] } : {}), ...(unseen.size ? { unseen: [...unseen] } : {}) };
}

interface Checks {
  base: string; head: string; signal?: AbortSignal; watch?: readonly string[]; limitMs?: number;
  /** The locked acceptance tests, as `acceptance` lists them. */
  locked?: readonly string[];
  /** The folder is the run's own, not a person's, so packages of another list may be thrown away. */
  own?: boolean;
  /** The project's own checks, without what the engine added; `extra`: that, tests no check ran until now. */
  ci?: readonly string[][];
  extra?: readonly string[] | null;
  /** Locked tests the project's own check does not name (`CiPlan.unrun`): they always run by name. */
  unrun?: readonly string[];
  /** What is done to the change once the packages are in, before anything is built or tested. */
  ready?: () => Promise<void>;
  /** Whether this version of the change stopped for that reason before. */
  stopped?: (why: string) => boolean;
}
/** Whether a command failed for a package that is on the project's list and not there: a wrong path or a name nobody listed is the change's own. */
async function lacksPackage(dir: string, base: string, said: string): Promise<boolean> {
  const missing = [...said.matchAll(/(?:cannot find (?:module|package)|could not resolve:?|can't resolve|module not found:?)\s*["'`]([^"'`]+)["'`]/gi)].map((m) => m[1]!);
  // A tool that only a script of this change names is its own word, not a package that could not come.
  const tool = (/command not found: ([\w@./-]+)/i.exec(said) ?? /['"]?([\w@./-]+)['"]? is not recognized/i.exec(said) ?? /([\w@./-]+): (?:command )?not found/i.exec(said))?.[1];
  if (!missing.length && tool && JSON.stringify(scriptsOf(dir)).includes(tool) && !JSON.stringify((await packageAt(dir, base)).scripts).includes(tool) && !(await addedPackages(dir, base)).length) return false;
  if (!missing.length) return /command not found|not recognized|could not find an existing|script not found/i.test(said);
  const listed = (await names(dir, "ls-files")).filter((f) => path.posix.basename(f) === "package.json").flatMap((f) => {
    try { const p = JSON.parse(readFileSync(path.join(dir, f), "utf8")) as Record<string, object | undefined>; return [p.dependencies, p.devDependencies, p.optionalDependencies].flatMap((l) => Object.keys(l ?? {})); } catch { return []; }
  });
  return missing.every((m) => listed.some((p) => m === p || m.startsWith(`${p}/`)));
}
/**
 * A run's checks with the project's packages installed and its build made first. What was broken before this change is said and does
 * not hold it up, be it the install, the build or a test nobody ran until now; the rest runs all the same. `setup`: what of the
 * change decides how the tests run.
 */
export async function runChecks(dir: string, cfg: ProjectConfig, prep: Prep, o: Checks): Promise<CiRun & { setup?: string[] }> {
  const changed = (await names(dir, "diff", "--name-only", o.base, o.head)).filter(isPackageList), problem = packageProblem(dir);
  // bun runs tests beside a package.json nobody can read, so everything would look green without packages and without a build.
  if (problem && changed.includes("package.json")) return { pass: false, ms: 0, commands: [{ command: "read package.json", exit: 1, ms: 0, tail: `package.json is not valid JSON, so nothing could be installed or built: ${problem}` }] };
  const scripts = scriptsOf(dir), installing = prep.install?.join(" "), built = prep.build?.join(" "), said: CiCommand[] = [];
  const before: AtBase & { unbuilt?: boolean } = { ci: o.ci ?? cfg.ci, own: !!o.own, signal: o.signal, limitMs: o.limitMs };
  const run = async (p: Prep) => {
    const all = withPrep(cfg.ci, p, scripts, changed.length > 0), its = o.own ? all.filter((c) => c.join(" ") === installing || installs(c, scripts)).map((c) => c.join(" ")) : [];
    if (its.length) await freshPackages(dir);
    const ci = await runCi(dir, { ...cfg, ci: all }, o.limitMs, o.signal, o.watch, {}, undefined, o.ready);
    // Its own change of how packages come in is the Software Engineer's to repair; resuming would only stop at it again.
    if (ci.broken && ci.commands.at(-1)!.command !== built && (await installChanged(dir, o.base, o.head))) {
      ci.commands.at(-1)!.tail += `\n${ci.broken} This change also changes how packages are installed, so look there first.`;
      delete ci.broken;
    }
    if (ci.commands.some((c) => c.exit === 0 && its.includes(c.command))) await packagesDone(dir);
    return ci;
  };
  let p = prep, ci = await run(p), lacking: string | null = null;
  /** The last command failed and holds nobody up: it is said, and the rest runs without it. */
  const goOn = async (why: string, next: Prep): Promise<void> => {
    const last = ci.commands.at(-1)!, was = ci;
    said.push({ ...last, exit: 0, tail: `${last.tail}\n${why}` });
    p = next;
    ci = await run(p);
    const rewrote = [...new Set([...(was.rewrote ?? []), ...(ci.rewrote ?? [])])];
    ci = { ...ci, ms: was.ms + ci.ms, ...(rewrote.length ? { rewrote } : {}) };
  };
  const redAt = (command: string | undefined) => !ci.pass && !ci.broken && !o.signal?.aborted && command !== undefined && ci.commands.at(-1)?.command === command;
  /** The last command failed before this change too: what to say of it; null when it holds the change up. */
  const old = async (what: "install" | "build"): Promise<string | null> => {
    const fresh = await brokenBefore(dir, o.base, what, ci.said ?? "", before), few = (l: string[]) => l.slice(0, 10).join("\n").slice(0, 1_000);
    if (!fresh || o.signal?.aborted) return null;
    if (fresh.mine.length) { ci.commands.at(-1)!.tail += `\nThis ${what} failed before this change too, but not in this way. New in it:\n${few(fresh.mine)}`; return null; }
    return fresh.other.length ? `failed before this change too. It says something else now, which names no file of the project, so look whether that comes from the change:\n${few(fresh.other)}\n` : "failed before this change too, in the same way, so no fault of it.";
  };
  // The project's own way to install may know a flag this one does not: that one decides.
  if (prep.own && redAt(installing) && !cfg.ci.some((c) => c.join(" ") === installing)) await goOn("NOTE This install was only to bring the lock file up to date. The project's own install decides.", { ...p, install: null });
  else if (!prep.own && redAt(installing)) {
    const says = await old("install");
    if (says) {
      before.uninstalled = true;
      await goOn(`NOTE Installing the packages ${says} The other checks ran with what was installed.`, { ...p, install: null });
    }
  } else if (!prep.own && ci.broken && ci.commands.at(-1)!.command === installing && staysSo(ci.broken) && o.stopped?.(ci.broken) && !(await packagesChanged(dir, o.base, o.head))) {
    // Resuming changes nothing on this computer, and the change asks for no other packages: what can be checked without them is.
    lacking = ci.broken;
    before.uninstalled = true;
    await goOn(`NOTE ${lacking} The run stopped for that before, so the other checks ran without these packages.`, { ...p, install: null });
  }
  if (redAt(built)) {
    const says = await old("build");
    if (says) {
      before.unbuilt = true;
      await goOn(`NOTE The build ${says} The other checks ran without it. A request that is meant to repair the build has not done so.`, { ...p, build: null });
    }
  }
  /** Tests no check ran until now may have been broken for long: only what this change broke comes back for repair. */
  const excuse = async (r: CiRun, cmd: Added): Promise<void> => {
    if (r.pass || r.broken || !r.failed || o.signal?.aborted) return;
    const was = new Set(await failedBefore(dir, o.base, cmd, before)), last = r.commands.at(-1)!;
    if (o.signal?.aborted || !r.failed.every((f) => was.has(f))) return;
    last.tail = `${last.tail}\nNOTE Failed before this change too, so no fault of it: ${r.failed.slice(0, 20).join("; ")}${r.failed.length > 20 ? ` and ${r.failed.length - 20} more` : ""}.`;
    last.exit = 0;
    r.pass = true;
  };
  if (o.extra && ci.commands.at(-1)?.command === o.extra.join(" ")) await excuse(ci, { command: [...o.extra], env: {} });
  // Changed how the tests run, or wrote over them: then the locked ones run by name as they stand, whatever the output said.
  const setup = await testSetup(dir, o.base, o.head, cfg.ci, cfg.builderPaths), all = (setup.length || ci.rewrote ? o.locked ?? [] : o.unrun ?? []).filter((f) => TEST_FILE.test(f));
  const bun = testsWithBun(cfg.ci, (await packageAt(dir, o.base)).scripts), locked = all.filter((f) => isBuns(readFileSync(path.join(dir, f), "utf8"), bun)), others = all.filter((f) => !locked.includes(f));
  const why = setup.length ? `this change also changes how the tests are run (${setup.slice(0, 20).join(", ")})` : ci.rewrote ? "a check wrote over files that decide what they prove" : "the project's own check does not name them", unknown = new Set(others);
  let tried: CiRun | undefined;
  const add = (more: CiRun, said = "") => {
    more.commands.at(-1)!.tail += `${said}\nNOTE The locked tests ran once more by name, because ${why}.`;
    ci = { ...ci, pass: ci.pass && more.pass, ms: ci.ms + more.ms, commands: [...ci.commands, ...more.commands] };
  };
  const fail = (more: CiRun) => { more.pass = false; if (!more.commands.at(-1)!.exit) more.commands.at(-1)!.exit = 1; };
  const wrote = (more: CiRun) => { const w = more.rewrote?.filter((f) => /\.[cm]?[jt]sx?$/.test(f)); return w?.length ? `\nThis command changed files that decide what the tests prove, while it ran: ${w.slice(0, 20).join(", ")}. No build, script or test may write there.` : ""; };
  const left = (files: readonly string[]) => `\nThese locked tests did not run, or not all of them, also when asked for by name: ${files.slice(0, 20).join(", ")}. A setting leaves them out: ${why}.`;
  for (const cmd of ci.pass && locked.length ? await byName(dir, o.base, cfg.ci, locked) : []) {
    if (!ci.pass || o.signal?.aborted) break;
    const tmp = mkdtempSync(path.join(tmpdir(), "aidlc-seen-"));
    const more = await runCi(dir, { ...cfg, ci: [cmd.command] }, o.limitMs, o.signal, cmd.files, cmd.env, path.join(tmp, "ran.xml")).finally(() => rmSync(tmp, { recursive: true, force: true })), said = more.said ?? "";
    // A few tests alone cover less than the project asks of all of them.
    if (!more.pass && !more.unseen && /coverage|% Funcs/i.test(said) && /^ *0 fail$/m.test(said) && !/^ *[1-9]\d* errors?$|^error: /m.test(said)) { more.pass = true; more.commands.at(-1)!.exit = 0; }
    const bad = more.pass ? wrote(more) || (more.unseen ? left(more.unseen) : "") : "";
    if (bad) fail(more); else await excuse(more, cmd);
    add(more, bad);
  }
  // Each way the project runs such a tool, until every file was seen: one whose settings do not know a file says nothing about it.
  for (const cmd of ci.pass && others.length ? await byOtherTool(dir, o.base, cfg.ci, others) : []) {
    const full = (f: string) => path.posix.join(cmd.at ?? "", f), files = cmd.files!.filter((f) => unknown.has(full(f)));
    if (!ci.pass || o.signal?.aborted || !files.length) continue;
    const one = { ...cmd, files, command: cmd.command.filter((a) => !a.startsWith("./") || files.includes(a.slice(2))) };
    const more = await runCi(dir, { ...cfg, ci: [one.command] }, o.limitMs, o.signal, files, one.env), none = more.unseen ?? [], red = redLines(more.said ?? "");
    const unseen = files.filter((f) => none.includes(f) || leftOut(more.out ?? "", f, readFileSync(path.join(dir, full(f)), "utf8")).length);
    for (const f of files) if (!unseen.includes(f)) unknown.delete(full(f));
    if (unseen.length) tried ??= more;
    if (none.length === files.length || (unseen.length === files.length && !red.length)) continue;
    const was = red.length ? new Set(await redBefore(dir, o.base, one, before)) : null, bad = wrote(more);
    if (bad || (was && !red.every((l) => was.has(l)))) fail(more);
    else if (!more.pass) {
      more.pass = true;
      more.commands.at(-1)!.exit = 0;
      add(more, was ? "\nNOTE Failed before this change too, so no fault of it." : "\nNOTE This ended with an error but names no locked test that failed. Look whether they passed.");
      continue;
    }
    add(more, bad);
  }
  // None of them saw a file. With a tool that is there, a setting leaves it out: held against a change that made it so, or that brought the file.
  if (ci.pass && tried && unknown.size && !o.signal?.aborted && !/Could not find an existing |Script not found /.test(tried.said ?? "")) {
    const seen = await seenBefore(dir, o.base, cfg.ci, [...unknown], before), hid = [...unknown].filter((f) => seen[f] !== false);
    if (hid.length) {
      fail(tried);
      // One that ran some of them is in the list already.
      if (ci.commands.includes(tried.commands.at(-1)!)) { tried.commands.at(-1)!.tail += left(hid); ci = { ...ci, pass: false }; } else add(tried, left(hid));
    }
  }
  if (!ci.pass && lacking && !ci.broken && (await lacksPackage(dir, o.base, ci.commands.at(-1)!.tail))) ci.broken = lacking;
  if (ci.pass && unknown.size && ci.commands.length) ci.commands.at(-1)!.tail += `\nNOTE These locked tests belong to another tool, so only the project's own check runs them. See in its output that they ran: ${[...unknown].slice(0, 20).join(", ")}.`;
  const install = prep.note && ci.commands.find((c) => c.command === installing);
  if (install) install.tail = `${install.tail}\n${prep.note}`.trim();
  delete ci.said;
  delete ci.out;
  delete ci.failed;
  return { ...ci, commands: [...said, ...ci.commands], setup };
}
