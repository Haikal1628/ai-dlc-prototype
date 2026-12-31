import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { readText } from "@starterkit/shared/aidlc/event-texts";
import { flutterFrame, formatApp, untouchedFrame } from "../src/app-shape";
import { Engine } from "../src/engine";
import { git, names } from "../src/git";
import { taskPrompt } from "../src/prompts";
import { stubAgents } from "../src/stub";
import { stopServers } from "./helpers";
import { FLUTTER, GOOD, KOTLIN, LOCKED, machine, project, put, R1, stand } from "./app-tools";

/** What a machine does for an app in Flutter or Kotlin before the work is judged, with stand-ins for the tools: the real ones are NOT proven here. */
setDefaultTimeout(120_000);
afterAll(stopServers);
const read = (dir: string, f: string) => readFileSync(path.join(dir, f), "utf8");
const commit = async (dir: string, files: Record<string, string>) => { put(dir, files); await git(dir, "add", "-A"); await git(dir, "commit", "-q", "-m", "x"); };
/** Dart's formatter here: two spaces become one, in each file it was given; one that does not parse stops it with 65, the rest is done. */
const DART = { format: { spaces: true } };

describe("the project's own format, before anything judges the work", () => {
  test("Dart: the files of the change only; one in another format before stays, and nothing else is written", async () => {
    const dir = await project("shape-dart", { ...FLUTTER, "pubspec.yaml": "name: jobs\nenvironment:\n  sdk: ^3.6.0\n", "lib/old.dart": "var  a;\n", "lib/tidy.dart": "var b;\n" }), tools = stand(dir, ["flutter", "dart"], DART);
    put(dir, { "lib/old.dart": "var  a;\nvar  c;\n", "lib/tidy.dart": "var b;\nvar  d;\n", "lib/new.dart": "var  e;\n", "lib/new.g.dart": "var  f;\n", "README.md": "x  y\n" });
    const r = await formatApp(dir, "flutter", { base: "HEAD", files: ["lib/old.dart", "lib/tidy.dart", "lib/new.dart", "lib/new.g.dart", "README.md"], tools });
    expect([...r!.files]).toEqual([["lib/tidy.dart", "var b;\nvar d;\n"], ["lib/new.dart", "var e;\n"]]);
    expect([read(dir, "lib/old.dart"), read(dir, "lib/new.g.dart"), r!.command.exit]).toEqual(["var  a;\nvar  c;\n", "var  f;\n", 0]);
    expect(r!.command.tail).toBe("The Orchestrator put these in the project's own format: lib/tidy.dart, lib/new.dart.\nLeft as they are, since they were in another format before this change: lib/old.dart.");
    expect(tools.calls()[0]!.args.slice(0, 5)).toEqual(["format", "--language-version=3.6", "lib/old.dart", "lib/tidy.dart", "lib/new.dart"]);
  });
  test("Kotlin: only with Spotless in the project; what the change did not touch and the locked tests go back; never red", async () => {
    const spot = { ...KOTLIN, "gradle/libs.versions.toml": "spotless = { id = \"com.diffplug.spotless\", version = \"8.12.0\" }\n", "app/src/main/java/a/b/c/Old.kt": "val  a = 1\n" }, code = "app/src/main/java/a/b/c/New.kt", locked = "test/acceptance/Run1AcceptTest.kt";
    const dir = await project("shape-kotlin", spot), says = { spotlessApply: { files: { [code]: "val b = 2\n", "app/src/main/java/a/b/c/Old.kt": "val a = 1\n", [locked]: "gone\n" }, out: "Step 'ktlint' found problem in New.kt", exit: 1 } };
    put(dir, { [code]: "val  b = 2\n" });
    const tools = stand(dir, ["gradle"], says), r = await formatApp(dir, "kotlin", { base: "HEAD", files: [code], tools });
    expect([[...r!.files], read(dir, "app/src/main/java/a/b/c/Old.kt"), read(dir, locked)]).toEqual([[[code, "val b = 2\n"]], "val  a = 1\n", KOTLIN[locked]!]);
    expect([r!.command.exit, r!.command.tail]).toEqual([0, `The Orchestrator put these in the project's own format: ${code}.\nNOTE The formatter did not end well, so some files may not be in the project's format: Step 'ktlint' found problem in New.kt`]);
    expect(tools.calls()[0]!.args).toContain("--offline");
    const plain = await project("shape-kotlin-plain", KOTLIN), none = stand(plain, ["gradle"], says);
    expect([await formatApp(plain, "kotlin", { base: "HEAD", files: ["app/src/main/java/a/b/c/MainActivity.kt"], tools: none }), none.calls()]).toEqual([null, []]);
  });
  test("without the tool, or a package it needs, nothing is done and nothing is said", async () => {
    const dir = await project("shape-none", FLUTTER);
    expect(await formatApp(dir, "flutter", { base: null, files: ["lib/main.dart"], tools: stand(dir, []) })).toBeNull();
  });
});

