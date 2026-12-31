import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { newRun, type Viewer } from "@starterkit/shared/aidlc/run";
import type { AgentInput } from "../src/agents";
import { BROWSER_TOOL, type BrowserCheck } from "../src/browser";
import { claudeAgents, type Runner } from "../src/claude";
import { Engine } from "../src/engine";
import { git } from "../src/git";
import { sh } from "../src/proc";
import { readProject } from "../src/project";
import { stubAgents } from "../src/stub";
import { freshProject, SCRATCH, track } from "./helpers";

setDefaultTimeout(300_000);

const RINA: Viewer = { person: "Rina", role: "Owner" };
const DIMAS: Viewer = { person: "Dimas", role: "Approver" };

/** Names the page for the browser check in the fixture's settings on main, as a project owner would, beside the page. */
async function withBrowser(dir: string, entry = "index.html") {
  writeFileSync(path.join(dir, "index.html"), "<!doctype html><title>x</title><h1>Halo</h1>\n");
  const file = path.join(dir, ".aidlc/project.json");
  const cfg = JSON.parse(readFileSync(file, "utf8"));
  writeFileSync(file, JSON.stringify({ ...cfg, browser: { entry } }, null, 2));
  await git(dir, "add", "-A");
  await git(dir, "commit", "-q", "-m", "browser check on");
}

describe("browser check settings", () => {
  test("browser.entry is read from .aidlc/project.json", async () => {
    const dir = await freshProject("browser-cfg");
    expect((await readProject(dir)).browser).toBeUndefined();
    await withBrowser(dir, "index.html");
    expect((await readProject(dir)).browser).toEqual({ entry: "index.html" });
  });
  test("an entry outside the project is refused", async () => {
    const dir = await freshProject("browser-cfg-out");
    await withBrowser(dir, "../elsewhere/index.html");
    await expect(readProject(dir)).rejects.toThrow(/inside the project/);
  });
});

