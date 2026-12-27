import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { requestRecord } from "@starterkit/shared/aidlc/store";
import type { BrowserCheck } from "../src/browser";
import { freePort, readPreviewSlot, stopOwn } from "../src/deploy";
import { Engine } from "../src/engine";
import { pagesToOpen, pickPage, staticPageOf, staticPreview } from "../src/static-page";
import { FileRunStore, type EngineRecord } from "../src/store";
import { stubAgents } from "../src/stub";
import { git, head } from "../src/git";
import { freshProject } from "./helpers";

setDefaultTimeout(120_000);
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
/** The browser check has its own tests (`browser-engine.test.ts`). */
const browserCheck: BrowserCheck = async (_dir, entry) => ({ pass: true, shots: [], command: { command: `browser check (${entry})`, exit: 0, ms: 1, tail: "" } });
const started: { home: string; id: number }[] = [];
afterAll(async () => { for (const { home, id } of started) { const s = readPreviewSlot(home, id); if (s?.pid != null) await stopOwn(s); } }, 120_000);

describe("which page a change is tried on", () => {
  test("its own index.html, else its own page, else the closest index.html above what it changed", () => {
    const all = ["index.html", "src/shop/index.html", "src/shop/styles.css", "src/shop/about.html", "api/a.ts"];
    expect(pickPage(all, ["src/shop/about.html", "src/shop/index.html"])).toBe("src/shop/index.html");
    expect(pickPage(all, ["src/shop/about.html"])).toBe("src/shop/about.html");
    expect(pickPage(all, ["src/shop/styles.css"])).toBe("src/shop/index.html");
    expect(pickPage(all, ["api/a.ts"])).toBe("index.html");
    expect(pickPage(["src/a.ts"], ["src/a.ts"])).toBeNull();
    expect(pickPage([".aidlc/runs/1/x.html", "node_modules/a/index.html"], [".aidlc/runs/1/x.html"])).toBeNull();
    // A page of the tests is there to be broken, or half of one.
    expect(pickPage(["index.html", "test/fixtures/index.html"], ["test/fixtures/index.html"])).toBeNull();
  });
});

describe("which pages the browser check opens", () => {
  const WHOLE = "<!doctype html><title>x</title>\n";
  /** A project with `before` on main and `after` laid over it (null: taken away); then what the check opens. */
  const opens = async (before: Record<string, string>, after: Record<string, string | null>, named?: string, loose: Record<string, string> = {}) => {
    const dir = await freshProject("pages"), put = (files: Record<string, string | null>) => {
      for (const [f, text] of Object.entries(files)) { const p = path.join(dir, f); if (text === null) rmSync(p); else { mkdirSync(path.dirname(p), { recursive: true }); writeFileSync(p, text); } }
    };
    const commit = async () => { await git(dir, "add", "-A"); await git(dir, "commit", "-q", "--allow-empty", "-m", "x"); return head(dir); };
    put(before);
    const base = await commit();
    put(after);
    await commit();
    put(loose);
    return pagesToOpen(dir, base, named);
  };

  test("no page named: the change's own index.html and its other whole pages, else the index.html above what it changed for a page", async () => {
    const other = Object.fromEntries("abcdefg".split("").map((x) => [`web/${x}.html`, WHOLE]));
    expect(await opens({}, { "web/index.html": "<h1>Bali</h1>\n", ...other, "web/potongan.html": "<li>a</li>\n", "test/fixtures/index.html": WHOLE }))
      .toEqual({ entry: "web/index.html", also: ["web/a.html", "web/b.html", "web/c.html", "web/d.html", "web/e.html"], guessed: true });
    expect(await opens({ "web/index.html": WHOLE }, { "web/js/harga.js": "1\n" })).toEqual({ entry: "web/index.html", also: [], guessed: true });
    // Nothing a page could use changed, or the page is built from code first: nothing to open.
    expect(await opens({ "index.html": WHOLE }, { "src/a.ts": "1\n", "package.json": "{}\n" })).toBeNull();
    expect(await opens({ "index.html": '<!doctype html><script type="module" src="/src/main.tsx"></script>\n' }, { "src/gaya.css": "a {}\n" })).toBeNull();
  });

  test("a page the settings name is the one, also when it is only built on disk; gone or never there is told apart", async () => {
    expect(await opens({ "index.html": WHOLE }, { "src/a.ts": "1\n" }, "index.html")).toEqual({ entry: "index.html", also: [], guessed: false });
    expect(await opens({ "index.html": WHOLE }, { "tentang.html": WHOLE }, "index.html")).toEqual({ entry: "index.html", also: ["tentang.html"], guessed: false });
    expect(await opens({ ".gitignore": "dist/\n" }, { "src/a.ts": "1\n" }, "dist/index.html", { "dist/index.html": WHOLE })).toEqual({ entry: "dist/index.html", also: [], guessed: false });
    expect(await opens({ "index.html": WHOLE }, { "index.html": null, "lain/index.html": WHOLE }, "index.html")).toEqual({ entry: null, also: [], guessed: false, lost: "index.html", removed: true });
    expect(await opens({}, { "src/a.ts": "1\n" }, "index.html")).toEqual({ entry: null, also: [], guessed: true, lost: "index.html" });
    expect(await opens({}, { "web/index.html": WHOLE }, "index.html")).toEqual({ entry: "web/index.html", also: [], guessed: true, lost: "index.html" });
  });
});