const CREATED = { "android/app/build.gradle.kts": "x\n", "android/app/src/main/kotlin/com/example/jobs/MainActivity.kt": "x\n", "web/index.html": "<html></html>\n", "pubspec.yaml": "name: jobs\ndependencies:\n  flutter:\n    sdk: flutter\n", "lib/main.dart": "void main() {}\n", ".idea/x.xml": "x", "jobs.iml": "x" };
const NEW = { "test/acceptance/run_1_accept_test.dart": "import 'package:job_board/main.dart';\nvoid main() { testWidgets('a', (t) async {}); }\n" };
describe("the folders only Flutter can make", () => {
  const ask = { runId: 1, tests: [R1], folder: "My Jobs" };
  test("a new app gets them in a commit of the Orchestrator's own, named as its locked tests ask, without a person's editor files", async () => {
    const dir = await project("frame-new", NEW), at = (await git(dir, "rev-parse", "HEAD")).out.trim(), tools = stand(dir, ["flutter"], { create: { files: CREATED } });
    expect(await flutterFrame(dir, { ...ask, tools })).toEqual({ files: 5, id: "com.example.job_board" });
    expect(tools.calls()[0]!.args).toEqual(["--no-version-check", "--suppress-analytics", "create", "--no-pub", "--offline", "--empty", "--platforms=android,web", "--org", "com.example", "--project-name", "job_board", "."]);
    expect([existsSync(path.join(dir, ".idea/x.xml")), existsSync(path.join(dir, "jobs.iml")), (await names(dir, "diff", "--name-only", "HEAD")).length]).toEqual([false, false, 0]);
    // Whoever reads the change is spared what nobody changed since.
    await commit(dir, { "lib/main.dart": "void main() { run(); }\n" });
    expect(await untouchedFrame(dir, at)).toEqual(["android/app/build.gradle.kts", "android/app/src/main/kotlin/com/example/jobs/MainActivity.kt", "pubspec.yaml", "web/index.html"]);
    expect([await flutterFrame(dir, { ...ask, tools }), await untouchedFrame(dir, "HEAD")]).toEqual([null, []]);
  });
  test("no other project gets them; a missing or failing Flutter leaves the folder as it was", async () => {
    const site = await project("frame-site", { ...NEW, "package.json": "{\"dependencies\":{\"next\":\"16\"}}\n" }), other = await project("frame-other", { "a.txt": "x\n" }), dir = await project("frame-bad", NEW);
    const good = { create: { files: CREATED } };
    expect([await flutterFrame(site, { ...ask, tools: stand(site, ["flutter"], good) }), await flutterFrame(other, { ...ask, tests: [], tools: stand(other, ["flutter"], good) })]).toEqual([null, null]);
    expect(await flutterFrame(dir, { ...ask, tools: stand(dir, []) })).toEqual({ missing: ["Flutter"] });
    expect(await flutterFrame(dir, { ...ask, tools: stand(dir, ["flutter"], { create: { files: { "web/index.html": "x" }, out: "No space left.", exit: 1 } }) })).toEqual({ failed: "No space left." });
    expect(existsSync(path.join(dir, "web"))).toBe(false);
  });
});