describe("browser check in the engine (fake check, stub agents)", () => {
  test("a red browser check is a red CI round with its report; the Software Engineer retries with the screenshots; QA gets them too", async () => {
    const dir = await freshProject("browser-engine");
    await withBrowser(dir);
    const results = [false, true];
    const calls: string[] = [];
    const check: BrowserCheck = async (d, entry, out) => {
      calls.push(`${path.resolve(d) === path.resolve(dir)} ${entry} ${out}`);
      mkdirSync(out, { recursive: true });
      writeFileSync(path.join(out, "home-desktop-light.png"), "png");
      const pass = results.shift() ?? true;
      return { pass, shots: [path.join(out, "home-desktop-light.png")], command: { command: "browser check (index.html)", exit: pass ? 0 : 1, ms: 5, tail: pass ? "No problem found on screen." : 'PROBLEM The word "null" shows on screen' } };
    };
    const stub = stubAgents();
    let seenByBuilder: string[] = [];
    let seenByQa: string[] | undefined;
    const builderShots: (string[] | undefined)[] = [];
    const agents = {
      ...stub,
      builder: (i: AgentInput) => { builderShots.push(i.screens); if (i.ci && !i.ci.pass) seenByBuilder = i.ci.commands.map((c) => c.tail); return stub.builder(i); },
      qa: (i: AgentInput) => { seenByQa = i.screens; return stub.qa(i); },
    };
    const home = `${dir}-home`;
    const engine = new Engine({ dir, home, agents, browserCheck: check, now: () => 1_800_000_000_000 });
    const r0 = await engine.submit(RINA, "Fix typo in the greeting label", "The greeting label has a typo that users notice.");
    let r = await engine.advance(r0.id);
    for (let i = 0; i < 20 && !["merged", "parked", "rejected"].includes(r.stage); i++) {
      if (r.stage === "g1") r = await engine.decideG1(r0.id, RINA, "approve", "");
      else if (r.stage === "verified") r = await engine.decideG2(r0.id, DIMAS, "approve", "Evidence read");
      r = await engine.advance(r0.id);
    }
    expect(r.stage).toBe("merged");
    expect(calls.length).toBe(2);
    expect(calls[0]).toContain(`true index.html ${path.join(home, "runs", "1", "screens")}`);
    expect(seenByBuilder.join("\n")).toContain('The word "null" shows on screen');
    expect(builderShots).toEqual([undefined, [path.join(home, "runs", "1", "screens", "home-desktop-light.png")]]);
    expect(seenByQa).toEqual([path.join(home, "runs", "1", "screens", "home-desktop-light.png")]);
    const events = readFileSync(path.join(home, "runs", "1", "events.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { actor: string; title: string });
    expect(events.filter((e) => e.actor === "CI" && e.title === "Ran browser check (index.html)").length).toBe(2);
    // The screenshots stay in the engine's home, never in the project's history.
    expect((await git(dir, "log", "main", "--name-only", "--format=")).out).not.toContain(".png");
  });

  test("a change without a page in a project that names none never runs the check", async () => {
    const dir = await freshProject("browser-off");
    let called = false;
    const engine = new Engine({ dir, home: `${dir}-home`, agents: stubAgents(), browserCheck: async () => { called = true; throw new Error("not expected"); }, now: () => 1_800_000_000_000 });
    const r0 = await engine.submit(RINA, "Fix typo in the greeting label", "The greeting label has a typo that users notice.");
    let r = await engine.advance(r0.id);
    for (let i = 0; i < 10 && r.stage !== "verified"; i++) r = await engine.advance(r0.id);
    expect(r.stage).toBe("verified");
    expect(called).toBe(false);
  });
});

describe("QA's screenshots in the Claude Code adapter (fake runner, no CLI call)", () => {
  test("copied into the run folder for the call, named in the prompt, gone after it", async () => {
    const dir = track(path.join(SCRATCH, `browser-shots-${process.pid}`));
    const outside = track(path.join(SCRATCH, `browser-shots-home-${process.pid}`));
    mkdirSync(path.join(dir, ".aidlc/runs/7"), { recursive: true });
    mkdirSync(outside, { recursive: true });
    const shot = path.join(outside, "menu-phone-dark.png");
    writeFileSync(shot, "png");
    let during: string[] = [], prompt = "";
    const runner: Runner = async (args) => {
      during = readdirSync(path.join(dir, ".aidlc/runs/7/screens"));
      prompt = args[args.indexOf("-p") + 1]!;
      return { exit: 0, out: JSON.stringify({ result: "", total_cost_usd: 0, duration_ms: 1, structured_output: { verdict: "PASS", findings: [] } }), ms: 1 };
    };
    const run = newRun({ id: 7, title: "Add a page", text: "A page.", requester: "Rina", at: 0 });
    await claudeAgents({ runner, model: "sonnet", version: "x" }).qa({ run, dir, runDir: ".aidlc/runs/7/", attempt: 1, findings: [], ci: null, screens: [shot] });
    expect(during).toEqual(["menu-phone-dark.png"]);
    expect(prompt).toContain("- .aidlc/runs/7/screens/menu-phone-dark.png");
    expect(prompt).toContain("Open these with Read");
    expect(existsSync(path.join(dir, ".aidlc/runs/7/screens"))).toBe(false);
  });
});

/** The real tool on a real page needs Playwright's Chromium on this machine; without it the case is skipped, not failed. */
const browsers = [process.env.PLAYWRIGHT_BROWSERS_PATH, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "ms-playwright"), path.join(homedir(), ".cache/ms-playwright"), path.join(homedir(), "Library/Caches/ms-playwright")]
  .filter((d): d is string => !!d && existsSync(d));
const hasChromium = browsers.some((d) => readdirSync(d).some((f) => f.startsWith("chromium")));

describe.skipIf(!hasChromium)("the browser check tool on a real page (headless Chromium, no network)", () => {
  const page = (dir: string, script: string) => {
    mkdirSync(path.join(dir, "src"), { recursive: true });
    writeFileSync(path.join(dir, "index.html"), `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><script type="module" src="src/app.js"></script></head><body><nav><a href="#/a">A</a> <a href="#/b">B</a></nav><main id="app"></main></body></html>`);
    writeFileSync(path.join(dir, "src/app.js"), script);
  };
  const run = (dir: string) => sh([process.execPath, BROWSER_TOOL, "--dir", dir, "--entry", "index.html", "--out", path.join(dir, "..", `${path.basename(dir)}-shots`)], dir, 120_000);

  test("a missing value printed as \"null\" on one page fails, names the page, and screenshots every page at every size", async () => {
    const dir = track(path.join(SCRATCH, `browser-tool-null-${process.pid}`));
    page(dir, `const app = document.getElementById("app");
      const show = () => { app.replaceChildren(); app.append(location.hash === "#/b" ? null : "Page A", "."); };
      addEventListener("hashchange", show); show();`);
    const r = await run(dir);
    expect(r.exit).toBe(1);
    expect(r.out).toContain('PROBLEM The word "null" shows on screen, in the line "null."');
    expect(r.out).toContain("Seen on #/b (every size and theme)");
    expect(r.out).toContain("Opened 3 page(s) (index.html, #/a, #/b)");
    expect(readdirSync(path.join(dir, "..", `${path.basename(dir)}-shots`)).length).toBe(12);
    track(path.join(dir, "..", `${path.basename(dir)}-shots`));
  });

  test("a clean page passes; a script error and a page wider than a phone fail", async () => {
    const ok = track(path.join(SCRATCH, `browser-tool-ok-${process.pid}`));
    page(ok, `document.getElementById("app").textContent = "Hello";`);
    const good = await run(ok);
    track(path.join(ok, "..", `${path.basename(ok)}-shots`));
    expect(good.out).toContain("No problem found on screen.");
    expect(good.exit).toBe(0);

    const bad = track(path.join(SCRATCH, `browser-tool-bad-${process.pid}`));
    page(bad, `document.getElementById("app").style.width = "900px"; document.getElementById("app").textContent = "Wide"; undefinedFunction();`);
    const r = await run(bad);
    track(path.join(bad, "..", `${path.basename(bad)}-shots`));
    expect(r.exit).toBe(1);
    expect(r.out).toContain("PROBLEM Script error: undefinedFunction is not defined");
    expect(r.out).toMatch(/PROBLEM The page is wider than the screen: the whole page scrolls sideways\. Seen on index\.html, #\/a, #\/b \(phone 390px, light, \d+px too wide; phone 390px, dark, \d+px too wide\)/);
  });
});
