import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import type { Viewer } from "@starterkit/shared/aidlc/run";
import type { AgentInput } from "../src/agents";
import { realBrowserCheck, screensDir, type BrowserCheck, type BrowserRun } from "../src/browser";
import { readPreviewSlot } from "../src/deploy";
import { Engine } from "../src/engine";
import { git, head } from "../src/git";
import { screensOf } from "../src/screens";
import { opened, takeScreens } from "../src/screens-now";
import { onServer, openOnServer, serverSettings } from "../src/server-pages";
import { stubAgents, type StubScript } from "../src/stub";
import type { With } from "../tools/browser-check";
import { freshProject, stopServers } from "./helpers";

/** PRD 19.1 Q-3: a project with a server of its own is opened there, filled with example data, also behind its sign-in. */
setDefaultTimeout(180_000);
afterAll(stopServers, 120_000);
const browsers = [process.env.PLAYWRIGHT_BROWSERS_PATH, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "ms-playwright"), path.join(homedir(), ".cache/ms-playwright"), path.join(homedir(), "Library/Caches/ms-playwright")]
  .filter((d): d is string => !!d && existsSync(d));
const hasChromium = browsers.some((d) => readdirSync(d).some((f) => f.startsWith("chromium")));
const RINA: Viewer = { person: "Rina", role: "Owner" };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
const FULL = { title: "Add a farewell message", text: "Users get a farewell message with their name when they leave." };

/** An app with a sign-in and a list, which fills itself with example data only when it runs for a request (AIDLC_RUN_ID). */
const APP = (list = "jobs.map((j) => `<li>${j}</li>`).join('')", more = "") => `
const jobs = process.env.AIDLC_RUN_ID ? ["Servis Avanza", "Ganti oli Beat"] : [];
const page = (b) => new Response('<!doctype html><meta name="viewport" content="width=device-width"><title>Bengkel</title>' + b, { headers: { "content-type": "text/html" } });
Bun.serve({ hostname: process.env.HOST, port: Number(process.env.PORT), async fetch(req) {
  const at = new URL(req.url).pathname, on = /user=rina/.test(req.headers.get("cookie") ?? "");
  if (at === "/health") return new Response("ok");
  if (at === "/") return page('<h1>Bengkel</h1><a href="/jobs">Pekerjaan</a> <a href="/about">Tentang</a>');
  if (at === "/about") return page("<h1>Tentang</h1>");
  if (at === "/login" && req.method === "POST") { const f = await req.formData(); const ok = f.get("u") === "rina" && f.get("p") === "contoh"; return new Response(null, { status: 303, headers: { location: ok ? "/jobs" : "/login", ...(ok ? { "set-cookie": "user=rina; Path=/" } : {}) } }); }
  if (at === "/login") return page('<h1>Masuk</h1><form method="post"><label>Nama <input name="u"></label><label>Sandi <input name="p" type="password"></label><button>Masuk</button></form>');
  ${more}
  if (at === "/jobs") return on ? page("<h1>Pekerjaan</h1><ul>" + ${list} + "</ul>") : new Response(null, { status: 302, headers: { location: "/login" } });
  return new Response("not found", { status: 404 });
} });
`;
const SIGNED_IN = { name: "Daftar pekerjaan", page: "/login", steps: [{ fill: "Nama", with: "rina" }, { fill: "Sandi", with: "contoh" }, { click: "Masuk" }], see: ["Servis Avanza"] };
const PREVIEW = { command: ["bun", "deploy/serve.ts"], health: "/health" };

