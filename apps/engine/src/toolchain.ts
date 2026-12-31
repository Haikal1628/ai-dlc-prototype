import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { atBase, endedBy, guarded, LIMIT_MS, SLOW, type CiCommand } from "./ci";
import { names } from "./git";
import { projectEnv, sh, type Ran } from "./proc";
import { missingText, untriedOf, type Untried } from "@starterkit/shared/aidlc/untried";

/**
 * The checks of an app in Flutter or Kotlin (Haikal, 31 Dec 2026). Two rules hold everywhere here:
 * - a locked test without a result is a failure, never silence: a green round means each of them ran and passed;
 * - a tool that is not on this computer is a normal state. Nothing is installed or downloaded for it: the check is told as not run,
 *   which is neither passed nor failed, and `untried` says so to whoever reads the round.
 * NOT proven with the real tools yet: neither Flutter nor Gradle was here when this was written. What they print is read as their own
 * sources show it (PRD 19.5).
 */
export type AppKind = "flutter" | "kotlin";
/** Where the tools are looked for. `store`: packages of these apps, New Order's own folder; the person's own may hold passwords. `downloads`: they may fetch what is not there. */
export interface Tools { env: Readonly<Record<string, string | undefined>>; store: string; downloads?: boolean }
export function toolsHere(env: Tools["env"] = process.env): Tools {
  const home = env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, "new-order") : path.join(homedir(), ".new-order");
  return { env, store: env.AIDLC_APP_TOOLS || path.join(home, "app-tools"), ...(env.AIDLC_APP_DOWNLOADS === "1" ? { downloads: true } : {}) };
}

