import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { underAny } from "@starterkit/shared/aidlc/writable";
import { LIMIT_MS, SLOW } from "./ci";
import { apply, undo } from "./gate";
import { git, gitRun, head, names } from "./git";
import { phoneKind } from "./phone-app";
import type { Ran } from "./proc";
import type { Tidied } from "./tidy";
import { appEnv, gradleOf, hasFrame, isAppTest, lackedBy, lacksPackages, look, quiet, runTool, UNSAFE, wrapped, type AppKind, type Tools } from "./toolchain";

/**
 * What a machine does for an app in Flutter or Kotlin, so that no agent is judged for it: the folders `flutter create` makes, and the
 * project's own format. A tool that is not on this computer is a normal state here too: then nothing is done, and nothing is downloaded.
 * NOT proven with the real tools yet (see toolchain.ts).
 */

const lf = (s: string) => s.replace(/\r\n/g, "\n");
const textOf = (f: string): string | null => { try { return readFileSync(f, "utf8"); } catch { return null; } };
const lastLines = (r: Ran) => r.out.trim().split(/\r?\n/).filter((l) => l.trim()).slice(-6).join("\n");

/** Runs one tool in a home folder of its own, for each of its commands; null when it could not even start. What it needs lies in a folder beside the project. */
async function start(dir: string, kind: AppKind, commands: (tmp: string) => string[][], own: readonly string[][], t: Tools, signal?: AbortSignal, after?: (tmp: string, r: Ran) => void): Promise<{ missing: string[] } | { ran: Ran } | null> {
  const found = look(kind, dir, await names(dir, "ls-files"), own, t);
  if (found.missing.length) return { missing: found.missing };
  const tmp = mkdtempSync(path.join(tmpdir(), "aidlc-app-")), home = path.join(tmp, "home");
  try {
    mkdirSync(home);
    mkdirSync(t.store, { recursive: true });
    let ran: Ran | null = null;
    for (const c of commands(tmp)) {
      const { program, args } = quiet(kind, c, t), r = await runTool(found.programs[program]!, args, dir, LIMIT_MS * SLOW, appEnv(home, found), signal);
      ran = ran ? { ...r, exit: ran.exit || r.exit, ms: ran.ms + r.ms, out: `${ran.out}\n${r.out}` } : r;
      if (r.stopped) break;
    }
    if (!ran) return null;
    after?.(tmp, ran);
    return { ran };
  } catch { return null; } finally { rmSync(tmp, { recursive: true, force: true, maxRetries: 3 }); }
}

/** The language version of a project in Dart, which decides how its code is laid out; without it `dart format` takes the newest. */
const dartVersion = (dir: string): string[] => { const v = /^environment:[^\S\n]*\n(?:[ \t].*\n)*?[ \t]+sdk:[^\d\n]*(\d+\.\d+)/m.exec(lf(textOf(path.join(dir, "pubspec.yaml")) ?? ""))?.[1]; return v ? [`--language-version=${v}`] : []; };
/** Files a generator writes: it would only write them again. */
const MADE = /\.(?:g|freezed|mocks|gr|config)\.dart$/;

/**
 * Puts the files of this change in the project's format, before anything judges them: with `dart format`, or with Spotless when a
 * project in Kotlin has it. A file that was in another format before the change stays as the agent left it, and so does every other
 * file. Never red: what the formatter could not do is told. Null when there is nothing to do, or no tool to do it with.
 * `base`: the version before the change; null: all of `files` are new.
 */