/** `next`: the app as the request's change leaves it (the Software Engineer of these tests writes src/app.ts). */
async function project(name: string, o: { app?: string; preview?: unknown; next?: string; check?: BrowserCheck; screens?: unknown; script?: StubScript } = {}) {
  const dir = await freshProject(name), home = `${dir}-home`, qa: AgentInput[] = [], calls: { entry: string; more?: With }[] = [];
  mkdirSync(path.join(dir, "deploy"), { recursive: true });
  writeFileSync(path.join(dir, "deploy/serve.ts"), 'await import("../src/app.ts");\n');
  writeFileSync(path.join(dir, "src/app.ts"), o.app ?? APP());
  const file = path.join(dir, ".aidlc/project.json"), cfg = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  if (o.preview !== null) cfg.deploy = { preview: o.preview ?? PREVIEW, healthTimeoutSec: 20 };
  writeFileSync(file, JSON.stringify(cfg, null, 2));
  await git(dir, "add", "-A"); await git(dir, "commit", "-q", "-m", "the app");
  const stub = stubAgents(o.script);
  const engine = new Engine({
    dir, home, deployPollMs: 100,
    agents: {
      ...stub,
      planner: async (i) => { const out = await stub.planner(i); if (o.screens) writeFileSync(path.join(i.dir, i.runDir, "screens.json"), JSON.stringify(o.screens)); return out; },
      builder: async (i) => { const out = await stub.builder(i); if (o.next) writeFileSync(path.join(i.dir, "src/app.ts"), i.tries === 1 ? o.next : APP()); return out; },
      qa: (i) => { qa.push({ ...i }); return stub.qa(i); },
    },
    browserCheck: async (d, entry, out, more, signal) => { calls.push({ entry, ...(more ? { more } : {}) }); return (o.check ?? realBrowserCheck)(d, entry, out, more, signal); },
  });
  const go = async (q: { title: string; text: string }) => {
    let r = await engine.advance((await engine.submit(RINA, q.title, q.text)).id);
    if (r.stage === "g1") { await engine.decideG1(r.id, RINA, "approve", ""); r = await engine.advance(r.id); }
    return r;
  };
  const lines = async (id: number) => (await engine.since(id, { seq: 0 })).events.filter((e) => e.command?.startsWith("browser check"));
  return { dir, home, go, lines, qa, calls };
}
const clean: BrowserRun = { command: { command: "browser check (stub)", exit: 0, ms: 1, tail: "No problem found on screen." }, pass: true, shots: [] };
const answers = async (url: string) => { try { return (await fetch(url, { signal: AbortSignal.timeout(2_000) })).status; } catch { return null; } };

describe("which settings start the app", () => {
  test("the version's own when they are valid, else main's; none without a server", async () => {
    const p = await project("sp-settings");
    const sha = (await git(p.dir, "rev-parse", "HEAD")).out.trim();
    expect(await serverSettings(p.dir, "refs/heads/main", sha)).toMatchObject({ own: false, read: { preview: PREVIEW } });
    const none = await project("sp-none", { preview: null });
    expect(await serverSettings(none.dir, "refs/heads/main", "refs/heads/main")).toBeNull();
  });
  test("a plan may name an address only where a server answers it", () => {
    const text = JSON.stringify({ screens: [{ name: "Masuk", page: "/login?next=1", steps: [], see: [] }, { name: "Luar", page: "../x", steps: [], see: [] }, { name: "Cari", page: "/?q=Supra", steps: [], see: [] }] });
    // The first page with a question of its own too.
    expect(screensOf(text, true).screens.map((s) => s.page)).toEqual(["login?next=1", "?q=Supra"]);
    expect(screensOf(text).screens).toEqual([]);
  });
});

describe("a port the app cannot have (Windows keeps whole ranges to itself, where nothing answers)", () => {
  /** Says it could not listen on `port` the first time it starts, and counts its starts. */
  const refused = (log: string, port: string, says: string) => `import { appendFileSync, readFileSync } from "node:fs";
appendFileSync(${JSON.stringify(log)}, "x");
if (readFileSync(${JSON.stringify(log)}, "utf8").length === 1) { console.error(${says}.replace("PORT", ${port})); process.exit(1); }
${APP()}`;
  const start = async (name: string, port: string, says: string) => {
    const log = path.join((await freshProject(`${name}-log`)), "starts.txt"), p = await project(name, { app: refused(log, port, JSON.stringify(says)) }), sha = await head(p.dir);
    const app = await onServer({ repo: p.dir, home: p.home, id: 1, pollMs: 100 }, sha, (await serverSettings(p.dir, sha, sha))!.read, async (a) => ({ healthy: a.healthy, taken: a.taken }), () => {});
    return { ...app, starts: readFileSync(log, "utf8").length };
  };
  test("its own port refused is no fault of the app: it starts again on another", async () => {
    expect(await start("sp-port-bun", "process.env.PORT", "error: Failed to start server. Is port PORT in use? code: EADDRINUSE")).toEqual({ healthy: true, taken: false, starts: 2 });
    expect(await start("sp-port-node", "process.env.PORT", "Error: listen EACCES: permission denied 127.0.0.1:PORT")).toEqual({ healthy: true, taken: false, starts: 2 });
  });
  test("a port the app names itself is its own fault", async () => {
    expect(await start("sp-port-own", '"80"', "Error: listen EADDRINUSE: address already in use 127.0.0.1:PORT")).toEqual({ healthy: false, taken: false, starts: 1 });
  });
});

