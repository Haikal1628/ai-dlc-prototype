import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { git } from "../src/git";
import type { Tools } from "../src/toolchain";
import { freshProject } from "./helpers";

/** Stand-ins for the tools of an app in Flutter or Kotlin, small projects of both, and what the real tools print, taken from their sources. */
export const put = (dir: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); }
};
/** What a stand-in answers to one of its words, such as `test`: what it prints, how it ends, and what it writes in the project. */
export type Says = Record<string, { out?: string; exit?: number; files?: Record<string, string>; /** It is a formatter: two spaces become one in what it is given. */ spaces?: boolean; /** It never ends. */ waits?: boolean; /** What it says instead where this file is. */ only?: [string, string]; /** The files it writes there. */ onlyFiles?: [string, Record<string, string>] }>;
export const SCRIPT = `const { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } = require("node:fs"), path = require("node:path");
export const args = process.argv.slice(2), says = JSON.parse(readFileSync(path.join(__dirname, "says.json"), "utf8")), env = process.env;
appendFileSync(path.join(__dirname, "calls.txt"), JSON.stringify({ args, home: env.USERPROFILE, gradle: env.GRADLE_USER_HOME, pub: env.PUB_CACHE, sdk: env.ANDROID_HOME, secret: env.MY_TOKEN }) + "\\n");
export const a = says[args.find((x) => says[x])] ?? {};
const layout = (f) => (statSync(f).isDirectory() ? readdirSync(f).forEach((x) => layout(path.join(f, x))) : f.endsWith(".dart") && writeFileSync(f, readFileSync(f, "utf8").replace(/  +/g, " ")));
if (a.spaces) args.slice(1).filter((x) => !x.startsWith("--")).forEach(layout);
// What is there already "flutter create" leaves alone.
for (const [f, text] of Object.entries({ ...a.files, ...(a.onlyFiles && existsSync(a.onlyFiles[0]) ? a.onlyFiles[1] : {}) })) if (!args.includes("create") || !existsSync(f)) { mkdirSync(path.dirname(path.resolve(f)), { recursive: true }); writeFileSync(f, text); }
if (a.waits) setInterval(() => {}, 1000);
else {
console.log(a.only && existsSync(a.only[0]) ? a.only[1] : a.out ?? "fine");
process.exit(a.exit ?? 0);
}
`;
/** A folder with stand-ins, a made-up Android SDK and Java, and nothing else of this computer. */
export function stand(dir: string, programs: string[], says: Says = {}, platforms = ["android-37.0"]): Tools & { calls: () => { args: string[]; home: string; gradle?: string; pub?: string; sdk?: string; secret?: string }[] } {
  const at = `${dir}-tools`;
  put(at, { "bin/stand-in.cjs": SCRIPT, "bin/says.json": JSON.stringify(says), "java/bin/java.exe": "", "java/bin/java": "", ...Object.fromEntries(platforms.map((p) => [`sdk/platforms/${p}/x`, ""])) });
  for (const p of programs) {
    if (process.platform === "win32") writeFileSync(path.join(at, "bin", `${p}.bat`), `@"${process.execPath}" "%~dp0stand-in.cjs" %*\r\n`);
    else { writeFileSync(path.join(at, "bin", p), `#!/bin/sh\nexec "${process.execPath}" "$(dirname "$0")/stand-in.cjs" "$@"\n`); chmodSync(path.join(at, "bin", p), 0o755); }
  }
  const log = path.join(at, "bin", "calls.txt");
  return { env: { PATH: path.join(at, "bin"), JAVA_HOME: path.join(at, "java"), ANDROID_HOME: path.join(at, "sdk"), MY_TOKEN: "secret" }, store: path.join(at, "store"),
    calls: () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l) as never) : []) };
}
export const LOCKED = ["test/acceptance/"], BARE = [["git", "diff", "--check"]];
export const FLUTTER: Record<string, string> = { "pubspec.yaml": "name: jobs\n", "lib/main.dart": "void main() {}\n", "android/app/build.gradle.kts": "x\n", "test/unit/a_test.dart": "test('a', () {});\n",
  "test/acceptance/run_1_accept_test.dart": "void main() {\n  testWidgets('shows the jobs', (t) async {});\n  testWidgets('saves one', (t) async {});\n}\n", "test/acceptance/run_2_accept_test.dart": "void main() { test('counts', () {}); }\n" };