export async function formatApp(dir: string, kind: AppKind, o: { base: string | null; files: readonly string[]; own?: readonly string[][]; tools: Tools; signal?: AbortSignal }): Promise<Tidied | null> {
  const files = o.files.filter((f) => (kind === "flutter" ? /\.dart$/.test(f) && !MADE.test(f) : /\.kts?$/.test(f)) && existsSync(path.join(dir, f)));
  if (!files.length) return null;
  const own = o.own ?? [], tracked = await names(dir, "ls-files");
  if (kind === "kotlin" && !tracked.some((f) => /(?:\.gradle(?:\.kts)?|libs\.versions\.toml)$/.test(f) && textOf(path.join(dir, f))?.includes("com.diffplug.spotless"))) return null;
  const dirty = async () => names(dir, "diff", "--name-only");
  const had = new Map((await dirty()).map((f) => [f, textOf(path.join(dir, f))])), was = new Map(files.map((f) => [f, readFileSync(path.join(dir, f), "utf8")]));
  const before = new Map<string, string>();
  if (kind === "flutter" && o.base) for (const f of files) { const r = await gitRun(["show", `${o.base}:${f}`], dir); if (r.exit === 0) before.set(f, r.stdout ?? r.out); }
  const other = new Set<string>(), say = kind === "flutter" ? "dart format" : "gradle spotlessApply";
  const gradle = own.find(wrapped)?.[0] ?? gradleOf(tracked);
  const commands = (tmp: string): string[][] => {
    if (kind === "kotlin") return [[gradle, "spotlessApply"]];
    if (existsSync(path.join(dir, "analysis_options.yaml"))) cpSync(path.join(dir, "analysis_options.yaml"), path.join(tmp, "analysis_options.yaml"));
    for (const [f, text] of before) { mkdirSync(path.dirname(path.join(tmp, "before", f)), { recursive: true }); writeFileSync(path.join(tmp, "before", f), text); }
    // Windows takes about 8,000 characters in one command.
    const parts: string[][] = [[]];
    for (const f of [...files.filter((x) => !UNSAFE.test(x)), ...(before.size ? [path.join(tmp, "before")] : [])]) { if (parts.at(-1)!.length && [...parts.at(-1)!, f].join(" ").length > 6_000) parts.push([]); parts.at(-1)!.push(f); }
    return parts.map((x) => ["dart", "format", ...dartVersion(dir), ...x]);
  };
  const r = await start(dir, kind, commands, kind === "kotlin" && gradle !== "gradle" ? [[gradle]] : [], o.tools, o.signal, (tmp) => { for (const [f, text] of before) if (lf(textOf(path.join(tmp, "before", f)) ?? text) !== lf(text)) other.add(f); });
  const done = new Map<string, string>();
  for (const f of files) {
    const now = textOf(path.join(dir, f));
    if (now !== null && lf(now) !== lf(was.get(f)!) && !other.has(f)) done.set(f, now); else writeFileSync(path.join(dir, f), was.get(f)!);
  }
  // Spotless goes over the whole project: what this change did not touch, and the locked tests, go back.
  for (const f of await dirty()) if (!was.has(f)) { const text = had.get(f); if (typeof text === "string") writeFileSync(path.join(dir, f), text); else if (!had.has(f)) await git(dir, "checkout", "--", `:(literal)${f}`); }
  if (!r || "missing" in r || r.ran.stopped === "asked" || lacksPackages(kind, r.ran.out, o.tools.downloads)) return done.size ? { files: done, command: { command: say, exit: 0, ms: 1, tail: "" } } : null;
  const names20 = (l: string[]) => `${l.slice(0, 20).join(", ")}${l.length > 20 ? ` and ${l.length - 20} more` : ""}`;
  const tail = [
    ...(done.size ? [`The Orchestrator put these in the project's own format: ${names20([...done.keys()])}.`] : []),
    ...(other.size ? [`Left as they are, since they were in another format before this change: ${names20([...other])}.`] : []),
    ...(r.ran.exit !== 0 ? [`NOTE The formatter did not end well, so some files may not be in the project's format: ${lastLines(r.ran)}`] : []),
  ];
  return { files: done, command: { command: say, exit: 0, ms: r.ran.ms, tail: tail.join("\n") || `${files.length} files looked at, nothing to put right.` } };
}
/** Where the tests of an app in Kotlin leave the pictures of its screens (Roborazzi). */
const SHOTS = "build/outputs/roborazzi", MOST = 24, BIGGEST = 5_000_000;
/** Those pictures into `out`, for QA, in place of a browser's; a few of each app module. Returns how many. */
export async function keepPictures(dir: string, out: string): Promise<number> {
  const modules = [...new Set((await names(dir, "ls-files")).filter((f) => /\.gradle(?:\.kts)?$/.test(f)).map((f) => path.posix.dirname(f)))];
  const found = modules.flatMap((m) => { const at = path.join(dir, m, SHOTS); return existsSync(at) ? readdirSync(at, { withFileTypes: true }).filter((e) => e.isFile() && /^[\w.-]+\.png$/.test(e.name)).map((e) => path.join(at, e.name)) : []; })
    .filter((f) => lstatSync(f).size <= BIGGEST).sort().slice(0, MOST);
  if (!found.length) return 0;
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  found.forEach((f, n) => cpSync(f, path.join(out, `${String(n + 1).padStart(2, "0")}-${path.basename(f)}`)));
  return found.length;
}
/** The files of `base..head` an agent may be judged for: not the run's own, not the locked tests, not what a generator made. */
export async function changedCode(dir: string, base: string, at: string, locked: readonly string[], generated: (files: string[]) => Promise<readonly string[]>): Promise<string[]> {
  const files = (await names(dir, "diff", "--name-only", "--no-renames", "--diff-filter=AM", `${base}..${at}`)).filter((f) => !f.startsWith(".aidlc/") && !underAny(f, locked));
  const made = new Set(files.length ? await generated(files) : []);
  return files.filter((f) => !made.has(f));
}

