import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { gitRun, names } from "./git";
import { projectEnv, type Ran } from "./proc";

/**
 * What a project with a package.json needs before its checks mean anything (PRD 19.3 M-3): its packages, and its build. Nobody
 * has to write either in `.aidlc/project.json`. A project whose own checks do it already keeps doing it its own way.
 */
export interface Prep {
  /** Null: the project has no packages. */
  install: string[] | null;
  /** Null: no build script, or the project's own checks run it. */
  build: string[] | null;
  /** Said under the install, for the Software Engineer and QA. */
  note?: string;
  /** The project's own checks install. Theirs may take the lock file as it is (`npm ci`), so the engine's goes first only when the package list changed. */
  own?: true;
}

const LOCK_OF: readonly (readonly [string, string])[] = [
  ["bun.lock", "bun"], ["bun.lockb", "bun"], ["pnpm-lock.yaml", "pnpm"], ["yarn.lock", "yarn"], ["package-lock.json", "npm"], ["npm-shrinkwrap.json", "npm"],
];
const INSTALL: Record<string, string[]> = {
  bun: ["bun", "install"], npm: ["npm", "install", "--no-audit", "--no-fund"], yarn: ["yarn", "install"],
  // Each round has a home folder, and so a package store, of its own: pnpm then asks whether it may fill node_modules again, and nobody is there to answer.
  pnpm: ["pnpm", "install", "--no-frozen-lockfile", "--config.confirmModulesPurge=false"],
};

const obj = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
/** A package.json as it reads, with or without a byte order mark; `problem` when it is there and does not. */
function packageJson(dir: string, file = "package.json"): { json: Record<string, unknown> | null; problem?: string } {
  let text: string;
  try { text = readFileSync(path.join(dir, file), "utf8"); } catch { return { json: null }; }
  try { return { json: obj(JSON.parse(text.replace(/^\uFEFF/, ""))) }; } catch (e) { return { json: null, problem: (e as Error).message }; }
}
/** Why the project's package.json does not read; null when it does, or there is none. */
export const packageProblem = (dir: string): string | null => packageJson(dir).problem ?? null;
type Scripts = Readonly<Record<string, unknown>>;
/** The scripts of the project's package.json; none when it has none that can be read. */
export const scriptsOf = (dir: string): Record<string, unknown> => obj(packageJson(dir).json?.scripts);