export const KOTLIN: Record<string, string> = { "app/build.gradle.kts": "plugins { id(\"com.android.application\") }\nandroid {\n    compileSdk = 37\n}\n", "app/src/main/java/a/b/c/MainActivity.kt": "package a.b.c\n", "app/src/test/java/a/b/c/ATest.kt": "package a.b.c\nclass ATest { @Test fun a() {} }\n",
  "test/acceptance/Run1AcceptTest.kt": "package acceptance\n// @Test in a comment\nclass Run1AcceptTest {\n  @Test fun showsJobs() {}\n  @Test fun saves() {}\n}\n", "test/acceptance/Run2AcceptTest.kt": "package acceptance\nclass Run2AcceptTest { @Test fun counts() {} }\n" };
export const project = async (name: string, files: Record<string, string>) => { const dir = await freshProject(name); put(dir, files); await git(dir, "add", "-A"); await git(dir, "commit", "-q", "-m", "x"); return dir; };
/** `flutter test --machine`, as Dart's runner prints it: files, then tests with their file, and how each ended. */
export type T = [file: string, name: string, result?: string, more?: object];
export const machine = (tests: T[], end: object | null = { success: tests.every((t) => (t[2] ?? "success") === "success"), type: "done", time: 9 }) => {
  const files = [...new Set(tests.map((t) => t[0]))];
  return ['[{"event":"test.startedProcess","params":{"observatoryUri":null}}]', "", JSON.stringify({ protocolVersion: "0.1.1", runnerVersion: null, pid: 5, type: "start", time: 0 }),
    ...files.flatMap((f, i) => [{ suite: { id: i, platform: "vm", path: `C:\\work\\jobs\\${f.replaceAll("/", "\\")}` }, type: "suite" }, { test: { id: 900 + i, name: `loading ${f}`, suiteID: i, groupIDs: [] }, type: "testStart" }, { testID: 900 + i, result: "success", skipped: false, hidden: true, type: "testDone" }]).map((e) => JSON.stringify(e)),
    ...tests.flatMap(([f, name, result = "success", more = {}], n) => [{ test: { id: n + 1, name, suiteID: files.indexOf(f), groupIDs: [2] }, type: "testStart" },
      ...(result === "success" ? [] : [{ testID: n + 1, messageType: "print", message: "Expected: exactly one matching candidate\n  Actual: found 0 widgets", type: "print" }, { testID: n + 1, error: "Test failed. See exception logs above.", stackTrace: "", isFailure: false, type: "error" }]),
      { testID: n + 1, result, skipped: false, hidden: false, type: "testDone", ...more }]).map((e) => JSON.stringify(e)), ...(end ? [JSON.stringify(end)] : [])].join("\n");
};
export const R1 = "test/acceptance/run_1_accept_test.dart", R2 = "test/acceptance/run_2_accept_test.dart", GOOD: T[] = [["test/unit/a_test.dart", "a"], [R1, "shows the jobs"], [R1, "saves one"], [R2, "counts"]];
/** A JUnit file as Gradle writes it. */
export const junit = (name: string, tests: string[], bad: string[] = []) => `<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="${name}" tests="${tests.length}" skipped="0" failures="${bad.length}" errors="0" timestamp="2026-12-31T17:09:28.049Z" hostname="localhost" time="0.05">\n  <properties/>\n${tests.map((t) => (bad.includes(t)
  ? `  <testcase name="${t}" classname="${name}" time="0.01">\n    <failure message="expected:&lt;1&gt; but was:&lt;2&gt;" type="java.lang.AssertionError">java.lang.AssertionError\n\tat x</failure>\n  </testcase>` : `  <testcase name="${t}" classname="${name}" time="0.015"/>`)).join("\n")}\n  <system-out><![CDATA[]]></system-out>\n</testsuite>\n`;
export const XML = "app/build/test-results/testDebugUnitTest/TEST-";
export const GREEN = { [`${XML}a.b.c.ATest.xml`]: junit("a.b.c.ATest", ["a"]), [`${XML}acceptance.Run1AcceptTest.xml`]: junit("acceptance.Run1AcceptTest", ["showsJobs", "saves"]), [`${XML}acceptance.Run2AcceptTest.xml`]: junit("acceptance.Run2AcceptTest", ["counts"]) };
