import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readText } from "@starterkit/shared/aidlc/event-texts";
import { parseTitle } from "@starterkit/shared/aidlc/event-titles";
import type { Viewer } from "@starterkit/shared/aidlc/run";
import type { AgentInput } from "../src/agents";
import { BROWSER_TOOL } from "../src/browser";
import { Engine } from "../src/engine";
import { git, head } from "../src/git";
import { dockerState, isPhoneApp, opensAsPhone, phoneCheck, phoneKind, phoneTools, plansPhoneKind } from "../src/phone-app";
import { taskPrompt } from "../src/prompts";
import { placeStructure } from "../src/structure";
import { stubAgents } from "../src/stub";
import { freshProject, stopServers } from "./helpers";

/** PRD 19.5: an app for phones, from its plan to its look in a browser. No Expo, no Docker and no Android tools take part here. */
setDefaultTimeout(300_000);
afterAll(stopServers);
const RINA: Viewer = { person: "Rina", role: "Owner" }, RUN = ".aidlc/runs/1/", EXPO = JSON.stringify({ name: "app", dependencies: { expo: "58.1.5", "react-native": "0.88.2" } });
const put = (dir: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); }
};
const save = async (dir: string, files: Record<string, string>) => { put(dir, files); await git(dir, "add", "-A"); await git(dir, "commit", "-q", "-m", "x"); return head(dir); };
const settings = (dir: string, deploy: unknown) => ({ ".aidlc/project.json": JSON.stringify({ ...(JSON.parse(readFileSync(path.join(dir, ".aidlc/project.json"), "utf8")) as object), deploy }) });