describe("the engine opens the app on its server (a check that only notes the question)", () => {
  test("only 127.0.0.1, the app answers while it is looked at, and it is gone afterwards", async () => {
    const seen: (number | null)[] = [];
    const p = await project("sp-stop", { check: async (_d, _e, _o, more) => { seen.push(await answers(`${more!.server}/health`)); return clean; } });
    const run = await p.go(LIGHT);
    expect(run.stage).toBe("verified");
    expect(p.calls[0]!.entry).toBe("/");
    expect(p.calls[0]!.more!.server).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(seen).toEqual([200]);
    expect(await answers(`${p.calls[0]!.more!.server}/health`)).toBeNull();
  });
  test("a check that breaks off leaves no server behind, and QA reads that nobody opened the pages", async () => {
    const p = await project("sp-throws", { check: async () => { throw new Error("the check fell over"); } });
    const run = await p.go(LIGHT);
    expect((await p.lines(run.id))[0]!.text).toContain("the check fell over");
    expect(await answers(`${p.calls[0]!.more!.server}/health`)).toBeNull();
    expect(run.stage).toBe("verified");
  });
  test("a change that stops the app from starting goes back to the Software Engineer with the app's own words", async () => {
    const p = await project("sp-dead", { next: 'throw new Error("no database here");\n', check: async () => clean });
    const run = await p.go(LIGHT);
    const [first] = await p.lines(run.id);
    expect(first!.text).toContain("PROBLEM The app no longer starts with this change");
    expect(first!.text).toContain("no database here");
    expect(run.log.some((e) => e.title.startsWith("CI failed"))).toBe(true);
    expect(run.stage).toBe("verified");
  });
  test("an app that did not start before the change either is no fault of it: a note", async () => {
    const p = await project("sp-old-dead", { app: "process.exit(3);\n", check: async () => clean });
    const run = await p.go(LIGHT);
    expect((await p.lines(run.id))[0]!.text).toContain("does not start on this computer, also without this change");
    expect(run.log.some((e) => e.title.startsWith("CI failed"))).toBe(false);
    expect(p.calls).toEqual([]);
  });
});