const FRAME = "folders of the app, made by flutter create";
/** An id nobody can publish an app with: whoever does picks their own. */
const ORG = "com.example";
export type Frame = { files: number; id: string } | { missing: string[] } | { failed: string };
/** Whether it is a project in JavaScript already, with packages of its own. */
const packages = (dir: string): boolean => { try { const p = JSON.parse(textOf(path.join(dir, "package.json")) ?? "{}") as Record<string, object | undefined>; return Object.keys({ ...p.dependencies, ...p.devDependencies }).length > 0; } catch { return true; } };
/** The name of the app as code: what its locked tests ask for, for they were approved with it; else the project's folder. */
function appName(dir: string, tests: readonly string[], folder: string): string {
  const own = /^name:[ \t]*["']?(\w+)/m.exec(textOf(path.join(dir, "pubspec.yaml")) ?? "")?.[1];
  const asked = tests.map((f) => /\bpackage:([a-z_][a-z0-9_]*)\/(?:main\.dart|app|core|features|shared)\b/.exec(textOf(path.join(dir, f)) ?? "")?.[1]).find((x) => x);
  const plain = folder.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^[\d_]+|_+$/g, "");
  return own ?? asked ?? (/^(?:|flutter|test|main|app|dart|class|new|switch|default)$/.test(plain) ? `${plain || "new"}_app` : plain);
}
/**
 * The folders of an app in Flutter that no agent can write (icons, build files), in a commit of the Orchestrator's own: for an app that
 * has none yet, or a new one, known by the locked tests of this request (`tests`). Files that are there already stay as they are.
 * Null when there is nothing to make.
 */
export async function flutterFrame(dir: string, o: { runId: number; tests: readonly string[]; folder: string; tools: Tools; signal?: AbortSignal }): Promise<Frame | null> {
  const files = await names(dir, "ls-files"), has = (...f: string[]) => f.some((x) => files.includes(x));
  if (hasFrame(files)) return null;
  const tests = o.tests.filter((f) => isAppTest("flutter", f));
  if (has("pubspec.yaml") ? (await phoneKind(dir, "HEAD")) !== "flutter" && !tests.length : !tests.length || packages(dir) || has("build.gradle", "build.gradle.kts", "settings.gradle", "settings.gradle.kts")) return null;
  const at = await head(dir), name = appName(dir, tests, o.folder);
  const r = await start(dir, "flutter", () => [["flutter", "create", "--no-pub", "--offline", "--empty", "--platforms=android,web", "--org", ORG, "--project-name", name, "."]], [], o.tools, o.signal);
  if (r && "missing" in r) return r;
  // A package of Flutter's own that was never fetched is something missing here, no failure of the request.
  if (r && r.ran.exit !== 0 && !r.ran.stopped && lacksPackages("flutter", r.ran.out)) { await undo(dir, at); return { missing: lackedBy("flutter", r.ran.out) }; }
  if (!r || r.ran.exit !== 0 || !existsSync(path.join(dir, "android"))) { await undo(dir, at); return { failed: r ? lastLines(r.ran) || "it made no android folder" : "it could not be started" }; }
  // Settings of one person's editor, where the project's own .gitignore does not leave them out.
  const fresh = await names(dir, "ls-files", "--others", "--exclude-standard");
  for (const f of fresh) if (/^\.idea\/|\.iml$/.test(f)) rmSync(path.join(dir, f), { force: true });
  for (const f of await names(dir, "diff", "--name-only")) await git(dir, "checkout", "--", `:(literal)${f}`);
  await apply(dir, `Run ${o.runId}: ${FRAME}`);
  return { files: (await names(dir, "diff", "--name-only", at, "HEAD")).length, id: `${ORG}.${name}` };
}
/** Of the files `flutter create` made since `base`, those nobody changed after it: whoever reads the change need not read them. */
export async function untouchedFrame(dir: string, base: string): Promise<string[]> {
  const at = (await git(dir, "log", "--fixed-strings", `--grep=: ${FRAME}`, "--format=%H", "-1", `${base}..HEAD`)).out.trim();
  if (!at) return [];
  const later = new Set(await names(dir, "diff", "--name-only", "--no-renames", at, "HEAD"));
  return (await names(dir, "diff", "--name-only", "--no-renames", "--diff-filter=A", `${at}^`, at)).filter((f) => !later.has(f));
}
