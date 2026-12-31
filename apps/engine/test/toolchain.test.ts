import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Engine } from "../src/engine";
import { git } from "../src/git";
import { taskPrompt } from "../src/prompts";
import { stubAgents } from "../src/stub";
import { appChecks, appPlan, isAppTest, lockedProblem, readFlutterTests, readGradleTests, toolsHere, type AppKind, type Tools } from "../src/toolchain";
import { freshProject, stopServers } from "./helpers";

/**
 * The checks of an app in Flutter or Kotlin. Neither tool is here: stand-ins with their names say what the real ones print, taken from
 * the sources of Flutter, Dart's test package and Gradle. What the real tools do is NOT proven by this file.
 */
setDefaultTimeout(120_000);
afterAll(stopServers);
const put = (dir: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); }
};
/** What a stand-in answers to one of its words, such as `test`: what it prints, how it ends, and what it writes in the project. */
type Says = Record<string, { out?: string; exit?: number; files?: Record<string, string> }>;
const SCRIPT = `const { appendFileSync, mkdirSync, readFileSync, writeFileSync } = require("node:fs"), path = require("node:path");
const args = process.argv.slice(2), says = JSON.parse(readFileSync(path.join(__dirname, "says.json"), "utf8")), env = process.env;
appendFileSync(path.join(__dirname, "calls.txt"), JSON.stringify({ args, home: env.USERPROFILE, gradle: env.GRADLE_USER_HOME, pub: env.PUB_CACHE, sdk: env.ANDROID_HOME, secret: env.MY_TOKEN }) + "\\n");
const a = says[args.find((x) => says[x])] ?? {};
for (const [f, text] of Object.entries(a.files ?? {})) { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, text); }
console.log(a.out ?? "fine");
process.exit(a.exit ?? 0);
`;
/** A folder with stand-ins, a made-up Android SDK and Java, and nothing else of this computer. */
function stand(dir: string, programs: string[], says: Says = {}, platforms = ["android-37.0"]): Tools & { calls: () => { args: string[]; home: string; gradle?: string; pub?: string; sdk?: string; secret?: string }[] } {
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
const LOCKED = ["test/acceptance/"], BARE = [["git", "diff", "--check"]];
const FLUTTER = { "pubspec.yaml": "name: jobs\n", "lib/main.dart": "void main() {}\n", "test/unit/a_test.dart": "test('a', () {});\n",
  "test/acceptance/run_1_accept_test.dart": "void main() {\n  testWidgets('shows the jobs', (t) async {});\n  testWidgets('saves one', (t) async {});\n}\n", "test/acceptance/run_2_accept_test.dart": "void main() { test('counts', () {}); }\n" };
const KOTLIN = { "app/build.gradle.kts": "plugins { id(\"com.android.application\") }\nandroid {\n    compileSdk = 37\n}\n", "app/src/main/java/a/b/c/MainActivity.kt": "package a.b.c\n", "app/src/test/java/a/b/c/ATest.kt": "package a.b.c\nclass ATest { @Test fun a() {} }\n",
  "test/acceptance/Run1AcceptTest.kt": "package acceptance\n// @Test in a comment\nclass Run1AcceptTest {\n  @Test fun showsJobs() {}\n  @Test fun saves() {}\n}\n", "test/acceptance/Run2AcceptTest.kt": "package acceptance\nclass Run2AcceptTest { @Test fun counts() {} }\n" };
const project = async (name: string, files: Record<string, string>) => { const dir = await freshProject(name); put(dir, files); await git(dir, "add", "-A"); await git(dir, "commit", "-q", "-m", "x"); return dir; };
const run = async (dir: string, kind: AppKind, tools: Tools, ci: string[][] = BARE, added: string[] = []) => {
  const locked = Object.keys(kind === "flutter" ? FLUTTER : KOTLIN).filter((f) => f.startsWith(LOCKED[0]!));
  const r = await appChecks(dir, appPlan(kind, ci, locked)!, { tools, locked, lockedPaths: LOCKED, changed: added, added });
  return { ...r, said: r.commands.map((c) => c.tail).join("\n"), lines: r.commands.map((c) => `${c.notRun ? "not run" : c.exit ? "red" : "green"} ${c.command}`) };
};

/** `flutter test --machine`, as Dart's runner prints it: files, then tests with their file, and how each ended. */
type T = [file: string, name: string, result?: string, more?: object];
const machine = (tests: T[], end: object | null = { success: tests.every((t) => (t[2] ?? "success") === "success"), type: "done", time: 9 }) => {
  const files = [...new Set(tests.map((t) => t[0]))];
  return ['[{"event":"test.startedProcess","params":{"observatoryUri":null}}]', "", JSON.stringify({ protocolVersion: "0.1.1", runnerVersion: null, pid: 5, type: "start", time: 0 }),
    ...files.flatMap((f, i) => [{ suite: { id: i, platform: "vm", path: `C:\\work\\jobs\\${f.replaceAll("/", "\\")}` }, type: "suite" }, { test: { id: 900 + i, name: `loading ${f}`, suiteID: i, groupIDs: [] }, type: "testStart" }, { testID: 900 + i, result: "success", skipped: false, hidden: true, type: "testDone" }]).map((e) => JSON.stringify(e)),
    ...tests.flatMap(([f, name, result = "success", more = {}], n) => [{ test: { id: n + 1, name, suiteID: files.indexOf(f), groupIDs: [2] }, type: "testStart" },
      ...(result === "success" ? [] : [{ testID: n + 1, messageType: "print", message: "Expected: exactly one matching candidate\n  Actual: found 0 widgets", type: "print" }, { testID: n + 1, error: "Test failed. See exception logs above.", stackTrace: "", isFailure: false, type: "error" }]),
      { testID: n + 1, result, skipped: false, hidden: false, type: "testDone", ...more }]).map((e) => JSON.stringify(e)), ...(end ? [JSON.stringify(end)] : [])].join("\n");
};
const R1 = "test/acceptance/run_1_accept_test.dart", R2 = "test/acceptance/run_2_accept_test.dart", GOOD: T[] = [["test/unit/a_test.dart", "a"], [R1, "shows the jobs"], [R1, "saves one"], [R2, "counts"]];
/** A JUnit file as Gradle writes it. */
const junit = (name: string, tests: string[], bad: string[] = []) => `<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="${name}" tests="${tests.length}" skipped="0" failures="${bad.length}" errors="0" timestamp="2026-12-31T17:09:28.049Z" hostname="localhost" time="0.05">\n  <properties/>\n${tests.map((t) => (bad.includes(t)
  ? `  <testcase name="${t}" classname="${name}" time="0.01">\n    <failure message="expected:&lt;1&gt; but was:&lt;2&gt;" type="java.lang.AssertionError">java.lang.AssertionError\n\tat x</failure>\n  </testcase>` : `  <testcase name="${t}" classname="${name}" time="0.015"/>`)).join("\n")}\n  <system-out><![CDATA[]]></system-out>\n</testsuite>\n`;
const XML = "app/build/test-results/testDebugUnitTest/TEST-";
const GREEN = { [`${XML}a.b.c.ATest.xml`]: junit("a.b.c.ATest", ["a"]), [`${XML}acceptance.Run1AcceptTest.xml`]: junit("acceptance.Run1AcceptTest", ["showsJobs", "saves"]), [`${XML}acceptance.Run2AcceptTest.xml`]: junit("acceptance.Run2AcceptTest", ["counts"]) };

describe("Flutter: never green without a result", () => {
  test("the tool is missing: told as not run, nothing is started, the run goes on", async () => {
    const dir = await project("flutter-none", FLUTTER), tools = stand(dir, []), r = await run(dir, "flutter", tools);
    expect(r.lines).toEqual(["not run flutter pub get", "not run flutter analyze", "not run flutter test"]);
    expect([r.pass, r.untried]).toEqual([true, { kind: "flutter", missing: ["Flutter"] }]);
    expect(r.commands[2]!.tail).toBe("NOT RUN. Not on this computer: Flutter. So nobody has seen whether this Flutter app passes this check. Nothing was installed or downloaded.");
  });
  test("all passed is green; it was asked to download nothing and saw nothing of the person", async () => {
    const dir = await project("flutter-green", FLUTTER), tools = stand(dir, ["flutter"], { test: { out: machine(GOOD) } }), r = await run(dir, "flutter", tools);
    expect([r.pass, r.untried, r.lines]).toEqual([true, undefined, ["green flutter pub get", "green flutter analyze", "green flutter test"]]);
    expect(r.said).toContain("4 passed, 0 failed, 0 skipped");
    const calls = tools.calls();
    expect(calls.map((c) => c.args.filter((a) => !["--no-version-check", "--suppress-analytics"].includes(a)))).toEqual([["pub", "get", "--offline"], ["analyze", "--no-pub"], ["test", "--no-pub", "--machine"]]);
    expect(calls.every((c) => c.secret === undefined && c.home.includes("aidlc-ci-home-") && c.pub === path.join(tools.store, "pub"))).toBe(true);
  });
  const red: [string, { out?: string; exit?: number }, string][] = [
    ["a failed testWidgets, which ends as \"error\"", { out: machine([GOOD[0]!, [R1, "shows the jobs", "error"], GOOD[2]!, GOOD[3]!]), exit: 1 }, "FAILED C:/work/jobs/test/acceptance/run_1_accept_test.dart: shows the jobs\nExpected: exactly one matching candidate"],
    ["the same when the tool ends well all the same", { out: machine([GOOD[0]!, [R1, "shows the jobs", "error"], GOOD[2]!, GOOD[3]!]) }, `Locked test ${R1} failed`],
    ["a report that lacks one locked test", { out: machine(GOOD.slice(0, 3)) }, `Locked test ${R2} gave no result`],
    ["one that lacks a test of a locked file", { out: machine([GOOD[0]!, GOOD[1]!, GOOD[3]!]) }, `Locked test ${R1} has 2 tests and only 1 ran`],
    ["a locked test the settings skip", { out: machine([...GOOD.slice(0, 3), [R2, "counts", "success", { skipped: true }]]) }, `Locked test ${R2} gave no result`],
    ["a file that does not compile, a hidden failure", { out: machine([...GOOD.slice(0, 3), [R2, `loading ${R2}`, "error", { hidden: true }]]), exit: 1 }, `FAILED C:/work/jobs/${R2}: loading ${R2}`],
    ["no output at all", { out: "" }, "The test tool left no complete result."],
    ["a report that was cut off", { out: machine(GOOD, null) }, "The test tool left no complete result."],
  ];
  test.each(red)("red: %s", async (_name, says, words) => {
    const dir = await project("flutter-red", FLUTTER), r = await run(dir, "flutter", stand(dir, ["flutter"], { test: says }));
    expect([r.pass, r.untried, r.lines.at(-1)]).toEqual([false, undefined, "red flutter test"]);
    expect(r.said).toContain(words);
  });
  test("packages that were never downloaded are no fault of the change; a wrong pubspec is", async () => {
    const dir = await project("flutter-offline", FLUTTER);
    const none = await run(dir, "flutter", stand(dir, ["flutter"], { get: { out: "Because jobs depends on bloc any which doesn't exist (could not find package bloc in cache), version solving failed.\n\nTry again without --offline!", exit: 69 } }));
    expect([none.pass, none.lines[0], none.untried?.missing]).toEqual([true, "not run flutter pub get", ["package bloc"]]);
    const wrong = await run(dir, "flutter", stand(dir, ["flutter"], { get: { out: "Error on line 3, column 1 of pubspec.yaml", exit: 65 } }));
    expect([wrong.pass, wrong.lines]).toEqual([false, ["red flutter pub get"]]);
  });
  test("a project's own checks stay as they are, and the locked tests run by name after them", async () => {
    const dir = await project("flutter-own", FLUTTER), tools = stand(dir, ["flutter"], { "--machine": { out: machine(GOOD.slice(1)) } }), r = await run(dir, "flutter", tools, [["flutter", "test", "test/unit"]]);
    expect(r.lines).toEqual(["green flutter pub get", "green flutter test test/unit", "green flutter test (the locked tests by name)"]);
    expect(tools.calls().at(-1)!.args.slice(-3)).toEqual(["--machine", R1, R2]);
  });
});

describe("Kotlin: never green without a result", () => {
  test("Gradle, Java, the SDK or its platform is missing: told as not run, each by its name", async () => {
    const dir = await project("kotlin-none", KOTLIN), r = await run(dir, "kotlin", stand(dir, []));
    expect([r.pass, r.lines, r.untried]).toEqual([true, ["not run gradle testDebugUnitTest", "not run gradle lintDebug", "not run gradle assembleDebug"], { kind: "kotlin", missing: ["Gradle"] }]);
    const old = stand(`${dir}-old`, ["gradle"], {}, ["android-36"]);
    expect((await run(dir, "kotlin", old)).untried?.missing).toEqual(["Android SDK Platform 37"]);
    expect((await run(dir, "kotlin", { env: { PATH: "" }, store: old.store })).untried?.missing).toEqual(["Java 17", "Android SDK", "Gradle"]);
    expect(old.calls()).toEqual([]);
  });
  test("all passed is green; Gradle works offline, in New Order's own folder, and fetches no part of the SDK", async () => {
    const dir = await project("kotlin-green", KOTLIN), tools = stand(dir, ["gradle"], { testDebugUnitTest: { files: GREEN } }), r = await run(dir, "kotlin", tools);
    expect([r.pass, r.untried, r.lines]).toEqual([true, undefined, ["green gradle testDebugUnitTest", "green gradle lintDebug", "green gradle assembleDebug"]]);
    expect(r.said).toContain("4 passed, 0 failed, 0 skipped");
    expect(tools.calls().map((c) => [c.args.includes("--offline"), c.args.includes("-Pandroid.builder.sdkDownload=false"), c.gradle === path.join(tools.store, "gradle"), c.sdk === tools.env.ANDROID_HOME, c.secret])).toEqual(Array(3).fill([true, true, true, true, undefined]));
  });
  const without = (k: string) => Object.fromEntries(Object.entries(GREEN).filter(([f]) => !f.includes(k)));
  const red: [string, { out?: string; exit?: number; files?: Record<string, string> }, string][] = [
    ["a compile error, which leaves no report", { out: "> Task :app:compileDebugKotlin FAILED\ne: file:///x/MainActivity.kt:3:5 Unresolved reference 'Jobs'.\n\nFAILURE: Build failed with an exception.", exit: 1 }, "No test gave a result: the app or its tests do not build."],
    ["no report though Gradle ended well", {}, "The test tool left no complete result."],
    ["a report that lacks one locked test", { files: without("Run2") }, "Locked test test/acceptance/Run2AcceptTest.kt gave no result"],
    ["one that lacks a test of a locked class", { files: { ...GREEN, [`${XML}acceptance.Run1AcceptTest.xml`]: junit("acceptance.Run1AcceptTest", ["saves"]) } }, "has 2 tests and only 1 ran"],
    ["a failed test though the build ignores failures", { files: { ...GREEN, [`${XML}a.b.c.ATest.xml`]: junit("a.b.c.ATest", ["a"], ["a"]) } }, "FAILED a.b.c.ATest: a\nexpected:<1> but was:<2>"],
    ["a report that was cut off", { files: { ...without("Run2"), [`${XML}acceptance.Run2AcceptTest.xml`]: GREEN[`${XML}acceptance.Run2AcceptTest.xml`]!.slice(0, 260) } }, "Run2AcceptTest.kt gave no result"],
    ["a check that rewrites a locked test", { files: { ...GREEN, "test/acceptance/Run2AcceptTest.kt": "// gone\n" } }, "PROBLEM This command changed files that decide what the tests prove: test/acceptance/Run2AcceptTest.kt"],
  ];
  test.each(red)("red: %s", async (_name, says, words) => {
    const dir = await project("kotlin-red", KOTLIN), r = await run(dir, "kotlin", stand(dir, ["gradle"], { testDebugUnitTest: says }));
    expect([r.pass, r.untried, r.lines]).toEqual([false, undefined, ["red gradle testDebugUnitTest"]]);
    expect(r.said).toContain(words);
    expect(readFileSync(path.join(dir, "test/acceptance/Run2AcceptTest.kt"), "utf8")).toContain("@Test");
  });
  test("a report from before, or one put in the project, counts for nothing", async () => {
    const dir = await project("kotlin-stale", { ...KOTLIN, ...GREEN }), r = await run(dir, "kotlin", stand(dir, ["gradle"]));
    expect([r.pass, r.said.includes("Run1AcceptTest.kt gave no result")]).toEqual([false, true]);
  });
  test("a library that was never downloaded is no fault of the change", async () => {
    const dir = await project("kotlin-offline", KOTLIN), out = "FAILURE: Build failed with an exception.\n> Could not resolve com.squareup.retrofit2:retrofit:3.0.0.\n   > No cached version of com.squareup.retrofit2:retrofit:3.0.0 available for offline mode.";
    const r = await run(dir, "kotlin", stand(dir, ["gradle"], { testDebugUnitTest: { out, exit: 1 } }));
    expect([r.pass, r.lines[0], r.untried?.missing]).toEqual([true, "not run gradle testDebugUnitTest", ["package com.squareup.retrofit2:retrofit:3.0.0"]]);
  });
  test("with checks of its own: a new locked test has to be among what ran, an older one is only told; its wrapper fetches nothing", async () => {
    const dir = await project("kotlin-own", KOTLIN), ci = [["gradle", "testFreeDebugUnitTest"]], says = { testFreeDebugUnitTest: { files: without("Run1") } };
    const old = await run(dir, "kotlin", stand(dir, ["gradle"], says), ci);
    expect([old.pass, old.said.includes("NOTE The project's own checks did not show these older locked tests pass: test/acceptance/Run1AcceptTest.kt gave no result.")]).toEqual([true, true]);
    const fresh = await run(dir, "kotlin", stand(dir, ["gradle"], says), ci, ["test/acceptance/Run1AcceptTest.kt"]);
    expect([fresh.pass, fresh.said.includes("Locked test test/acceptance/Run1AcceptTest.kt gave no result")]).toEqual([false, true]);
    put(dir, { "gradle/wrapper/gradle-wrapper.properties": "distributionUrl=https\\://services.gradle.org/distributions/gradle-9.7.0-bin.zip\n" });
    expect((await run(dir, "kotlin", stand(dir, []), [["./gradlew", "test"]])).untried?.missing).toEqual(["gradle-9.7.0-bin"]);
  });
});

describe("a request for such an app", () => {
  /** A whole request in a project that is a Kotlin app, up to where it stops; the stub's own files are TypeScript, which the other checks run. */
  const request = async (name: string, programs: string[], says: Says = {}) => {
    const dir = await project(name, KOTLIN), tools = stand(dir, programs, says), stub = stubAgents(), calls: string[] = [], told: string[] = [];
    const engine = new Engine({ dir, home: `${dir}-home`, tools, agents: { ...stub, builder: (i) => { calls.push("builder"); return stub.builder(i); }, qa: (i) => { calls.push("qa"); told.push(taskPrompt("qa", i, { builderPaths: [], lockedPaths: LOCKED })); return stub.qa(i); } } });
    const { id } = await engine.submit({ person: "Rina", role: "Owner" }, "Add a farewell message", "Users get a farewell message with their name when they leave.");
    const g1 = await engine.advance(id);
    await engine.decideG1(id, { person: "Rina", role: "Owner" }, "approve", "", g1.baselineVersion!);
    const r = await engine.advance(id), events = (await engine.since(id, {})).events;
    return { engine, id, dir, calls, told, run: r, stage: r.stage, titles: events.filter((e) => e.actor === "CI").map((e) => e.title), ran: events.filter((e) => e.title.includes("gradle")) };
  };
  test("without the tools it goes on to its end, and its log says what did not run", async () => {
    const r = await request("kotlin-run-none", []);
    expect(r.stage).toBe("verified");
    expect([r.run.untried, r.titles.includes("CI green"), r.titles.at(-1)]).toEqual([{ kind: "kotlin", missing: ["Gradle"] }, false, "CI green, app not tried"]);
    // QA is told, and nothing it calls tested is taken for that; the approval card and the evidence say it too.
    expect(r.told[0]).toContain("Not on this computer: Gradle. So no test of the app ran and there is no picture of it.");
    const bundle = (await git(r.dir, "ls-tree", "-r", "--name-only", `aidlc/run-${r.id}`)).out.split(/\r?\n/).find((f) => /evidence[\w-]*\.md$/.test(f));
    const e = r.run.log.findLast((x) => x.evidence)!.evidence!;
    expect([e.ci?.untried?.missing, e.qa?.criteria.map((c) => c.proof)]).toEqual([["Gradle"], ["code"]]);
    expect((await git(r.dir, "show", `aidlc/run-${r.id}:${bundle}`)).out).toContain("**NOT BUILT OR TRIED.** Nobody has built or run this Kotlin app. Not on this computer: Gradle.");
    expect(r.ran.map((e) => [e.title, e.exit])).toEqual([["Did not run gradle testDebugUnitTest", undefined], ["Did not run gradle lintDebug", undefined], ["Did not run gradle assembleDebug", undefined]]);
  });
  const RINA = { person: "Rina", role: "Owner" as const };
  test("approved by who knows it; checked again without the tools no AI works, with them it is tried and not merged twice", async () => {
    const r = await request("kotlin-again", []), { engine, id } = r, at = async () => (await git(r.dir, "rev-parse", "main")).out;
    await expect(engine.decideG2(id, RINA, "approve", "", r.run.reviewSha!)).rejects.toThrow(/Nobody has built or tried this app/);
    expect((await engine.decideG2(id, RINA, "approve", "", r.run.reviewSha!, true)).stage).toBe("merged");
    const merged = await at(), before = r.calls.length;
    await engine.checkAgain(id, RINA, "Gradle is here.");
    const still = await engine.advance(id);
    expect([still.stage, still.untried?.missing, r.calls.length - before]).toEqual(["merged", ["Gradle"], 0]);
    stand(r.dir, ["gradle"], { testDebugUnitTest: { files: GREEN } });
    await engine.checkAgain(id, RINA, "");
    const tried = await engine.advance(id);
    expect([tried.stage, tried.untried, r.calls.slice(before), (await at()) === merged, tried.log.at(-1)!.title]).toEqual(["merged", undefined, ["qa"], true, "App tried"]);
  });
  test("checked again and red: the request opens again and the Software Engineer repairs it, though it was approved", async () => {
    const r = await request("kotlin-again-red", []), { engine, id } = r;
    await engine.decideG2(id, RINA, "approve", "", r.run.reviewSha!, true);
    const before = r.calls.length;
    stand(r.dir, ["gradle"], { testDebugUnitTest: { out: "e: file:///x/MainActivity.kt:3:5 Unresolved reference 'Jobs'.", exit: 1 } });
    await engine.checkAgain(id, RINA, "");
    const red = await engine.advance(id);
    expect([red.stage === "merged" || red.stage === "verified", r.calls.slice(before).includes("builder"), r.calls.slice(before).includes("qa")]).toEqual([false, true, false]);
  });
  test("with a tool that gives no result it is red, never green", async () => {
    const r = await request("kotlin-run-silent", ["gradle"]);
    expect(r.stage).not.toBe("verified");
    expect([r.titles.includes("CI green"), r.ran.every((e) => e.title === "Ran gradle testDebugUnitTest" && e.exit === 1), r.ran.length > 0]).toEqual([false, true, true]);
  });
});

describe("what belongs to which check", () => {
  test("a project that is not finished enough to be told as an app still has its locked tests run", () => {
    expect(appPlan(null, BARE, ["test/acceptance/run_1_accept_test.dart"])?.kind).toBe("flutter");
    expect(appPlan(null, BARE, ["test/acceptance/Run1AcceptTest.kt"])?.kind).toBe("kotlin");
    // The same beside checks that only know JavaScript, for what this request brings.
    const own = "test/acceptance/Run1AcceptTest.kt";
    expect([appPlan(null, [["bun", "test"]], [own], [own])?.kind, appPlan(null, [["bun", "test"]], [own], [])]).toEqual(["kotlin", null]);
    // With checks of its own a project in Kotlin that is no app says itself how it is tested.
    expect([appPlan(null, [["./gradlew", "test"]], ["test/acceptance/Run1AcceptTest.kt"]), appPlan("mobile", BARE, ["test/acceptance/a.test.ts"]), appPlan(null, BARE, [])]).toEqual([null, null, null]);
    expect(appPlan("flutter", [["bun", "test"], ["flutter", "test"]], [])).toEqual({ kind: "flutter", own: [["flutter", "test"]], rest: [["bun", "test"]] });
  });
  test("tests that need a phone are none of these; where the tools are looked for", () => {
    expect([isAppTest("flutter", "integration_test/a_test.dart"), isAppTest("flutter", R1), isAppTest("kotlin", "app/src/androidTest/java/ATest.kt"), isAppTest("kotlin", "test/acceptance/Run1AcceptTest.kt")]).toEqual([false, true, false, true]);
    expect([toolsHere({ AIDLC_APP_TOOLS: "X" }), toolsHere({ LOCALAPPDATA: "L", AIDLC_APP_DOWNLOADS: "1" })]).toMatchObject([{ store: "X" }, { store: path.join("L", "new-order", "app-tools"), downloads: true }]);
    expect(toolsHere({ AIDLC_APP_TOOLS: "X" }).downloads).toBeUndefined();
  });
  test("a test that leaves itself out is no trick of a setting; Gradle's own example is read", () => {
    const one = readFlutterTests(machine([[R1, "shows the jobs"], [R1, "saves one", "success", { skipped: true }]]));
    expect([lockedProblem("flutter", R1, "test('a', () {});\ntest('b', () {}, skip: true);", one), lockedProblem("flutter", R1, "test('a', () {});\ntest('b', () {});", one)]).toEqual([null, `${R1} has 2 tests and only 1 ran`]);
    const g = readGradleTests(['<testsuite name="com.foo.FooTest" tests="5" skipped="2" failures="1" errors="0">\n  <testcase name="some test" classname="com.foo.FooTest" time="0.015"/>\n  <testcase name="some failing test" classname="com.foo.FooTest" time="0.01">\n    <failure message="failure message" type="ExceptionType">[stack-trace]</failure>\n  </testcase>\n  <testcase name="some skipped test" classname="com.foo.FooTest" time="0.01">\n    <skipped/>\n  </testcase>\n</testsuite>']);
    expect([g.of.get("com.foo.FooTest"), g.failures]).toEqual([{ passed: 1, skipped: 1, failed: 1 }, [{ name: "com.foo.FooTest: some failing test", said: "failure message" }]]);
  });
});