describe("what a project is", () => {
  test("by its packages, or by the plan of its first request", async () => {
    const dir = await freshProject("phone-is"), base = await head(dir);
    expect(await isPhoneApp(dir, base)).toBe(false);
    expect(await isPhoneApp(dir, await save(dir, { "package.json": EXPO }))).toBe(true);
    expect(await isPhoneApp(dir, await save(dir, { "package.json": "{ not json" }))).toBe(false);
    const layout = "| Where | What |\n| --- | --- |\n| `src/app/` | The booths of the Surabaya Job Expo |";
    expect([null, "Standard: web", "Standard: mobile", layout, `Kind: mobile\n\n${layout}`, `- Kind: website\n\n${layout}`, `Kind: flutter\n\n${layout}`, `Kind: Kotlin\n\n${layout}`].map(plansPhoneKind)).toEqual([null, false, "mobile", null, "mobile", false, "flutter", "kotlin"]);
  });
  const PUBSPEC = "name: jobs\n\ndependencies:\n  # what it is made with\n  intl: ^0.20.0\n\n  flutter:\n    sdk: flutter\ndev_dependencies:\n  flutter_test:\n    sdk: flutter\n";
  const GRADLE = 'plugins {\n    id("com.android.application")\n}\n', KT = { "app/src/main/kotlin/MainActivity.kt": "class MainActivity\n" };
  /** Each in a repository of its own, by what its files say. */
  const kindOf = async (files: Record<string, string>) => { const dir = await freshProject("phone-kind"); return phoneKind(dir, await save(dir, files)); };
  test("Flutter and Kotlin are told apart, though both hold an Android build", async () => {
    expect(await kindOf({ "pubspec.yaml": PUBSPEC, "lib/main.dart": "void main() {}\n", "android/app/build.gradle.kts": GRADLE, "android/app/src/main/kotlin/MainActivity.kt": "class MainActivity\n" })).toBe("flutter");
    expect(await kindOf({ "package.json": "{}", "apps/phone/pubspec.yaml": PUBSPEC.replaceAll("\n", "\r\n"), "apps/phone/lib/main.dart": "void main() {}\n" })).toBe("flutter");
    expect(await kindOf({ "app/build.gradle.kts": GRADLE, ...KT })).toBe("kotlin");
    expect(await kindOf({ "app/build.gradle.kts": "plugins { alias(libs.plugins.android.application) }\n", "gradle/libs.versions.toml": '[plugins]\nandroid-application = { id = "com.android.application", version = "9.0.0" }\n', ...KT })).toBe("kotlin");
  });
  test("what only looks like one is none, as before: a package, a tool that keeps an Android folder, a library, a website beside it", async () => {
    const android = { "android/app/build.gradle": "apply plugin: 'com.android.application'\n", "android/app/src/main/java/MainActivity.kt": "class MainActivity\n" };
    expect(await kindOf({ "pubspec.yaml": PUBSPEC, "lib/jobs.dart": "class Job {}\n", "example/pubspec.yaml": PUBSPEC, "example/lib/main.dart": "void main() {}\n" })).toBeNull();
    expect(await kindOf({ "pubspec.yaml": PUBSPEC.replace("  flutter:\n    sdk: flutter\n", ""), "lib/main.dart": "void main() {}\n" })).toBeNull();
    expect(await kindOf({ "package.json": JSON.stringify({ dependencies: { "react-native": "0.88.2" } }), ...android })).toBeNull();
    expect(await kindOf({ "package.json": JSON.stringify({ dependencies: { "@capacitor/core": "8.0.0" } }), ...android })).toBeNull();
    expect(await kindOf({ "app/build.gradle.kts": GRADLE.replace("application", "library"), ...KT })).toBeNull();
    expect(await kindOf({ "app/build.gradle.kts": `// ${GRADLE.replaceAll("\n", " ")}\n`, ...KT })).toBeNull();
    expect(await kindOf({ "app/build.gradle.kts": GRADLE, "app/src/main/java/MainActivity.java": "class MainActivity {}\n" })).toBeNull();
    expect(await kindOf({ "app/build.gradle.kts": GRADLE, ...KT, "site/package.json": JSON.stringify({ dependencies: { next: "16.0.0" } }) })).toBeNull();
    expect(await kindOf({ "package.json": EXPO, ...android })).toBe("mobile");
  });
  test("also one in a folder, but not beside a website; what it is tried on may show it all the same", async () => {
    const dir = await freshProject("phone-mono"), web = JSON.stringify({ dependencies: { next: "16.0.0" } });
    const alone = await save(dir, { "package.json": '{ "workspaces": ["apps/*"] }', "apps/mobile/package.json": EXPO });
    expect(await isPhoneApp(dir, alone)).toBe(true);
    const both = await save(dir, { "apps/web/package.json": web });
    expect([await isPhoneApp(dir, both), await opensAsPhone(dir, both)]).toEqual([false, false]);
    const shown = await save(dir, { ...settings(dir, { preview: { command: ["bun", "scripts/preview.ts"], health: "/health" } }), "scripts/preview.ts": 'const FRAME = "/phone-frame";' });
    expect([await isPhoneApp(dir, shown), await opensAsPhone(dir, shown)]).toEqual([false, true]);
    expect(await isPhoneApp(dir, await save(dir, { "package.json": web, "apps/web/package.json": "{}" }))).toBe(false);
  });
  test("Docker is only asked for its version", async () => {
    const said: string[][] = [], as = (exit: number, out: string) => dockerState(async (cmd) => { said.push(cmd); return { exit, out, ms: 1 }; });
    expect([await as(0, "29.1.0\n"), await as(1, "error during connect: is the docker daemon running?"), await as(0, "")]).toEqual(["running", "stopped", "stopped"]);
    expect(await dockerState(async () => { throw new Error("ENOENT"); })).toBe("missing");
    expect(new Set(said.map((c) => c.join(" ")))).toEqual(new Set(["docker version --format {{.Server.Version}}"]));
  });
});