describe.skipIf(!hasChromium)("the app in a real browser", () => {
  test("QA gets pictures of the filled pages, also behind the sign-in; the server is stopped", async () => {
    const p = await project("sp-real", { screens: { screens: [SIGNED_IN] } });
    const run = await p.go(FULL);
    expect(run.stage).toBe("verified");
    const text = (await p.lines(run.id))[0]!.text;
    expect(text).toContain("Opened 3 page(s) (/, /jobs, /about)");
    expect(text).toContain('Screen 1 "Daftar pekerjaan" on /login');
    expect(text).toContain("No problem found on screen.");
    const shots = readdirSync(screensDir(p.home, run.id));
    expect(shots).toContain("screen-1-daftar-pekerjaan-desktop-light.png");
    expect(shots).toContain("jobs-phone-dark.png");
    expect(p.qa[0]!.screens?.length).toBe(shots.length);
    expect(await answers(`${p.calls[0]!.more!.server}/health`)).toBeNull();
  });
  test("pictures of the app as it is come from its own server; a page behind the sign-in is named, not pictured as the sign-in", async () => {
    const p = await project("sp-now"), sha = await head(p.dir), settings = (await serverSettings(p.dir, "refs/heads/main", sha))!;
    const shots = path.join(p.home, "now"), all = [{ id: "home", name: "Home", page: "/" }, { id: "about", name: "About", page: "/about" }, { id: "jobs", name: "Jobs", page: "/jobs" }, { id: "gone", name: "Gone", page: "/gone" }];
    const r = await takeScreens(all, shots, async (screens, out) => opened(await openOnServer({ repo: p.dir, home: path.join(p.home, "deploy"), id: 9, dir: p.dir, out, pollMs: 100, check: realBrowserCheck, sha, settings, before: null, also: [], screens, only: true, notes: [], guessed: true })));
    expect(r.pictures).toEqual(["about", "home"].flatMap((s) => ["desktop-dark", "desktop-light", "phone-dark", "phone-light"].map((l) => `${s}-${l}.png`)));
    expect(r.unseen).toEqual([{ screen: "jobs", why: "the app asks to sign in first (it went on to /login)" }, { screen: "gone", why: "the app answered 404 for /gone" }]);
  });

  test("a new fault goes back with the server's own words; one the app had before is a note", async () => {
    const old = APP("jobs.map(() => '<li>undefined</li>').join('')").replace("<h1>Bengkel</h1>", "<h1>Bengkel undefined</h1>");
    const p = await project("sp-faults", { app: old, next: old.replace('return page("<h1>Tentang</h1>")', '{ console.error("tabel hilang"); return new Response("x", { status: 500, headers: { "content-type": "text/html" } }); }') });
    const run = await p.go(LIGHT);
    const text = (await p.lines(run.id))[0]!.text;
    expect(text).toMatch(/PROBLEM .*\/about.* answered 500/);
    expect(text).toContain('NOTE There before this change: The word "undefined" shows on screen');
    expect(text).not.toContain('PROBLEM The word "undefined"');
    expect(text).toContain("tabel hilang");
    expect(readPreviewSlot(p.home, run.id)?.url ?? "").not.toBe(p.calls[0]!.more!.server);
  });
  test("a page that takes the server down, or sends the browser in a circle, is this change's fault; a sign-in on another site is not", async () => {
    const at = (path: string, answer: string) => APP().replace('if (at === "/about") return page("<h1>Tentang</h1>");', `if (at === "${path}") ${answer}`);
    const text = async (name: string, next: string) => { const p = await project(name, { next }), run = await p.go(LIGHT), [first] = await p.lines(run.id); return { run, text: first!.text }; };
    const [dies, circle, out] = await Promise.all([
      text("sp-dies", at("/about", 'process.exit(1);')),
      text("sp-circle", at("/about", 'return new Response(null, { status: 302, headers: { location: "/about" } });')),
      text("sp-sso", at("/about", 'return new Response(null, { status: 302, headers: { location: "https://masuk.example.com/" } });').replace('<a href="/about">Tentang</a>', '<a href="/about">Tentang</a><script>if (location.pathname === "/") setTimeout(() => {}, 0)</script>')),
    ]);
    expect(dies.text).toMatch(/PROBLEM .*(?:server gave no answer|answered 5)/);
    expect(circle.text).toContain("PROBLEM The page sends the browser round in a circle");
    for (const x of [dies, circle]) expect(x.run.log.some((e) => e.title.startsWith("CI failed"))).toBe(true);
    expect(out.text).not.toContain("PROBLEM");
    for (const x of [dies, circle, out]) expect(x.run.stage).toBe("verified");
  });
  test("the first settings for a server do not make old faults this request's", async () => {
    const p = await project("sp-first", { preview: null, app: APP().replace("<h1>Bengkel</h1>", "<h1>Bengkel undefined</h1>") }), file = path.join(p.dir, ".aidlc/project.json");
    const base = (await git(p.dir, "rev-parse", "HEAD")).out.trim();
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), deploy: { preview: PREVIEW, healthTimeoutSec: 20 } }));
    await git(p.dir, "commit", "-aqm", "a server");
    const sha = (await git(p.dir, "rev-parse", "HEAD")).out.trim(), settings = (await serverSettings(p.dir, base, sha))!;
    expect(settings.own).toBe(true);
    const b = await openOnServer({ repo: p.dir, home: p.home, id: 9, dir: p.dir, out: `${p.dir}-shots`, pollMs: 100, check: realBrowserCheck, sha, settings, before: base, also: [], notes: [], guessed: true });
    expect(b).toMatchObject({ pass: true, command: { exit: 0 } });
    expect("command" in b && b.command.tail).toContain('NOTE There before this change: The word "undefined"');
  });
  test("nothing but that server can be reached: no request, no redirect, no socket gets to another program here", async () => {
    const hits: string[] = [];
    const other = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: (r) => { hits.push(new URL(r.url).pathname); return new Response("<h1>other</h1>", { headers: { "content-type": "text/html" } }); } });
    try {
      const to = `http://127.0.0.1:${other.port}`, name = `http://localhost:${other.port}`;
      const p = await project("sp-closed", { app: APP(undefined, `if (at === "/out") return new Response(null, { status: 302, headers: { location: "${to}/redirect" } });
  if (at === "/named") return new Response(null, { status: 302, headers: { location: "${name}/named" } });`)
        .replace('<a href="/about">Tentang</a>', `<a href="/out">a</a><a href="/named">b</a><img src="/out"><img src="/named"><script>fetch("${to}/fetch").catch(() => {}); fetch("/out", { mode: "no-cors" }).catch(() => {}); try { new WebSocket("ws://127.0.0.1:${other.port}/socket"); } catch {}</script>`) });
      const run = await p.go(LIGHT);
      expect((await p.lines(run.id))[0]!.text).toContain("Opened");
      expect(hits).toEqual([]);
      expect((await fetch(`${to}/control`)).status).toBe(200);
      expect(hits).toEqual(["/control"]);
    } finally { await other.stop(true); }
  });
});