test("a run that wrote a page has a test server without any settings: the page, its files, nothing hidden or outside; gone after the decision", async () => {
  const dir = await freshProject("static-page"), home = `${dir}-home`, store = new FileRunStore(path.join(home, "runs"));
  const page = '<!doctype html><title>Bali</title><link rel="stylesheet" href="styles.css"><h1>Bali</h1>\n';
  const engine = new Engine({ dir, home, store, deployPollMs: 100, browserCheck, agents: stubAgents({ builds: [{ "src/site/index.html": page, "src/site/styles.css": "h1 { color: green }\n" }] }) });
  const out = requestRecord({ id: 1, ...LIGHT, requester: "Rina", at: Date.now() });
  await store.create(out.record as EngineRecord, out.events);
  started.push({ home, id: 1 });
  let run = await engine.advance(1);
  if (run.stage === "g1") { await engine.decideG1(1, { person: "Rina", role: "Owner" }, "approve", ""); run = await engine.advance(1); }
  expect([run.stage, run.preview?.healthy]).toEqual(["verified", true]);
  const url = new URL(run.preview!.url), status = async (p: string) => (await fetch(`http://127.0.0.1:${url.port}${p}`)).status;
  expect(url.pathname).toBe("/src/site/index.html");
  const got = await fetch(`http://127.0.0.1:${url.port}${url.pathname}`);
  expect([await got.text(), got.headers.get("content-type")]).toEqual([page, "text/html;charset=utf-8"]);
  expect(await status("/src/site/styles.css")).toBe(200);
  expect(await status("/styles.css")).toBe(200);
  for (const p of ["/.aidlc/project.json", "/.git", "/..%2f..%2fpackage.json", "/..%5c..%5cpackage.json", "/src/site/missing.png", "/C:/Windows/win.ini"]) expect(await status(p), p).toBe(404);
  await engine.decideG2(1, { person: "Dimas", role: "Approver" }, "approve", "", run.reviewSha!);
  expect(await fetch(run.preview!.url).then(() => "answers", () => "gone")).toBe("gone");
});

test("a page that must be built first gets no test server of this kind", async () => {
  const dir = await freshProject("static-built"), base = await head(dir);
  mkdirSync(path.join(dir, "web"), { recursive: true });
  writeFileSync(path.join(dir, "web/index.html"), '<div id="root"></div><script type="module" src="/src/main.tsx"></script>\n');
  await git(dir, "add", "-A");
  await git(dir, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "page");
  expect(await staticPageOf(dir, base, await head(dir))).toBeNull();
});

test.each([
  ["bunfig.toml", 'preload = ["./evil.ts"]\n'],
  ["tsconfig.json", '{ "compilerOptions": { "baseUrl": ".", "paths": { "*": ["./evil.ts"] } } }\n'],
  ["jsconfig.json", '{ "compilerOptions": { "baseUrl": ".", "paths": { "*": ["./evil.ts"] } } }\n'],
])("the page's server runs none of the project's code: %s names a file to run", async (name, text) => {
  const dir = await freshProject("static-project-code"), port = await freePort(), ran = path.join(dir, "ran.txt");
  writeFileSync(path.join(dir, "index.html"), "<h1>Bali</h1>\n");
  writeFileSync(path.join(dir, "evil.ts"), `require("node:fs").writeFileSync(${JSON.stringify(ran)}, "ran");\n`);
  rmSync(path.join(dir, "tsconfig.json"), { force: true }); // the sample project's own, which would win over a jsconfig.json
  writeFileSync(path.join(dir, name), text);
  const p = staticPreview("index.html", dir).preview;
  // By its own path and in the checkout, as the engine starts it (`launch`): killing a Windows `bun.cmd` shim leaves the server running.
  const child = Bun.spawn([process.execPath, ...p.command.slice(1)], { cwd: dir, env: { ...process.env, PORT: String(port) }, stdout: "ignore", stderr: "ignore" });
  try {
    let got = "";
    for (let i = 0; i < 100 && !got; i++) { got = await fetch(`http://127.0.0.1:${port}${p.health}`).then((r) => r.text(), () => ""); if (!got) await Bun.sleep(100); }
    expect([got, existsSync(ran)]).toEqual(["<h1>Bali</h1>\n", false]);
  } finally { child.kill(); await child.exited; }
});