describe("a whole request for an app in Flutter", () => {
  const RINA = { person: "Rina", role: "Owner" as const }, APP = Object.fromEntries(Object.entries(FLUTTER).filter(([f]) => !f.startsWith("android/")));
  const PUBSPEC = "name: jobs\nenvironment:\n  sdk: ^3.14.0\ndependencies:\n  flutter:\n    sdk: flutter\n", LOCK = "packages: {}\n", R9 = "test/acceptance/run_9_accept_test.dart";
  const request = async (name: string, programs: string[], says: Parameters<typeof stand>[2]) => {
    const dir = await project(name, { ...APP, "pubspec.yaml": PUBSPEC }), stub = stubAgents(), prompts: string[] = [], diffs: string[] = [];
    const engine = new Engine({ dir, home: `${dir}-home`, tools: stand(dir, programs, says), agents: { ...stub,
      planner: async (i) => { const out = await stub.planner(i); put(i.dir, { [R9]: "void main() { test('nine',  () {}); }\n" }); return out; },
      builder: async (i) => { prompts.push(taskPrompt("builder", i, { builderPaths: [], lockedPaths: LOCKED })); const out = await stub.builder(i); put(i.dir, { "lib/main.dart": "void main()  {}\n// new\n", "pubspec.yaml": `${PUBSPEC}  bloc: ^9.0.0\n` }); return out; },
      qa: (i) => { diffs.push(i.diff ?? ""); return stub.qa(i); } } });
    put(dir, { ".aidlc/project.json": JSON.stringify({ ...JSON.parse(read(dir, ".aidlc/project.json")), builderPaths: ["src/", "test/", "lib/", "pubspec.yaml", "android/", "web/"] }) });
    await git(dir, "add", "-A"); await git(dir, "commit", "-q", "-m", "settings");
    const { id } = await engine.submit(RINA, "Add a farewell message", "Users get a farewell message with their name when they leave.");
    const g1 = await engine.advance(id);
    await engine.decideG1(id, RINA, "approve", "", g1.baselineVersion!);
    const run = await engine.advance(id), events = (await engine.since(id, {})).events, show = async (f: string) => (await git(dir, "show", `aidlc/run-${id}:${f}`)).out;
    return { engine, id, dir, run, prompts, diffs, show, told: events.filter((e) => e.title === "App for phones").map((e) => e.text), titles: events.filter((e) => e.actor === "CI").map((e) => e.title) };
  };
  const SAYS = { create: { files: CREATED }, get: { files: { "pubspec.lock": LOCK } }, test: { out: machine([...GOOD, [R9, "nine"]]) }, ...DART };
  test("its folders first, its code in format and its lock file kept; QA reads the app's code, not Flutter's", async () => {
    const r = await request("shape-run", ["flutter", "dart"], SAYS);
    expect([r.run.stage, r.run.untried]).toEqual(["verified", undefined]);
    expect(r.told).toEqual(["Flutter made the folders of the app: 3 files. Its id is com.example.jobs; whoever puts it in a store picks another one first."]);
    expect([await r.show("lib/main.dart"), await r.show("pubspec.lock"), r.titles.includes("Ran dart format")]).toEqual(["void main() {}\n// new\n", LOCK, true]);
    // A locked test is put in format before a person approves it: after that nobody may.
    expect((await git(r.dir, "log", "--format=%s", `aidlc/run-${r.id}`, "--", R9)).out.trim()).toBe("aidlc run 1: Waiting for G1");
    expect(await r.show(R9)).toBe("void main() { test('nine', () {}); }\n");
    expect([r.diffs[0]!.startsWith("[left out: 3 files that flutter create made and nobody changed]\n"), r.diffs[0]!.includes("android/"), r.diffs[0]!.includes("lib/main.dart")]).toEqual([true, false, true]);
    expect(r.prompts[0]).not.toContain("Flutter is not on this computer");
    expect(readText(r.told[0]!).filter((p) => typeof p === "string" && p.trim())).toEqual([]);
  });
  test("without Flutter it goes on, told once, and the agent knows not to write them; checked again with it, they are made", async () => {
    const r = await request("shape-run-none", [], {});
    expect([r.run.stage, r.run.untried?.missing, r.told.length, r.prompts[0]!.includes("Do not write them yourself")]).toEqual(["verified", ["Flutter"], 1, true]);
    expect(readText(r.told[0]!).filter((p) => typeof p === "string" && p.trim())).toEqual([]);
    stand(r.dir, ["flutter", "dart"], SAYS);
    await r.engine.checkAgain(r.id, RINA, "");
    const done = await r.engine.advance(r.id);
    expect([done.stage, done.untried, r.prompts.length, await r.show("android/app/build.gradle.kts")]).toEqual(["verified", undefined, 2, "x\n"]);
  });
  test("a Flutter that cannot make them stops the request before an agent is called for it", async () => {
    const r = await request("shape-run-bad", ["flutter"], { create: { out: "Unable to write.", exit: 1 } });
    expect([r.run.stage, r.prompts.length, r.run.log.at(-1)!.text.includes("Flutter could not make the folders of the app: Unable to write.")]).toEqual(["parked", 0, true]);
  });
});
