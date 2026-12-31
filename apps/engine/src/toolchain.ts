import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { endedBy, guarded, LIMIT_MS, SLOW, type CiCommand } from "./ci";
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
  const exe = process.platform === "win32" ? "java.exe" : "java", home = t.env.JAVA_HOME;
  if (!(home && existsSync(path.join(home, "bin", exe))) && !which("java")) missing.push("Java 17");
  const sdk = [t.env.ANDROID_HOME, t.env.ANDROID_SDK_ROOT, t.env.LOCALAPPDATA && path.join(t.env.LOCALAPPDATA, "Android", "Sdk"), t.env.HOME && path.join(t.env.HOME, "Android", "Sdk")].find((d) => d && existsSync(path.join(d, "platforms")));
  if (!sdk) missing.push("Android SDK");
  else {
    const there = list(path.join(sdk, "platforms")), asked = files.filter((f) => /\.gradle(?:\.kts)?$/.test(f)).flatMap((f) => [...text(path.join(dir, f)).matchAll(/\bcompileSdk(?:Version)?\s*(?:=|\()?\s*(\d+)/g)].map((m) => m[1]!));
    for (const n of new Set(asked)) if (!there.some((p) => p === `android-${n}` || p.startsWith(`android-${n}.`))) missing.push(`Android SDK Platform ${n}`);
  }
  const store = path.join(t.store, "gradle");
  // The project's own wrapper fetches a Gradle of its own at its first start.
  if (own.some(wrapped)) {
    const zip = /distributionUrl=.*\/([\w.-]+)\.zip/.exec(text(path.join(dir, "gradle/wrapper/gradle-wrapper.properties")))?.[1];
    if (!t.downloads && !(zip && existsSync(path.join(store, "wrapper", "dists", zip)))) missing.push(zip ?? "the project's own Gradle");
    for (const c of own.filter(wrapped)) programs[c[0]!] = path.join(dir, process.platform === "win32" ? "gradlew.bat" : "gradlew");
  }
  if (!own.length || own.some((c) => c[0] === "gradle")) need("gradle", "Gradle");
  return { missing, programs, vars: { GRADLE_USER_HOME: store, ...(home ? { JAVA_HOME: home } : {}), ...(sdk ? { ANDROID_HOME: sdk } : {}) } };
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
function steps(p: AppPlan, locked: readonly string[], tests: boolean, t: Tools): Step[] {
  const step = (c: string[], reads?: Step["reads"]): Step => ({ ...quiet(p.kind, c, t), ...(reads ? { reads } : {}) }), own = p.own.map((c) => step(c));
  if (p.kind === "kotlin") return own.length ? own : [step(["gradle", "testDebugUnitTest"], "all"), step(["gradle", "lintDebug"]), step(["gradle", "assembleDebug"])];
  const machine = (files: readonly string[], say: string, reads: Step["reads"]): Step => ({ ...step(["flutter", "test", "--machine", ...files], reads), say });
  const get = p.own.some((c) => c[1] === "pub" && c[2] === "get") ? [] : [step(["flutter", "pub", "get"])];
  if (own.length) return [...get, ...own, ...(locked.length ? [machine(locked, "flutter test (the locked tests by name)", "locked")] : [])];
  return [...get, step(["flutter", "analyze"]), ...(tests ? [machine([], "flutter test", "all")] : [])];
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
const NO_PACKAGES: Readonly<Record<AppKind, RegExp>> = { flutter: /Try again without --offline/i, kotlin: /No cached (?:version|resource)\b.*\boffline mode/i };
const NO_SDK = /SDK location not found|licen[cs]es? have not been accepted|Failed to find (?:target with hash string|Build Tools)|Failed to install the following Android SDK/i;

/** Whether it stopped for something that is not on this computer, which is no fault of the change. */
export const lacksPackages = (kind: AppKind, out: string): boolean => NO_PACKAGES[kind].test(out) || NO_SDK.test(out);

/** Which packages it asks for, by name: one an agent made up is missing in the same words, and a person can see that from its name. */
export const packagesOf = (kind: AppKind, out: string): string[] => {
  const named = [...out.matchAll(kind === "flutter" ? /could not find package ([\w.-]+) in cache|depends on (?!.*from (?:sdk|path|git))([\w.-]+) .*?doesn't exist/gi : /No cached (?:version|resource)(?: of| listing for)? ['"]?([\w.:/@+-]+)/gi)].map((m) => `package ${m[1] ?? m[2]}`);
  return named.length ? [...new Set(named)] : ["package"];
};

interface AppChecks { commands: CiCommand[]; ms: number; pass: boolean; untried?: Untried }
interface AppLook { tools: Tools; locked: readonly string[]; lockedPaths: readonly string[]; /** Files this request changed since its base, and the new ones among them. */ changed: readonly string[]; added: readonly string[]; limitMs?: number; signal?: AbortSignal }
/** Runs the app's own checks in order and stops at the first that fails. */
export async function appChecks(dir: string, p: AppPlan, o: AppLook): Promise<AppChecks> {
  const files = await names(dir, "ls-files"), locked = o.locked.filter((f) => isAppTest(p.kind, f)), all = steps(p, locked, files.some((f) => isAppTest(p.kind, f)), o.tools);
  const commands: CiCommand[] = [], tool = p.kind === "flutter" ? "Flutter" : "Kotlin", limit = (o.limitMs ?? LIMIT_MS) * SLOW;
  const ms = () => commands.reduce((n, c) => n + c.ms, 0);
  const without = (missing: string[], from: number): AppChecks => {
    const untried = untriedOf({ kind: p.kind, missing });
    for (const s of all.slice(from)) commands.push({ command: s.say, exit: 0, ms: 0, notRun: true, tail: `NOT RUN. Not on this computer: ${missingText(untried)}. So nobody has seen whether this ${tool} app passes this check. Nothing was installed or downloaded.` });
    return { commands, ms: ms(), pass: true, untried };
  };
  const found = look(p.kind, dir, files, p.own, o.tools);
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
  const reports = p.kind === "kotlin" ? [...new Set(files.filter((f) => /\.gradle(?:\.kts)?$/.test(f)).flatMap((f) => ["test-results", "outputs/roborazzi"].map((x) => path.join(dir, path.posix.dirname(f), "build", x))))] : [];
  for (const d of reports) rmSync(d, { recursive: true, force: true, maxRetries: 3 });
  const written = () => reports.flatMap((d) => (existsSync(d) ? [...new Bun.Glob("**/TEST-*.xml").scanSync({ cwd: d })].map((f) => text(path.join(d, f))) : []));
  const setup = o.changed.filter((f) => SETUP[p.kind].test(f));
  /** What the results say against a command that ended well. */
  const against = (r: Results, strict: readonly string[]) => [...(r.whole ? [] : strict.length ? ["The test tool left no complete result."] : []), ...r.failures.map((f) => `${f.name} failed`),
    ...strict.flatMap((f) => { const x = lockedProblem(p.kind, f, text(path.join(dir, f)), r); return x ? [`Locked test ${x}. A test nobody saw pass is not passed.`] : []; })];
  try {
    for (const [n, s] of all.entries()) {
      let r: Ran;
      try { r = await sh([found.programs[s.program]!, ...s.args], dir, limit, env, { group: true, signal: o.signal }); } catch { return without([s.program === "flutter" || s.program === "dart" ? "Flutter" : "Gradle"], n); }
      const results = p.kind === "flutter" ? (s.reads ? readFlutterTests(r.stdout ?? r.out) : null) : readGradleTests(written());
      if (r.exit !== 0 && !r.stopped && !results?.of.size && lacksPackages(p.kind, r.out)) return without(NO_SDK.test(r.out) ? [/Android SDK Build[- ]Tools [\d.]+/i.exec(r.out)?.[0] ?? "Android SDK"] : packagesOf(p.kind, r.out), n);
      const last = p.kind === "kotlin" && p.own.length > 0 && n === all.length - 1;
      // With checks of its own a project says how its tests run: what this request adds has to be among them, older ones are only told.
      const strict = s.reads ? locked : last ? locked.filter((f) => o.added.includes(f)) : [], wrong = r.exit === 0 && results ? against(results, strict) : [];
      const rewrote = guard.putBack(), notes = last && results ? locked.filter((f) => !strict.includes(f)).flatMap((f) => { const x = lockedProblem(p.kind, f, text(path.join(dir, f)), results); return x ? [x] : []; }) : [];
      const ran = results ? [...results.of.values()].reduce((a, x) => ({ passed: a.passed + x.passed, skipped: a.skipped + x.skipped, failed: a.failed + x.failed }), { passed: 0, skipped: 0, failed: 0 }) : null;
      const lines = s.reads && p.kind === "flutter" ? (r.stdout ?? r.out).split(/\r?\n/).filter((l) => l.trim() && !/^\s*[[{]/.test(l)) : r.out.trim().split(/\r?\n/);
      const compile = p.kind === "kotlin" ? lines.filter((l) => /^e: /.test(l)).slice(0, 20) : [];
      commands.push({ command: s.say, exit: r.exit !== 0 ? r.exit : wrong.length || rewrote.length ? 1 : 0, ms: r.ms, tail: [
        ...(r.exit !== 0 || !s.reads ? new Set([...compile, ...lines.slice(-20)]) : []),
        ...(results?.failures ?? []).slice(0, 10).map((f) => `FAILED ${f.name}${f.said.trim() ? `\n${f.said.trim().slice(0, 600)}` : ""}`),
        ...(ran && (s.reads || last) ? [`${ran.passed} passed, ${ran.failed} failed, ${ran.skipped} skipped`] : []),
        ...wrong.slice(0, 20).map((w) => `PROBLEM ${w}`),
        ...(r.exit !== 0 && s.reads && !results?.of.size ? ["No test gave a result: the app or its tests do not build."] : []),
        ...(rewrote.length ? [`PROBLEM This command changed files that decide what the tests prove: ${rewrote.slice(0, 20).join(", ")}. No build, script or test may write there.`] : []),
        ...(notes.length ? [`NOTE The project's own checks did not show these older locked tests pass: ${notes.slice(0, 20).join("; ")}.`] : []),
        ...((s.reads || last) && setup.length ? [`NOTE This change also changes how the tests are run: ${setup.slice(0, 20).join(", ")}. Check that this hides nothing the locked tests look at.`] : []),
        ...endedBy(r, limit),
      ].join("\n").trim() });
      if (commands.at(-1)!.exit !== 0 || o.signal?.aborted) break;
    }
  } finally {
    try { rmSync(home, { recursive: true, force: true, maxRetries: 3 }); } catch { /* the system's own temp folder */ }
  }
  return { commands, ms: ms(), pass: commands.every((c) => c.exit === 0) };
}