describe("the checks", () => {
  test("a new one without a preview goes back; one that was there before is only told", async () => {
    const dir = await freshProject("phone-check"), base = await head(dir), first = await save(dir, { "package.json": EXPO });
    expect(await phoneCheck(dir, base, base)).toBeNull();
    // No browser opens an app in Kotlin; one in Flutter needs its preview as one in Expo does.
    const fl = await freshProject("phone-check-flutter"), was = await head(fl);
    expect((await phoneCheck(fl, was, await save(fl, { "pubspec.yaml": "name: a\ndependencies:\n  flutter:\n    sdk: flutter\n", "lib/main.dart": "void main() {}\n" })))!.exit).toBe(1);
    const other = await freshProject("phone-check-kotlin"), start = await head(other);
    expect(await phoneCheck(other, start, await save(other, { "app/build.gradle.kts": 'plugins { id("com.android.application") }\n', "app/src/main/kotlin/MainActivity.kt": "class MainActivity\n" }))).toBeNull();
    const no = await phoneCheck(dir, base, first);
    expect([no!.exit, no!.tail.includes("PROBLEM `.aidlc/project.json` has no valid `deploy.preview`")]).toEqual([1, true]);
    const old = await phoneCheck(dir, first, await save(dir, { "README.md": "x" }));
    expect([old!.exit, old!.tail.includes("PROBLEM")]).toEqual([0, false]);
    const good = await phoneCheck(dir, base, await save(dir, settings(dir, { preview: { command: ["bun", "scripts/preview.ts"], health: "/health" }, healthTimeoutSec: 600 })));
    expect([good!.exit, good!.tail.startsWith("NOTE Only the web version")]).toEqual([0, true]);
  });
  test("the browser opens it at phone size only, and a state that fails there is a problem", async () => {
    const dir = await freshProject("phone-browser"), out = `${dir}-shots`;
    put(dir, { "index.html": '<!doctype html><html lang="en"><head><title>x</title><meta name="viewport" content="width=device-width"></head><body><p id="w"></p><script>document.getElementById("w").textContent = "Width " + innerWidth;</script></body></html>' });
    const run = async (see: string) => {
      put(dir, { "with.json": JSON.stringify({ phone: true, screens: [{ name: "Home", steps: [], see: [see] }] }) });
      const p = Bun.spawn([process.execPath, BROWSER_TOOL, "--dir", dir, "--entry", "index.html", "--out", out, "--with", path.join(dir, "with.json")], { stdout: "pipe", stderr: "pipe", windowsHide: true });
      const text = await new Response(p.stdout).text();
      return { exit: await p.exited, text, shots: (JSON.parse(text.trim().split("\n").at(-1)!) as { shots: string[] }).shots.map((f) => path.basename(f)) };
    };
    const ok = await run("Width 390");
    expect([ok.exit, ok.shots]).toEqual([0, ["home-phone-light.png", "home-phone-dark.png", "screen-1-home-phone-light.png", "screen-1-home-phone-dark.png"]]);
    expect(ok.text).toContain("at phone 390px, light and dark: 4 screenshots.");
    const bad = await run("Width 1440");
    expect([bad.exit, bad.text.includes("On a phone only")]).toEqual([1, false]);
  });
  test("a page of Flutter is looked at once it has drawn, and one that never draws is a problem", async () => {
    const dir = await freshProject("phone-flutter"), out = `${dir}-shots`, look = async (draw: string) => {
      put(dir, { "with.json": JSON.stringify({ phone: true, screens: [{ name: "Home", steps: [], see: ["Jobs near you"] }] }), "flutter_bootstrap.js": draw, "index.html": '<!doctype html><html lang="en"><head><title>x</title><meta name="viewport" content="width=device-width"></head><body><script src="flutter_bootstrap.js" async></script></body></html>' });
      const p = Bun.spawn([process.execPath, BROWSER_TOOL, "--dir", dir, "--entry", "index.html", "--out", out, "--with", path.join(dir, "with.json")], { stdout: "pipe", stderr: "pipe", windowsHide: true }), text = await new Response(p.stdout).text();
      return { exit: await p.exited, text };
    };
    const late = await look('setTimeout(() => { document.body.append("Jobs near you"); window.dispatchEvent(new Event("flutter-first-frame")); }, 2500);');
    expect([late.exit, late.text.includes("PROBLEM")]).toEqual([0, false]);
    const never = await look("1;");
    expect([never.exit, never.text.includes("The app drew nothing within 15 seconds")]).toEqual([1, true]);
  });
  test("what lies below the screen is in the picture, and what is too wide inside it is told", async () => {
    const dir = await freshProject("phone-inside"), out = `${dir}-shots`, look = async (wide: number) => {
      put(dir, { "with.json": '{ "phone": true }', "index.html": `<!doctype html><html lang="en"><head><title>x</title><meta name="viewport" content="width=device-width"></head><body style="margin:0;height:100vh;overflow:hidden"><div style="height:100%;overflow-x:hidden;overflow-y:auto"><p style="margin:0;height:2000px;width:${wide}px">Save</p></div></body></html>` });
      const p = Bun.spawn([process.execPath, BROWSER_TOOL, "--dir", dir, "--entry", "index.html", "--out", out, "--with", path.join(dir, "with.json")], { stdout: "pipe", stderr: "pipe", windowsHide: true }), text = await new Response(p.stdout).text();
      return { exit: await p.exited, text, tall: readFileSync(path.join(out, "home-phone-light.png")).readUInt32BE(20) };
    };
    expect(await look(300)).toMatchObject({ exit: 0, tall: 2000 });
    const wide = await look(900);
    expect([wide.exit, wide.text.includes("wider than the screen, so part of it cannot be seen")]).toEqual([1, true]);
  });
});

