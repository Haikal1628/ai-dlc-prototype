import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { Engine } from "../src/engine";
import { git } from "../src/git";
import { taskPrompt } from "../src/prompts";
import { stubAgents } from "../src/stub";
import { phoneKind } from "../src/phone-app";
import { appChecks, appPlan, isAppTest, lockedProblem, look, readFlutterTests, readGradleTests, toolsHere, type AppKind, type Tools } from "../src/toolchain";
import { BARE, FLUTTER, GOOD, GREEN, junit, KOTLIN, LOCKED, machine, project, put, R1, R2, stand, XML, type Says } from "./app-tools";
import { stopServers } from "./helpers";

/**
 * The checks of an app in Flutter or Kotlin. Neither tool is here: stand-ins with their names say what the real ones print, taken from
 * the sources of Flutter, Dart's test package and Gradle. What the real tools do is NOT proven by this file.
 */
setDefaultTimeout(300_000);
afterAll(stopServers);
const run = async (dir: string, kind: AppKind, tools: Tools, ci: string[][] = BARE, added: string[] = [], more: { base?: string; limitMs?: number } = {}) => {
  const locked = Object.keys(kind === "flutter" ? FLUTTER : KOTLIN).filter((f) => f.startsWith(LOCKED[0]!));
  const r = await appChecks(dir, appPlan(kind, ci, locked)!, { tools, locked, lockedPaths: LOCKED, changed: added, added, own: true, ...more });
  return { ...r, said: r.commands.map((c) => c.tail).join("\n"), lines: r.commands.map((c) => `${c.notRun ? "not run" : c.exit ? "red" : "green"} ${c.command}`) };
};