/** The folders Flutter makes for each kind of device; an app with none of them cannot be built. */
export const hasFrame = (files: readonly string[]): boolean => files.some((f) => /^(?:android|ios|web|windows|macos|linux)\//.test(f));
/** A test file by its kind. Those that need a phone or an emulator are none here. */
export const isAppTest = (kind: AppKind, f: string): boolean => (kind === "flutter" ? f.endsWith("_test.dart") && !/(?:^|\/)integration_test\//.test(f) : /(?:Test|Tests|Spec)\.(?:kt|java)$/.test(f) && !/(?:^|\/)src\/androidTest\w*\//.test(f));
/** Files that decide how these tests run. */
const SETUP: Readonly<Record<AppKind, RegExp>> = {
  flutter: /(?:^|\/)(?:pubspec\.yaml|dart_test\.yaml|flutter_test_config\.dart)$/,
  kotlin: /(?:^|\/)(?:[\w.-]+\.gradle(?:\.kts)?|gradle\.properties|libs\.versions\.toml|robolectric\.properties)$/,
};
const PROGRAMS: Readonly<Record<AppKind, readonly string[]>> = { flutter: ["flutter", "dart"], kotlin: ["gradle", "./gradlew", "gradlew", "gradlew.bat", ".\\gradlew.bat"] };
export const wrapped = (c: readonly string[]) => /gradlew/.test(c[0]!);
/** What builds a project in Kotlin when its checks do not say: the Gradle it brings itself, else this computer's. An older project does not build with a newer one. */
export const gradleOf = (files: readonly string[]): string => (["gradlew", "gradlew.bat", "gradle/wrapper/gradle-wrapper.jar"].every((f) => files.includes(f)) ? "./gradlew" : "gradle");
const PLACEHOLDER = "git diff --check";

/** The part of a project's checks its app's own tools run. `rest`: what stays with the other checks, never empty. */
export interface AppPlan { kind: AppKind; own: string[][]; rest: string[][] }
/**
 * Null when the project is no such app. One that is not finished enough to be told as one still is, when its locked tests are: they
 * have to run, or checks that know nothing of them would be green without any. `added`: what this request brings; older locked tests
 * beside checks of the project's own are its own affair.
 */
export function appPlan(found: string | null, ci: readonly string[][], locked: readonly string[], added: readonly string[] = []): AppPlan | null {
  const only = (programs: RegExp) => ci.every((c) => programs.test(c[0]!)), bare = ci.every((c) => c.join(" ") === PLACEHOLDER);
  const alone = bare ? locked : only(/^(?:git|bunx?|npm|npx|pnpm|yarn|node)$/) ? locked.filter((f) => added.includes(f)) : [];
  const kind = found === "flutter" || found === "kotlin" ? found : (["flutter", "kotlin"] as const).find((k) => alone.some((f) => isAppTest(k, f))) ?? null;
  if (!kind) return null;
  const its = (c: readonly string[]) => PROGRAMS[kind].includes(c[0]!), rest = ci.filter((c) => !its(c)).map((c) => [...c]);
  return { kind, own: ci.filter(its).map((c) => [...c]), rest: rest.length ? rest : [PLACEHOLDER.split(" ")] };
}
/** Those of a round's commands that this file does not run. */
export const withoutApp = (commands: readonly string[][], p: AppPlan): string[][] => {
  const left = commands.filter((c) => !p.own.some((o) => o.join(" ") === c.join(" "))).map((c) => [...c]);
  return left.length ? left : [PLACEHOLDER.split(" ")];
};

const text = (f: string): string => { try { return readFileSync(f, "utf8"); } catch { return ""; } };
const list = (d: string): string[] => { try { return readdirSync(d); } catch { return []; } };
/** The Java Gradle runs with: JAVA_HOME when there is one in it, else the one on the PATH. Null: none that is new enough; `home` only when its folder is known. */
const OLDEST_JAVA = 17;
function javaOf(home: string | undefined, onPath: string | null): { home?: string } | null {
  const exe = process.platform === "win32" ? "java.exe" : "java", folder = (f: string) => { try { return path.dirname(path.dirname(realpathSync(f))); } catch { return null; } };
  const version = (d: string) => Number(/^JAVA_VERSION="(?:1\.)?(\d+)/m.exec(text(path.join(d, "release")))?.[1] ?? OLDEST_JAVA);
  if (home && existsSync(path.join(home, "bin", exe)) && version(home) >= OLDEST_JAVA) return { home };
  const at = onPath && folder(onPath);
  if (!onPath || (at && version(at) < OLDEST_JAVA)) return null;
  return at && existsSync(path.join(at, "release")) ? { home: at } : {};
}
/** The Android versions a project is built against, where a number says it: in its Gradle files or its list of versions. */
const sdksOf = (dir: string, files: readonly string[]): string[] => [...new Set(files.flatMap((f) => (/\.gradle(?:\.kts)?$/.test(f) ? [...text(path.join(dir, f)).matchAll(/\bcompileSdk(?:Version)?\s*(?:=|\()?\s*(\d+)|\bcompileSdk\s*\{[^}]*?\brelease\(\s*(\d+)/g)]
  : f.endsWith("libs.versions.toml") ? [...text(path.join(dir, f)).matchAll(/^\s*(?:android[-_]?)?compile[-_]?sdk(?:[-_]?version)?\s*=\s*["'](\d+)["']/gim)] : []).map((m) => m[1] ?? m[2]!)))];
export interface Found { missing: string[]; programs: Record<string, string>; vars: Record<string, string> }
/** What of the tools is on this computer. It is only looked for: nothing is started. */
export function look(kind: AppKind, dir: string, files: readonly string[], own: readonly string[][], t: Tools): Found {
  const PATH = t.env.PATH ?? t.env.Path ?? "", which = (name: string) => Bun.which(name, { PATH }), missing: string[] = [], programs: Record<string, string> = {};
  const need = (name: string, as: string) => { const at = which(name); if (at) programs[name] = at; else missing.push(as); };
  if (kind === "flutter") {
    need("flutter", "Flutter");
    // The one that came with this Flutter, before any other.
    const beside = programs.flutter && path.join(path.dirname(programs.flutter), process.platform === "win32" ? "dart.bat" : "dart"), dart = beside && existsSync(beside) ? beside : which("dart") ?? beside;
    if (dart) programs.dart = dart;
    return { missing, programs, vars: { PUB_CACHE: path.join(t.store, "pub"), FLUTTER_SUPPRESS_ANALYTICS: "true", CI: "true" } };
  }
  const java = javaOf(t.env.JAVA_HOME, which("java"));
  if (!java) missing.push(`Java ${OLDEST_JAVA}`);
  const sdk = [t.env.ANDROID_HOME, t.env.ANDROID_SDK_ROOT, t.env.LOCALAPPDATA && path.join(t.env.LOCALAPPDATA, "Android", "Sdk"), t.env.HOME && path.join(t.env.HOME, "Android", "Sdk")].find((d) => d && existsSync(path.join(d, "platforms")));
  if (!sdk) missing.push("Android SDK");
  else {
    const there = list(path.join(sdk, "platforms"));
    for (const n of sdksOf(dir, files)) if (!there.some((p) => p === `android-${n}` || p.startsWith(`android-${n}.`))) missing.push(`Android SDK Platform ${n}`);
  }
  const store = path.join(t.store, "gradle");
  // The project's own wrapper fetches a Gradle of its own at its first start.
  if (own.some(wrapped)) {
    const zip = /distributionUrl=.*\/([\w.-]+)\.zip/.exec(text(path.join(dir, "gradle/wrapper/gradle-wrapper.properties")))?.[1];
    if (!t.downloads && !(zip && existsSync(path.join(store, "wrapper", "dists", zip)))) missing.push(zip ?? "the project's own Gradle");
    for (const c of own.filter(wrapped)) programs[c[0]!] = path.join(dir, process.platform === "win32" ? "gradlew.bat" : "gradlew");
  }
  if (!own.length || own.some((c) => c[0] === "gradle")) need("gradle", "Gradle");
  return { missing, programs, vars: { GRADLE_USER_HOME: store, ...(java?.home ? { JAVA_HOME: java.home } : {}), ...(sdk ? { ANDROID_HOME: sdk } : {}) } };
}

/** What such a tool sees of this computer: a home folder of its own, where the tools are, and nothing else of the person. */
export const appEnv = (home: string, f: Found): Record<string, string> => ({ ...projectEnv(home), ...f.vars, ANDROID_USER_HOME: path.join(home, ".android") });

/** One step: `say` as people read it, and whether its results are read. */
interface Step { say: string; program: string; args: string[]; reads?: "locked" | "all" }
/** The flags that keep a tool from asking, reporting or downloading. */
export function quiet(kind: AppKind, c: readonly string[], t: Tools): Step {
  const [program = "", ...args] = c, has = (f: string) => args.includes(f);
  if (kind === "kotlin") return { say: c.join(" "), program, args: [...args, "--console=plain", "--no-daemon", "-Pandroid.builder.sdkDownload=false", ...(t.downloads || has("--offline") ? [] : ["--offline"])] };
  const gets = args[0] === "pub" && ["get", "upgrade"].includes(args[1] ?? "") && !has("--offline"), fetches = program === "flutter" && ["test", "analyze", "build"].includes(args[0] ?? "") && !has("--no-pub");
  return { say: c.join(" "), program, args: [...(program === "flutter" ? ["--no-version-check", "--suppress-analytics"] : []), ...args.slice(0, gets ? 2 : 1), ...(gets && !t.downloads ? ["--offline"] : []), ...(fetches ? ["--no-pub"] : []), ...args.slice(gets ? 2 : 1)] };
}
function steps(p: AppPlan, locked: readonly string[], tests: boolean, t: Tools, dir: string, files: readonly string[]): Step[] {
  const step = (c: string[], reads?: Step["reads"]): Step => ({ ...quiet(p.kind, c, t), ...(reads ? { reads } : {}) }), own = p.own.map((c) => step(c));
  if (p.kind === "kotlin") {
    if (own.length) return own;
    // With product flavors there is no task of these names: then the ones that take in every flavor.
    const g = gradleOf(files), all = files.some((f) => /\.gradle(?:\.kts)?$/.test(f) && /\bproductFlavors\b/.test(bare(text(path.join(dir, f)))));
    return [step([g, all ? "test" : "testDebugUnitTest"], "all"), step([g, all ? "lint" : "lintDebug"]), step([g, "assembleDebug"])];
  }
  const machine = (files: readonly string[], say: string, reads: Step["reads"]): Step => ({ ...step(["flutter", "test", "--machine", ...files], reads), say });
  const get = p.own.some((c) => c[1] === "pub" && c[2] === "get") ? [] : [step(["flutter", "pub", "get"])];
  if (own.length) return [...get, ...own, ...(locked.length ? [machine(locked, "flutter test (the locked tests by name)", "locked")] : [])];
  // Hints ("info") are no reason to send work back; errors and warnings are.
  return [...get, step(["flutter", "analyze", "--no-fatal-infos"]), ...(tests ? [machine([], "flutter test", "all")] : [])];
}

/** A sign Windows gives a meaning of its own in what a .bat file is started with: Bun starts none with it, and neither does this. */
export const UNSAFE = /[&|<>^%!"\r\n]/;
/**
 * Runs one of the found programs. A .bat file in a folder with a space in its name does not start with an argument that has one too
 * (cmd takes the first word for the program), so that one is started by its name, from its folder only, never from the project's.
 */
export function runTool(program: string, args: readonly string[], cwd: string, limitMs: number, env: Record<string, string>, signal?: AbortSignal): Promise<Ran> {
  const byName = process.platform === "win32" && /\.(?:bat|cmd)$/i.test(program) && program.includes(" ") && args.some((x) => x.includes(" ")) && !args.some((x) => UNSAFE.test(x));
  if (!byName) return sh([program, ...args], cwd, limitMs, env, { group: true, signal });
  const paths = Object.fromEntries(Object.entries(env).filter(([k]) => k.toUpperCase() === "PATH").map(([k, v]) => [k, `${path.dirname(program)}${path.delimiter}${v}`]));
  return sh(["cmd", "/d", "/c", path.basename(program), ...args], cwd, limitMs, { ...env, ...paths, NoDefaultCurrentDirectoryInExePath: "1" }, { group: true, signal });
}

/** What a test tool said: for each file (Flutter) or class (Kotlin) what ran, and each failure with its reason. `whole`: it came to its end. */
export interface Results { whole: boolean; of: Map<string, { passed: number; skipped: number; failed: number }>; failures: { name: string; said: string }[] }
const none = (): Results => ({ whole: false, of: new Map(), failures: [] });
const tally = (r: Results, key: string) => { let x = r.of.get(key); if (!x) r.of.set(key, x = { passed: 0, skipped: 0, failed: 0 }); return x; };

/**
 * `flutter test --machine`: one JSON object on a line; a line of its own that holds a list is Flutter's. A failed `expect` in
 * `testWidgets` ends as "error", not "failure", so whatever is no success is a failure; a file that does not compile fails as a hidden test.
 */
export function readFlutterTests(out: string): Results {
  const r = none(), suites = new Map<unknown, string>(), tests = new Map<unknown, { name: string; suite: unknown }>(), said = new Map<unknown, string[]>();
  type Event = { type?: string; suite?: { id: unknown; path?: string }; test?: { id: unknown; name?: string; suiteID: unknown }; testID?: unknown; result?: string; hidden?: boolean; skipped?: boolean; error?: string; message?: string; success?: boolean | null };
  for (const line of out.split(/\r?\n/)) {
    let e: Event;
    try { e = JSON.parse(line) as Event; } catch { continue; }
    if (!e || typeof e !== "object" || Array.isArray(e)) continue;
    if (e.type === "suite" && e.suite) suites.set(e.suite.id, (e.suite.path ?? "").replaceAll("\\", "/"));
    else if (e.type === "testStart" && e.test) tests.set(e.test.id, { name: e.test.name ?? "", suite: e.test.suiteID });
    else if (e.type === "print" || e.type === "error") said.set(e.testID, [...said.get(e.testID) ?? [], e.message ?? e.error ?? ""]);
    else if (e.type === "done") r.whole = typeof e.success === "boolean";
    else if (e.type === "testDone") {
      const test = tests.get(e.testID), file = suites.get(test?.suite) ?? "", x = tally(r, file);
      if (e.result !== "success") { x.failed++; r.failures.push({ name: `${file}: ${test?.name ?? "a test"}`, said: (said.get(e.testID) ?? []).join("\n") }); }
      else if (!e.hidden) x[e.skipped ? "skipped" : "passed"]++;
    }
  }
  return r;
}
const unescape = (s: string) => s.replace(/&(?:lt|gt|quot|apos|amp|#(\d+)|#x([\da-f]+));/gi, (m, d: string | undefined, h: string | undefined) => (d || h ? String.fromCodePoint(parseInt(d ?? h!, d ? 10 : 16)) : { "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" }[m.toLowerCase()] ?? "&"));
const attributes = (tag: string) => Object.fromEntries([...tag.matchAll(/([\w:.-]+)="([^"]*)"/g)].map((m) => [m[1]!, unescape(m[2]!)])) as Record<string, string | undefined>;
/** The JUnit XML files Gradle writes, one for each class. A build that does not compile leaves none. */
export function readGradleTests(files: readonly string[]): Results {
  const r = none();
  for (const xml of files) {
    const suite = /<testsuite\b[^>]*>/.exec(xml);
    if (!suite || !/<\/testsuite>|<testsuite\b[^>]*\/>/.test(xml)) continue;
    r.whole = true;
    const name = attributes(suite[0]).name ?? "", x = tally(r, name);
    for (const m of xml.matchAll(/<testcase\b((?:[^>"]|"[^"]*")*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g)) {
      const inside = m[2] ?? "", bad = /<(?:failure|error)\b((?:[^>"]|"[^"]*")*)>/.exec(inside);
      if (bad) { x.failed++; r.failures.push({ name: `${name}: ${attributes(m[1]!).name ?? "a test"}`, said: attributes(bad[1]!).message ?? "" }); }
      else x[/<skipped\b/.test(inside) ? "skipped" : "passed"]++;
    }
    // What the head counts and no test case shows is a failure all the same.
    const head = attributes(suite[0]), count = Number(head.failures ?? 0) + Number(head.errors ?? 0);
    if (count > x.failed) { x.failed = count; r.failures.push({ name, said: "" }); }
  }
  return r;
}

const bare = (s: string) => s.replace(/\/\*[\s\S]*?\*\/|(?<!:)\/\/[^\n]*/g, "");
/** What is wrong with what the results say of a locked test; null when it ran and passed. */
export function lockedProblem(kind: AppKind, file: string, source: string, r: Results): string | null {
  const code = bare(source), pack = /^\s*package\s+([\w.]+)/m.exec(code)?.[1], known = path.posix.basename(file).replace(/\.\w+$/, "");
  const classes = [known, ...[...code.matchAll(/\bclass\s+(\w+)/g)].map((m) => m[1]!)].map((c) => (pack ? `${pack}.${c}` : c));
  const its = [...r.of].filter(([key]) => (kind === "flutter" ? key === file || key.endsWith(`/${file}`) : classes.includes(key))).map(([, x]) => x);
  const sum = (k: "passed" | "skipped" | "failed") => its.reduce((n, x) => n + x[k], 0);
  if (sum("failed")) return `${file} failed`;
  if (!sum("passed")) return `${file} gave no result`;
  const written = [...code.matchAll(kind === "flutter" ? /(?<![\w.])(?:test|testWidgets)\s*\(\s*r?['"]/g : /@(?:org\.junit\.)?Test\b/g)].length, itself = kind === "flutter" ? /\bskip\s*:/.test(code) : /@(?:org\.junit\.)?Ignore\b|\bassume\w*\s*\(/.test(code);
  return !itself && sum("passed") < written ? `${file} has ${written} tests and only ${sum("passed")} ran` : null;
}

/** Said by a tool that has no copy of a package and may not fetch one, or lacks a part of the Android SDK: nothing the change did. */
const NO_PACKAGES: Readonly<Record<AppKind, RegExp>> = { flutter: /Try again without --offline|which doesn't match any versions/i, kotlin: /No cached (?:version|resource)\b.*\boffline mode|Plugin \[id: '[^']+', version: '[^']+'[^\]]*\] was not found in any of the following sources/i };
const NO_SDK = /SDK location not found|licen[cs]es? have not been accepted|Failed to find (?:target with hash string|Build Tools|Platform SDK)|Failed to install the following Android SDK/i;
const NO_JAVA = /JAVA_HOME is (?:set to an invalid directory|not set)|requires (?:at least )?(?:JVM|Java) \d+|Cannot find a Java installation|No matching toolchains? found|Unsupported class file major version/i;

/** Whether it stopped for something that is not on this computer, which is no fault of the change. `downloads`: it could have fetched a package, so one that is not there is a wrong name. */
export const lacksPackages = (kind: AppKind, out: string, downloads = false): boolean => (!downloads && NO_PACKAGES[kind].test(out)) || NO_SDK.test(out) || (kind === "kotlin" && NO_JAVA.test(out));
/** What that was, as people read it. */
export function lackedBy(kind: AppKind, out: string): string[] {
  if (kind === "kotlin" && NO_JAVA.test(out)) return [`Java ${/(?:JVM|Java) (\d+)|languageVersion=(\d+)/.exec(out)?.slice(1).find((x) => x) ?? OLDEST_JAVA}`];
  if (!NO_SDK.test(out)) return packagesOf(kind, out);
  const platform = /(?:platforms;|hash string ')android-([\d.]+)/i.exec(out)?.[1], tools = /Build[- ]Tools (?:revision )?([\d.]*\d)/i.exec(out)?.[1];
  return [tools ? `Android SDK Build-Tools ${tools}` : platform ? `Android SDK Platform ${platform}` : "Android SDK"];
}

/** Which packages it asks for, by name: one an agent made up is missing in the same words, and a person can see that from its name. */
export const packagesOf = (kind: AppKind, out: string): string[] => {
  const other = kind === "flutter" ? [...out.matchAll(/depends on ([\w.-]+) (\S+) which doesn't match any versions/gi)].map((m) => `package ${m[1]} ${m[2]}`) : [...out.matchAll(/Plugin \[id: '([^']+)', version: '([^']+)'/gi)].map((m) => `plugin ${m[1]} ${m[2]}`);
  if (other.length) return [...new Set(other)];
  const named = [...out.matchAll(kind === "flutter" ? /could not find package ([\w.-]+) in cache|depends on (?!.*from (?:sdk|path|git))([\w.-]+) .*?doesn't exist/gi : /No cached (?:version|resource)(?: of| listing for)? ['"]?([\w.:/@+-]+)/gi)].map((m) => `package ${m[1] ?? m[2]}`);
  return named.length ? [...new Set(named)] : ["package"];
};

/** `broken`: why a step did not end, which is no fault of the change as long as it happens once. */
interface AppChecks { commands: CiCommand[]; ms: number; pass: boolean; untried?: Untried; broken?: string }
interface AppLook { /** The version before the change: what failed there already holds nobody up. */ base?: string; own?: boolean; tools: Tools; locked: readonly string[]; lockedPaths: readonly string[]; /** Files this request changed since its base, and the new ones among them. */ changed: readonly string[]; added: readonly string[]; limitMs?: number; signal?: AbortSignal }
/** Runs the app's own checks in order and stops at the first that fails. */
export async function appChecks(dir: string, p: AppPlan, o: AppLook): Promise<AppChecks> {
  const files = await names(dir, "ls-files"), locked = o.locked.filter((f) => isAppTest(p.kind, f)), all = steps(p, locked, files.some((f) => isAppTest(p.kind, f)), o.tools, dir, files);
  // The first build of an app in Kotlin puts every library in place, which takes longer than any other check.
  const commands: CiCommand[] = [], tool = p.kind === "flutter" ? "Flutter" : "Kotlin", limit = (o.limitMs ?? LIMIT_MS) * SLOW * (p.kind === "kotlin" ? 2 : 1);
  let broken: string | undefined;
  const ms = () => commands.reduce((n, c) => n + c.ms, 0);
  const without = (missing: string[], from: number): AppChecks => {
    const untried = untriedOf({ kind: p.kind, missing });
    for (const s of all.slice(from)) commands.push({ command: s.say, exit: 0, ms: 0, notRun: true, tail: `NOT RUN. Not on this computer: ${missingText(untried)}. So nobody has seen whether this ${tool} app passes this check. Nothing was installed or downloaded.` });
    return { commands, ms: ms(), pass: true, untried };
  };
  const its = (at: string, of: readonly string[]) => look(p.kind, at, of, p.own.length || p.kind === "flutter" ? p.own : [[gradleOf(of)]], o.tools), found = its(dir, files);
  if (found.missing.length) return without(found.missing, 0);
  // No agent can write those folders: the Orchestrator makes them when the Software Engineer's step begins (app-shape.ts).
  if (p.kind === "flutter" && files.includes("pubspec.yaml") && !hasFrame(files)) {
    commands.push({ command: "folders of the app", exit: 1, ms: 1, tail: "PROBLEM The app has no folder for any device (android/, web/), so nobody could build it. The Orchestrator makes them before the next step of work: there is nothing to write for this. Only see that they hold what the app needs, such as a permission." });
    return { commands, ms: ms(), pass: false };
  }
  const home = mkdtempSync(path.join(tmpdir(), "aidlc-ci-home-")), env = appEnv(home, found);
  mkdirSync(o.tools.store, { recursive: true });
  const guard = await guarded(dir, o.lockedPaths, false);
  // Results of an earlier round, or ones somebody put in the project, are none of this one.
  const reportsAt = (at: string, of = ["test-results", "outputs/roborazzi", "reports"]) => (p.kind === "kotlin" ? [...new Set(files.filter((f) => /\.gradle(?:\.kts)?$/.test(f)).flatMap((f) => of.map((x) => path.join(at, path.posix.dirname(f), "build", x))))] : []);
  for (const d of reportsAt(dir)) rmSync(d, { recursive: true, force: true, maxRetries: 3 });
  const written = (at: string) => reportsAt(at, ["test-results"]).flatMap((d) => (existsSync(d) ? [...new Bun.Glob("**/TEST-*.xml").scanSync({ cwd: d })].map((f) => path.join(d, f)) : []));
  const setup = o.changed.filter((f) => SETUP[p.kind].test(f));
  /** What the results say against a command that ended well. */
  const against = (r: Results, failed: Results["failures"], strict: readonly string[]) => [...(r.whole ? [] : strict.length ? ["The test tool left no complete result."] : []), ...failed.map((f) => `${f.name} failed`),
    ...strict.flatMap((f) => { const x = lockedProblem(p.kind, f, text(path.join(dir, f)), r); return x ? [`Locked test ${x}. A test nobody saw pass is not passed.`] : []; })];
  /** What this step's tests said; for Gradle all reports so far, and `fresh` the ones it wrote just now. */
  const seen = new Map<string, number>();
  const read = (s: Step, r: Ran): { all: Results | null; fresh: Results | null } => {
    if (p.kind === "flutter") { const x = s.reads ? readFlutterTests(r.stdout ?? r.out) : null; return { all: x, fresh: x }; }
    const there = written(dir), now = there.filter((f) => seen.get(f) !== statSync(f).mtimeMs);
    for (const f of there) seen.set(f, statSync(f).mtimeMs);
    return { all: readGradleTests(there.map(text)), fresh: readGradleTests(now.map(text)) };
  };
  /**
   * What is wrong, one line for each trouble, the same in every folder and on every run: the tests that failed, what the analyzer
   * says, the errors in lint's own report (its output shows the first few only). Empty: nothing it can name, such as code that does not build.
   */
  const troubles = (r: Ran, failed: Results["failures"], at: string): string[] => {
    const plain = (l: string) => [at, realpathSync.native(at)].reduce((x, d) => x.replaceAll(d.replaceAll("\\", "/"), ""), l.replaceAll("\\", "/")).replace(/:\d+(?::\d+)?/g, "").replace(/\s+/g, " ").trim();
    if (failed.length) return failed.map((f) => plain(f.name));
    if (p.kind === "flutter") return r.out.split(/\r?\n/).filter((l) => /^\s*(?:error|warning)\s+[•-]\s/.test(l)).map(plain);
    return reportsAt(at, ["reports"]).flatMap((d) => (existsSync(d) ? [...new Bun.Glob("lint-results*.xml").scanSync({ cwd: d })].flatMap((f) => [...text(path.join(d, f)).matchAll(/<issue\b([^>]*)>[\s\S]*?<\/issue>/g)]
      .filter((m) => /\bseverity="(?:Error|Fatal)"/.test(m[1]!)).map((m) => plain(["id", "message"].map((k) => new RegExp(`\\b${k}="([^"]*)"`).exec(m[1]!)?.[1] ?? "").join(" ") + " " + (/<location\b[^>]*?\bfile="([^"]*)"/.exec(m[0])?.[1] ?? "")))) : []));
  };
  /** What was wrong at this step before the change: run there on its own, after what it needs. Nothing when that cannot be known. */
  const wasWrong = async (n: number): Promise<string[]> => (o.base ? await atBase(dir, o.base, { ci: [], own: o.own ?? false, signal: o.signal }, async (at) => {
    const there = await names(at, "ls-files"), tools = its(at, there);
    if (tools.missing.length || !there.some((f) => SETUP[p.kind].test(f))) return null;
    for (const d of reportsAt(at)) rmSync(d, { recursive: true, force: true, maxRetries: 3 });
    for (const s of [...(p.kind === "flutter" ? all.slice(0, n).filter((x) => !x.reads && !x.args.includes("analyze") && !x.args.includes("test")) : []), all[n]!]) {
      const r = await runTool(tools.programs[s.program]!, s.args, at, limit, env, o.signal);
      if (r.stopped || (r.exit !== 0 && lacksPackages(p.kind, r.out, o.tools.downloads))) return null;
      if (s === all[n]) return troubles(r, (p.kind === "flutter" ? (s.reads ? readFlutterTests(r.stdout ?? r.out) : null) : readGradleTests(written(at).map(text)))?.failures ?? [], at);
    }
    return null;
  }, true).catch(() => null) : null) ?? [];
  try {
    for (const [n, s] of all.entries()) {
      let r: Ran;
      const odd = process.platform === "win32" ? s.args.filter((x) => UNSAFE.test(x)) : [];
      if (odd.length) { commands.push({ command: s.say, exit: 1, ms: 1, tail: `PROBLEM This cannot be started on Windows with a sign such as & or % in a name: ${odd.slice(0, 5).join(", ")}. Give the file a plain name.` }); break; }
      try { r = await runTool(found.programs[s.program]!, s.args, dir, limit, env, o.signal); } catch { return without([s.program === "flutter" || s.program === "dart" ? "Flutter" : "Gradle"], n); }
      const { all: results, fresh } = read(s, r), failed = fresh?.failures ?? [];
      // Reports of an earlier step are still there: only a test that failed says that this is more than something missing.
      if (r.exit !== 0 && !r.stopped && !failed.length && lacksPackages(p.kind, r.out, o.tools.downloads)) return without(lackedBy(p.kind, r.out), n);
      const last = p.kind === "kotlin" && p.own.length > 0 && n === all.length - 1;
      // With checks of its own a project says how its tests run: what this request adds has to be among them, older ones are only told.
      const strict = s.reads ? locked : last ? locked.filter((f) => o.added.includes(f)) : [], wrong = r.exit === 0 && results ? against(results, failed, strict) : [];
      const rewrote = guard.putBack(), notes = last && results ? locked.filter((f) => !strict.includes(f)).flatMap((f) => { const x = lockedProblem(p.kind, f, text(path.join(dir, f)), results); return x ? [x] : []; }) : [];
      const ran = results ? [...results.of.values()].reduce((a, x) => ({ passed: a.passed + x.passed, skipped: a.skipped + x.skipped, failed: a.failed + x.failed }), { passed: 0, skipped: 0, failed: 0 }) : null;
      const lines = s.reads && p.kind === "flutter" ? (r.stdout ?? r.out).split(/\r?\n/).filter((l) => l.trim() && !/^\s*[[{]/.test(l)) : r.out.trim().split(/\r?\n/);
      const compile = p.kind === "kotlin" ? lines.filter((l) => /^e: /.test(l)).slice(0, 20) : [];
      commands.push({ command: s.say, exit: r.exit !== 0 ? r.exit : wrong.length || rewrote.length ? 1 : 0, ms: r.ms, tail: [
        ...(r.exit !== 0 || !s.reads ? new Set([...compile, ...lines.slice(-20)]) : []),
        ...failed.slice(0, 10).map((f) => `FAILED ${f.name}${f.said.trim() ? `\n${f.said.trim().slice(0, 600)}` : ""}`),
        ...(ran && (s.reads || last) ? [`${ran.passed} passed, ${ran.failed} failed, ${ran.skipped} skipped`] : []),
        ...wrong.slice(0, 20).map((w) => `PROBLEM ${w}`),
        ...(r.exit !== 0 && s.reads && !results?.of.size ? ["No test gave a result: the app or its tests do not build."] : []),
        ...(rewrote.length ? [`PROBLEM This command changed files that decide what the tests prove: ${rewrote.slice(0, 20).join(", ")}. No build, script or test may write there.`] : []),
        ...(notes.length ? [`NOTE The project's own checks did not show these older locked tests pass: ${notes.slice(0, 20).join("; ")}.`] : []),
        ...((s.reads || last) && setup.length ? [`NOTE This change also changes how the tests are run: ${setup.slice(0, 20).join(", ")}. Check that this hides nothing the locked tests look at.`] : []),
        ...endedBy(r, limit),
      ].join("\n").trim() });
      const ended = commands.at(-1)!;
      if (r.stopped === "time") broken = `Building the project took longer than ${Math.round(limit / 60_000)} minutes.`;
      if (ended.exit !== 0 && !r.stopped && !rewrote.length && !o.signal?.aborted) {
        // What this request itself has to prove is never excused, nor a result that was cut off.
        const mine = results && (s.reads || last) ? [...(results.whole ? [] : ["cut off"]), ...strict.filter((f) => o.changed.includes(f)).flatMap((f) => lockedProblem(p.kind, f, text(path.join(dir, f)), results) ?? [])] : [];
        const now = mine.length ? [] : troubles(r, failed, dir), left = now.length ? await wasWrong(n) : [];
        // Each as often as before, and none new: an old trouble of the project holds no request up.
        if (now.length && now.every((x) => { const i = left.indexOf(x); if (i >= 0) left.splice(i, 1); return i >= 0; })) { ended.exit = 0; ended.tail += `\nNOTE Failed before this change too, so no fault of it: ${now.slice(0, 20).join("; ")}${now.length > 20 ? ` and ${now.length - 20} more` : ""}.`; }
      }
      if (ended.exit !== 0 || o.signal?.aborted) break;
    }
  } finally {
    try { rmSync(home, { recursive: true, force: true, maxRetries: 3 }); } catch { /* the system's own temp folder */ }
  }
  return { commands, ms: ms(), pass: commands.every((c) => c.exit === 0), ...(broken && !o.signal?.aborted ? { broken } : {}) };
}