describe("a request for one", () => {
  const plan = async (name: string, structure: string | null, main: Record<string, string> = {}) => {
    const dir = await freshProject(name), stub = stubAgents();
    if (Object.keys(main).length) await save(dir, main);
    let asked = 0;
    const engine = new Engine({ dir, home: `${dir}-home`, docker: async () => { asked++; return "stopped"; }, agents: { ...stub, planner: async (i: AgentInput) => {
      const out = await stub.planner(i);
      if (structure !== null) put(i.dir, { [`${i.runDir}structure.md`]: structure });
      return out;
    } } });
    const { id } = await engine.submit(RINA, "Add a farewell message", "Users get a farewell message with their name when they leave.");
    const g1 = await engine.advance(id);
    return { asked, stage: g1.stage, told: (await engine.since(id, {})).events.filter((e) => e.title === "App for phones").map((e) => e.text) };
  };
  test("says before the plan is read what works here and what does not; any other request asks nothing", async () => {
    // The stub's files lie elsewhere than Expo's standard asks, so this plan brings a layout of its own.
    expect(await plan("phone-plan", "Kind: mobile\n\n| Where | What |\n| --- | --- |\n| `src/` | code |\n")).toEqual({ asked: 1, stage: "g1", told: phoneTools("stopped", true) });
    expect(await plan("phone-later", null, { "package.json": EXPO })).toMatchObject({ asked: 1, stage: "g1", told: phoneTools("stopped", false) });
    expect(await plan("phone-to-web", "Kind: website\n\n| Where | What |\n| --- | --- |\n| `src/` | code |\n", { "package.json": EXPO })).toMatchObject({ asked: 0, told: [] });
    expect(await plan("phone-none", null)).toEqual({ asked: 0, stage: "g1", told: [] });
  });
  test("its title and its sentences have words for people", () => {
    expect(parseTitle("App for phones")?.key).toBe("phoneApp");
    for (const d of ["running", "stopped", "missing"] as const) for (const opens of [true, false]) for (const line of phoneTools(d, opens)) expect(readText(line).filter((p) => typeof p === "string" && p.trim())).toEqual([]);
  });
  test("the agents are told: which of the two to choose, and to design and look at phone size", async () => {
    const dir = await freshProject("phone-told"), i = { dir, runDir: RUN, run: { roles: [], roster: [], log: [] }, findings: [], ci: null, attempt: 1 } as unknown as AgentInput;
    expect(await placeStructure("designer", i, [])).toBeNull();
    await git(dir, "rm", "-q", "-r", "src", "test/greet.test.ts");
    expect(await placeStructure("planner", i, ["test/acceptance/"])).toContain("A website people can put on the home screen of their phone");
    expect(await placeStructure("planner", { ...i, run: { ...i.run, buildWith: "mobile" } }, ["test/acceptance/"])).toContain("has a task for \"deploy.preview\"");
    put(dir, { [`${RUN}structure.md`]: "Standard: mobile\n" });
    expect(await placeStructure("designer", i, [])).toContain("390 px wide");
    const qa = (shots: string[]) => taskPrompt("qa", { ...i, run: { ...i.run, id: 1, title: "x", text: "x", requester: "Rina" } } as AgentInput, { builderPaths: ["src/"], lockedPaths: [] }, false, shots);
    expect(qa(["a/home-phone-light.png"])).toContain("phone light and phone dark of every page");
    expect(qa(["a/home-desktop-light.png"])).toContain("desktop light and phone dark of every page");
  });
});