/** What a package manager does itself with these words, also when a script has the same name. */
const BUILTIN: Record<string, string[]> = { bun: ["install", "i", "add", "test", "build", "run", "x"], npm: ["install", "i", "ci", "run", "exec", "x"], pnpm: ["install", "i", "add", "run", "exec", "dlx"], yarn: ["install", "add", "run", "exec", "dlx"] };
/** The script a command runs, by its name. */
function scriptOf(w: readonly string[], scripts: Scripts): string | null {
  if (!(w[0]! in BUILTIN)) return null;
  const name = w[1] === "run" || w[1] === "run-script" ? w[2] : w[1] === undefined || BUILTIN[w[0]!]!.includes(w[1]) || (w[0] === "npm" && !["test", "t", "start"].includes(w[1])) ? undefined : w[1] === "t" ? "test" : w[1];
  return name !== undefined && typeof scripts[name] === "string" ? name : null;
}
interface Step { words: string[]; /** What it sets before it starts (`MODE=test bun test`). */ env: Record<string, string>; /** It runs in another folder than the project's. */ away: boolean; /** That folder, "" for the project's own; null: nobody can tell which. */ dir: string | null; /** The script it runs. */ script: string | null; /** Its line goes on when it fails (`bun test || true`), so nobody sees that it did. */ loose: boolean }
/** The folder `to` leads to from `at`, from the project's own; null when that is outside it or only a shell can tell. */
const into = (at: string | null, to: string | undefined): string | null => {
  const plain = to?.replace(/^(["'])(.*)\1$/, "$2");
  if (at === null || !plain || !/^[\w@.][\w@./-]*$/.test(plain)) return null;
  const f = path.posix.join(at, plain).replace(/\/$/, "");
  return f.startsWith("..") ? null : f === "." ? "" : f;
};
/** The single commands a check comes down to, with the scripts it runs opened: `npm run ci` is what `ci` says. */
function steps(c: readonly string[], scripts: Scripts, at: string | null = "", within: readonly string[] = [], set: Readonly<Record<string, string>> = {}, loosely = false): Step[] {
  const out: Step[] = [];
  // One command given as words is one step; a script's line may hold several.
  const parts = within.length ? c.join(" ").split(/(&&|\|\||[;&|])/) : [];
  const all = within.length ? parts.flatMap((x, i) => { const words = i % 2 ? [] : x.trim().split(/\s+/), after = parts.slice(i + 1); return words[0] ? [{ words, loose: loosely || (after.some((s, n) => n % 2 === 0 && s !== "&&" && after.slice(n + 1).some((y) => y.trim())) && !/\bexit [1-9]/.test(after.join(""))) }] : []; }) : [{ words: [...c], loose: loosely }];
  for (const { words, loose } of all) {
    const env: Record<string, string> = { ...set };
    while (/^(?:\w+=\S*|cross-env)$/.test(words[0] ?? "")) { const [, k, v] = /^(\w+)=(.*)$/.exec(words.shift()!) ?? []; if (k) env[k] = v!.replace(/^(["'])(.*)\1$/, "$2"); }
    if (words[0] === "cd") { at = into(at, words[1]); continue; }
    if (!words.length) continue;
    // A line handed to a shell is read like a script's.
    if (/^(?:ba|z)?sh$/.test(words[0]!) && words[1] === "-c" && !within.length) { out.push(...steps([words.slice(2).join(" ")], scripts, at, [""], env, loose)); continue; }
    const script = scriptOf(words, scripts), to = words.findIndex((w) => /^(?:-C|--(?:prefix|cwd|dir))(?:=|$)/.test(w));
    const there = to < 0 ? at : into(at, words[to]!.includes("=") ? words[to]!.split("=")[1] : words[to + 1]);
    out.push({ words, env, away: there !== "", dir: there, script, loose });
    if (script && !within.includes(script) && within.length < 4) out.push(...steps([scripts[script] as string], scripts, there, [...within, script], env, loose));
  }
  return out;
}
/** The single commands a project's checks come down to, and the names of the scripts they run. */
export function opensTo(ci: readonly string[][], scripts: Scripts): Step[] {
  return ci.flatMap((c) => steps(c, scripts));
}
const installsHere = ({ words: [m, what, ...more], away }: Step): boolean => !away && ((m === "yarn" && what === undefined) || (m! in INSTALL && (what === "install" || what === "i" || (what === "ci" && m === "npm"))))
  && !more.some((w) => w === "-g" || w === "--global" || (what !== "ci" && !w.startsWith("-") && !w.includes("://")));
/** Whether a check installs the project's own packages: not a tool beside them, and not those of another folder. */
export const installs = (c: readonly string[], scripts: Scripts = {}): boolean => steps(c, scripts).some(installsHere);
/** Whether a check runs the project's `build` script, or what that script says. In doubt it does not: one build too many costs time, one too few hides a broken one. */
export function builds(c: readonly string[], scripts: Scripts = {}): boolean {
  const plain = (line: string) => line.trim().replace(/^(?:bunx|npx|pnpm exec|yarn exec|bun x) +/, "").replace(/ +/g, " "), body = typeof scripts.build === "string" ? plain(scripts.build) : "";
  return steps(c, scripts).some((s) => !s.away && (s.script === "build" || (body !== "" && plain(s.words.join(" ")) === body)));
}

const TOOL_BUILD = /^(?:(?:bunx|npx|pnpm exec|yarn exec|bun x) +)?(?:next|vite|nuxt|nuxi|astro|remix|react-router|svelte-kit|turbo(?: run)?|nx|ng|gatsby|webpack|parcel|docker|make|cargo|go|dotnet|gradle|\.\/gradlew) +build\b|^(?:bun|npm|pnpm|yarn) .*\bbuild(?::\S+)?$/;
const CHECKS = /\b(?:tests?|vitest|jest|mocha|ava|tap|playwright|cypress|lint|eslint|biome|prettier)\b/i;
/**
 * What a check command is for, and with it how long it may take. `alone`: it checks nothing beside it. One that also runs the
 * tests (`npm ci && jest`) gets the time, but when it does not end, that may well be a test of the change.
 */
export function kindOf(c: readonly string[], scripts: Scripts): { kind: "install" | "build"; alone: boolean } | null {
  const all = steps(c, scripts), lines = all.map((s) => s.words.join(" "));
  const kind = all.some((s) => installsHere({ ...s, away: false })) ? "install" : all.some((s) => /^build(?::|$)/.test(s.script ?? "")) || lines.some((l) => TOOL_BUILD.test(l)) || builds(c, scripts) ? "build" : null;
  return kind && { kind, alone: !lines.some((l) => CHECKS.test(l)) };
}

const LISTS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];
/** `has`: whether a program is on this computer (a test says so itself). */
export function prepOf(dir: string, ci: readonly string[][], has: (program: string) => boolean = onThisComputer): Prep {
  const pkg = packageJson(dir).json;
  if (!pkg) return { install: null, build: null };
  const scripts = obj(pkg.scripts);
  const packages = LISTS.some((k) => Object.keys(obj(pkg[k])).length) || pkg.workspaces !== undefined || existsSync(path.join(dir, "pnpm-workspace.yaml"));
  const named = typeof pkg.packageManager === "string" ? pkg.packageManager.split("@")[0]! : "";
  const its = named in INSTALL ? named : LOCK_OF.find(([f]) => existsSync(path.join(dir, f)))?.[1] ?? (existsSync(path.join(dir, "pnpm-workspace.yaml")) ? "pnpm" : "bun");
  // The engine's own bun reads the other managers' lock files; it leaves none of its own beside them.
  const there = its === "bun" || has(its), by = there ? its : "bun", own = ci.some((c) => installs(c, scripts));
  // Without the manager the project's own install fails anyway, in words of its own.
  const install = packages && (there || !own) ? (there ? INSTALL[its]! : ["bun", "install", "--no-save"]) : null;
  return {
    install,
    build: typeof scripts.build === "string" && scripts.build.trim() && !ci.some((c) => builds(c, scripts)) ? [by, "run", "build"] : null,
    ...(install && !there ? { note: `NOTE This project uses ${its}, which is not on this computer, so bun installed its packages. The lock file was not updated.` } : {}),
    ...(own ? { own: true } : {}),
  };
}
function onThisComputer(program: string): boolean {
  const env = projectEnv("");
  return Bun.which(program, { PATH: env.PATH ?? env.Path ?? "" }) !== null;
}

/**
 * The commands with the packages and the build before everything that runs the project's code; the starter's `git diff
 * --check` stays first. Where the project installs by itself, the build comes after the last command that does. `listChanged`: this
 * change has another package list, so a lock file taken as it is would refuse it. What the project's checks make first out of its
 * own files (`prisma generate`) is there before the build, which may need it.
 */
const MAKES = /\b(?:generate|codegen|typegen|gen)\b/i;
export function withPrep(commands: readonly string[][], p: Prep, scripts: Scripts = {}, listChanged = false): string[][] {
  let at = 0;
  while (commands[at]?.join(" ") === "git diff --check") at++;
  const last = p.own ? commands.findLastIndex((c) => installs(c, scripts)) + 1 : at;
  let after = Math.max(at, last);
  while (commands[after] && steps(commands[after]!, scripts).some((s) => MAKES.test(s.words.join(" "))) && !kindOf(commands[after]!, scripts) && !steps(commands[after]!, scripts).some((s) => CHECKS.test(s.words.join(" ")))) after++;
  return [...commands.slice(0, at), ...(p.install && (!p.own || listChanged) ? [p.install] : []), ...commands.slice(at, after), ...(p.build ? [p.build] : []), ...commands.slice(after)];
}

const HOW = /(?:^|\/)(?:\.npmrc|\.yarnrc(?:\.yml)?|\.?bunfig\.toml|\.pnpmfile\.cjs)$/i;
/** Whether a change says itself how packages are installed: where from, with which package manager, or what runs then. */
export async function installChanged(dir: string, base: string, head: string): Promise<boolean> {
  const files = await names(dir, "diff", "--name-only", "--no-renames", base, head);
  if (files.some((f) => HOW.test(f))) return true;
  if (!files.includes("package.json")) return false;
  const at = async (rev: string) => {
    const r = await gitRun(["show", `${rev}:package.json`], dir);
    try {
      const json = JSON.parse((r.stdout ?? r.out).replace(/^\uFEFF/, "")) as Record<string, unknown>, s = (json.scripts ?? {}) as Record<string, unknown>;
      return JSON.stringify([json.packageManager, s.preinstall, s.install, s.postinstall, s.prepare]);
    } catch { return JSON.stringify([null, null, null, null, null]); }
  };
  return (await at(base)) !== (await at(head));
}

/** The files that say which packages a project has. */
export const isPackageList = (f: string): boolean => /(?:^|\/)(?:package\.json|pnpm-workspace\.yaml)$/.test(f);
/** Whether a change asks for other packages than the version before it; another script in package.json is none. */
export async function packagesChanged(dir: string, base: string, head: string): Promise<boolean> {
  const at = async (rev: string, f: string) => {
    const r = await gitRun(["show", `${rev}:${f}`], dir);
    if (r.exit !== 0) return "";
    const text = (r.stdout ?? r.out).replace(/^\uFEFF/, "");
    try { return f.endsWith(".json") ? wants(JSON.parse(text) as Record<string, unknown>) : text; } catch { return text; }
  };
  for (const f of (await names(dir, "diff", "--name-only", "--no-renames", base, head)).filter(isPackageList)) if ((await at(base, f)) !== (await at(head, f))) return true;
  return false;
}
/** What a package.json says about the packages themselves. */
const wants = (json: Record<string, unknown>): string => JSON.stringify([...LISTS, "workspaces", "overrides", "resolutions", "packageManager"].map((k) => json[k] ?? null));
const STAMP = "node_modules/.aidlc-packages";
/** The package lists of a run's folder as they are now, as one short value. */
async function listsNow(dir: string): Promise<string> {
  const hash = createHash("sha256");
  for (const f of (await names(dir, "ls-files", "--cached", "--others", "--exclude-standard")).filter(isPackageList).sort()) {
    const { json } = f.endsWith(".json") ? packageJson(dir, f) : { json: null };
    let text: string;
    try { text = json ? wants(json) : readFileSync(path.join(dir, f), "utf8"); } catch { continue; }
    hash.update(`${f}\0${text}\0`);
  }
  return hash.digest("hex");
}
/**
 * Before an install in a run's own folder: packages put there for another list go first. An install adds what is missing and
 * leaves what the list no longer names, so code that still needs one would pass here and fail everywhere else.
 */
export async function freshPackages(dir: string): Promise<void> {
  const now = await listsNow(dir);
  // pnpm fills a folder from the package store of that round's home, which is gone by the next one.
  try { if (readFileSync(path.join(dir, STAMP), "utf8") === now && !existsSync(path.join(dir, "node_modules/.modules.yaml"))) return; } catch { /* not the engine's, or none yet */ }
  const found = [...await names(dir, "ls-files", "--others", "--ignored", "--exclude-standard", "--directory"), ...await names(dir, "ls-files", "--others", "--exclude-standard", "--directory")];
  for (const f of new Set(["node_modules/", ...found.filter((x) => x.endsWith("/") && path.posix.basename(x) === "node_modules")])) await rm(path.join(dir, f), { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
}
/** Says which list the packages now there were installed for. */
export async function packagesDone(dir: string): Promise<void> {
  if (existsSync(path.join(dir, "node_modules"))) writeFileSync(path.join(dir, STAMP), await listsNow(dir));
}

/** An install that got no answer from the package registry, in the words of bun, npm, pnpm and yarn. A package that does not exist is none. */
const OFFLINE = [
  /^error: (?:Connection|DNS|Timeout|FailedToOpenSocket|NetworkUnreachable|HostUnreachable)\w* downloading /m,
  /^npm (?:error|ERR!) code (?:ECONNREFUSED|ECONNRESET|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|ERR_SOCKET_TIMEOUT)\b/m,
  /ERR_PNPM_META_FETCH_FAIL\b/,
  /There appears to be trouble with your network connection/,
  /^error .*\b(?:ECONNREFUSED|ECONNRESET|ENOTFOUND|EAI_AGAIN|ETIMEDOUT)\b/m,
  /RequestError: .*\b(?:ECONNREFUSED|ECONNRESET|ENOTFOUND|EAI_AGAIN|ETIMEDOUT)\b/,
];
/** The project names a version of its package manager that this computer does not have, and the one it has refuses. */
const OTHER_VERSION = [/the current global version of Yarn is/i, /ERR_PNPM_BAD_PM_VERSION\b/];
/** One the registry gave no package for without a sign-in: a private package, whose key no agent has. */
const SIGN_IN = [/^npm (?:error|ERR!) code (?:E401|E403|ENEEDAUTH)\b/m, /^error: .* - (?:401|403)\b/m, /ERR_PNPM_FETCH_40[13]\b/];
/** Why an install or a build did not end, when that is this computer's and not the change's; null when the change has to answer for it. */
export function notItsFault(kind: "install" | "build", r: Ran, limitMs: number): string | null {
  const minutes = Math.round(limitMs / 60_000);
  if (r.stopped === "time") return kind === "install" ? `Installing the project's packages took longer than ${minutes} minutes, twice.` : `Building the project took longer than ${minutes} minutes.`;
  if (kind === "install" && r.exit !== 0 && !r.stopped && OFFLINE.some((x) => x.test(r.out))) return "The project's packages could not be downloaded, twice: this computer did not reach the package registry.";
  if (kind === "install" && r.exit !== 0 && !r.stopped && SIGN_IN.some((x) => x.test(r.out))) return "The project's packages could not be downloaded: the package registry asks for a sign-in.";
  if (kind === "install" && r.exit !== 0 && !r.stopped && OTHER_VERSION.some((x) => x.test(r.out))) return "The project asks for another version of its package manager than this computer has.";
  return null;
}
/**
 * Whether the packages or the build already stopped this very commit the same way, so a person's "try again" changed nothing:
 * then the change has to answer for it. Packages only when the change has another list of them (`listChanged`): one that is not
 * there, or that asks for a sign-in, would stop it for ever.
 */
export const stoppedAgain = (why: string, log: Log, listChanged = false): boolean => (why.startsWith("Building ") || listChanged) && stoppedBefore(why, log);
/** Whether this computer will say the same every time until a person changes something on it. */
export const staysSo = (why: string): boolean => /asks for a sign-in|another version of its package manager/.test(why);
type Log = readonly { title: string; text: string }[];
/** Whether this version of the change already stopped for that reason. */
export const stoppedBefore = (why: string, log: Log): boolean =>
  log.slice(log.findLastIndex((e) => /^(?:Code and self-tests|Fix) pushed/.test(e.title)) + 1).some((e) => e.text.includes(why));
/** Why the run stops then: the Software Engineer could not repair that. */
export const prepStopped = (why: string) => `${why} That is no fault of the change: resume the run to try again.`;