describe("Flutter: never green without a result", () => {
  test("the tool is missing: told as not run, nothing is started, the run goes on", async () => {
    const dir = await project("flutter-none", FLUTTER), tools = stand(dir, []), r = await run(dir, "flutter", tools);
    expect(r.lines).toEqual(["not run flutter pub get", "not run flutter analyze --no-fatal-infos", "not run flutter test"]);
    expect([r.pass, r.untried]).toEqual([true, { kind: "flutter", missing: ["Flutter"] }]);
    expect(r.commands[2]!.tail).toBe("NOT RUN. Not on this computer: Flutter. So nobody has seen whether this Flutter app passes this check. Nothing was installed or downloaded.");
  });
  test("all passed is green; it was asked to download nothing and saw nothing of the person", async () => {
    const dir = await project("flutter-green", FLUTTER), tools = stand(dir, ["flutter"], { test: { out: machine(GOOD) } }), r = await run(dir, "flutter", tools);
    expect([r.pass, r.untried, r.lines]).toEqual([true, undefined, ["green flutter pub get", "green flutter analyze --no-fatal-infos", "green flutter test"]]);
    expect(r.said).toContain("4 passed, 0 failed, 0 skipped");
    const calls = tools.calls();
    expect(calls.map((c) => c.args.filter((a) => !["--no-version-check", "--suppress-analytics"].includes(a)))).toEqual([["pub", "get", "--offline"], ["analyze", "--no-pub", "--no-fatal-infos"], ["test", "--no-pub", "--machine"]]);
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

describe("what is no fault of the change", () => {
  const lacks: [string, AppKind, string, string, string][] = [
    ["a Gradle plugin that was never downloaded", "kotlin", "testDebugUnitTest", "* What went wrong:\nPlugin [id: 'com.google.devtools.ksp', version: '2.3.0', apply: false] was not found in any of the following sources:\n\n- Gradle Core Plugins\n- Plugin Repositories (could not resolve plugin artifact 'x')", "plugin com.google.devtools.ksp 2.3.0"],
    ["another version of a cached Dart package", "flutter", "get", "Because jobs depends on bloc ^9.2.0 which doesn't match any versions, version solving failed.", "package bloc ^9.2.0"],
    ["a Java that is gone", "kotlin", "testDebugUnitTest", "ERROR: JAVA_HOME is set to an invalid directory: C:\\gone", "Java 17"],
    ["a Java that is too old", "kotlin", "testDebugUnitTest", "Gradle requires JVM 17 or later to run. Your build is currently configured to use JVM 11.", "Java 17"],
    ["a platform by its newer words", "kotlin", "testDebugUnitTest", "> Failed to find Platform SDK with path: platforms;android-36", "Android SDK Platform 36"],
  ];
  test.each(lacks)("%s is missing, not red", async (_name, kind, word, out, missing) => {
    const dir = await project("lacks", kind === "flutter" ? FLUTTER : KOTLIN), r = await run(dir, kind, stand(dir, [kind === "flutter" ? "flutter" : "gradle"], { [word]: { out, exit: 1 } }));
    expect([r.pass, r.untried?.missing]).toEqual([true, [missing]]);
  });
  test("what is missing after the tests passed is missing all the same; a plugin that may be fetched and is not there is a wrong name", async () => {
    const dir = await project("lacks-later", KOTLIN), out = "> No cached version of com.android.tools.lint:lint-gradle:32.3.1 available for offline mode.";
    const r = await run(dir, "kotlin", stand(dir, ["gradle"], { testDebugUnitTest: { files: GREEN }, lintDebug: { out, exit: 1 } }));
    expect([r.pass, r.lines, r.untried?.missing]).toEqual([true, ["green gradle testDebugUnitTest", "not run gradle lintDebug", "not run gradle assembleDebug"], ["package com.android.tools.lint:lint-gradle:32.3.1"]]);
    const online = { ...stand(`${dir}-online`, ["gradle"], { testDebugUnitTest: { out: lacks[0]![3], exit: 1 } }), downloads: true };
    expect((await run(dir, "kotlin", online)).pass).toBe(false);
  });
  test("Java: a JAVA_HOME that is gone or too old is not handed on; the version is read, the other forms of compileSdk too", async () => {
    const dir = await project("java", KOTLIN), tools = stand(dir, ["gradle", "java"], { testDebugUnitTest: { files: GREEN } }), old = `${dir}-old-java`;
    put(old, { "bin/java.exe": "", "bin/java": "", release: 'JAVA_VERSION="11.0.2"\n' });
    const found = (JAVA_HOME: string, PATH = tools.env.PATH) => look("kotlin", dir, ["app/build.gradle.kts", "gradle/libs.versions.toml"], [], { ...tools, env: { ...tools.env, JAVA_HOME, PATH } });
    expect([found("C:/gone").missing, found("C:/gone").vars.JAVA_HOME, found(old, "").missing, found(tools.env.JAVA_HOME!).vars.JAVA_HOME]).toEqual([[], undefined, ["Java 17", "Gradle"], tools.env.JAVA_HOME]);
    for (const [gradle, toml] of [["compileSdk { version = release(36) }", ""], ["compileSdk = libs.versions.compileSdk.get().toInt()", 'compileSdk = "36"\n']] as const) {
      put(dir, { "app/build.gradle.kts": `android { ${gradle} }\n`, "gradle/libs.versions.toml": `[versions]\n${toml}` });
      expect(found(tools.env.JAVA_HOME!).missing).toEqual(["Android SDK Platform 36"]);
    }
  });
  test("a step that takes too long stops the request for a person, and is told as that", async () => {
    const dir = await project("slow", FLUTTER), r = await run(dir, "flutter", stand(dir, ["flutter"], { analyze: { waits: true } }), BARE, [], { limitMs: 300 });
    expect([r.pass, r.broken]).toEqual([false, "Building the project took longer than 0 minutes."]);
  });
  test("a project's own Gradle builds it, and with product flavors the tasks that take in all of them", async () => {
    const dir = await project("own-gradle", { ...KOTLIN, gradlew: "x", "gradlew.bat": "x", "gradle/wrapper/gradle-wrapper.jar": "x", "gradle/wrapper/gradle-wrapper.properties": "distributionUrl=https\\://services.gradle.org/distributions/gradle-8.9-bin.zip\n",
      "app/build.gradle.kts": `${KOTLIN["app/build.gradle.kts"]}android { productFlavors { create("free") } }\n` });
    const r = await run(dir, "kotlin", stand(dir, ["gradle"]));
    expect([r.lines, r.untried?.missing]).toEqual([["not run ./gradlew test", "not run ./gradlew lint", "not run ./gradlew assembleDebug"], ["gradle-8.9-bin"]]);
  });
  test("what failed before the change holds nobody up; the same and one more does, and so does a new locked test", async () => {
    const dir = await project("old-trouble", FLUTTER), old = "warning - Unused import - lib/main.dart:3:8 - unused_import", fresh = "error - Undefined name 'x' - lib/new.dart:1:1 - undefined_identifier";
    await git(dir, "commit", "-q", "--allow-empty", "-m", "the change");
    const bad = (more: object[] = []) => ({ out: machine([["test/unit/a_test.dart", "a", "error"], ...GOOD.slice(1), ...more as never[]]), exit: 1 }), go = (name: string, says: Says, added: string[] = []) => run(dir, "flutter", stand(`${dir}-${name}`, ["flutter"], says), BARE, added, { base: "HEAD~1" });
    const same = await go("same", { analyze: { out: old, exit: 1 }, test: bad() });
    expect([same.pass, same.lines.every((l) => l.startsWith("green")), same.said.match(/NOTE Failed before this change too/g)?.length]).toEqual([true, true, 2]);
    // The same trouble, but a locked test of this request is among it: never excused.
    const own = await run(dir, "flutter", stand(`${dir}-own`, ["flutter"], { test: { out: machine([[R1, "shows the jobs", "error"], ...GOOD.slice(1)]), exit: 1 } }), BARE, [R1], { base: "HEAD~1" });
    expect([own.pass, own.said.includes("Failed before this change too")]).toEqual([false, false]);
    // The stand-in says it only where the new file is, so not in the version before.
    put(dir, { "lib/new.dart": "x\n" });
    const more = await go("more", { analyze: { out: old, exit: 1, only: ["lib/new.dart", `${old.replace(":3:", ":4:")}\n${fresh}`] } });
    expect([more.pass, more.lines.at(-1)]).toEqual([false, "red flutter analyze --no-fatal-infos"]);
  });
  test("Kotlin: lint's old errors are read from its whole report, and an old failed test does not turn the next step red", async () => {
    const dir = await project("old-lint", KOTLIN), file = "app/build/reports/lint-results-debug.xml";
    await git(dir, "commit", "-q", "--allow-empty", "-m", "the change");
    const issue = (id: string, severity = "Error") => `<issue\n id="${id}"\n severity="${severity}"\n message="m"\n category="c">\n <location\n file="app/src/main/A.kt"\n line="1"/>\n</issue>`, xml = (...of: string[]) => `<issues format="6">${of.join("\n")}</issues>`;
    const tests = { files: { ...GREEN, [`${XML}a.b.c.ATest.xml`]: junit("a.b.c.ATest", ["a"], ["a"]) }, exit: 1 }, out = "Lint found 1 errors, 2 warnings.";
    const go = (name: string, lint: Says[string]) => run(dir, "kotlin", stand(`${dir}-${name}`, ["gradle"], { testDebugUnitTest: tests, lintDebug: lint }), BARE, [], { base: "HEAD~1" });
    const same = await go("same", { files: { [file]: xml(issue("Old"), issue("Hint", "Warning")) }, out, exit: 1 });
    expect([same.pass, same.lines]).toEqual([true, ["green gradle testDebugUnitTest", "green gradle lintDebug", "green gradle assembleDebug"]]);
    // The same error count, one of them new: seen all the same. The new file is not in the version before.
    put(dir, { "app/new.txt": "x" });
    const more = await go("more", { files: { [file]: xml(issue("Old")) }, onlyFiles: ["app/new.txt", { [file]: xml(issue("New")) }], out, exit: 1 });
    expect([more.pass, more.lines.at(-1)]).toEqual([false, "red gradle lintDebug"]);
    const bare = await go("no-report", { out, exit: 1 });
    expect([bare.pass, bare.lines.at(-1)]).toEqual([false, "red gradle lintDebug"]);
  });
  test("an app with one start for each flavor is an app in Flutter", async () => {
    const spec = "name: jobs\ndependencies:\n  flutter:\n    sdk: flutter\n", kind = async (name: string, f: string) => phoneKind(await project(name, { "pubspec.yaml": spec, [f]: "void main() {}\n" }), "HEAD");
    expect([await kind("flavors", "lib/main_production.dart"), await kind("no-start", "lib/mainly.dart")]).toEqual(["flutter", null]);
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
