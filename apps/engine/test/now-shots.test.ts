import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import type { ProductScreen } from "@starterkit/shared/aidlc/product";
import { realBrowserCheck, type BrowserCheck } from "../src/browser";
import { git } from "../src/git";
import { screensNow } from "../src/now-shots";
import { freshProject, stopServers } from "./helpers";

/** PRD 19.8 D-4: the pictures of today stand beside the new look, so each has to be of the screen it is named after. */
setDefaultTimeout(120_000);
afterAll(stopServers, 120_000);
const browsers = [process.env.PLAYWRIGHT_BROWSERS_PATH, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "ms-playwright"), path.join(homedir(), ".cache/ms-playwright"), path.join(homedir(), "Library/Caches/ms-playwright")]
  .filter((d): d is string => !!d && existsSync(d));
const hasChromium = browsers.some((d) => readdirSync(d).some((f) => f.startsWith("chromium")));
const LOOKS = ["desktop-dark", "desktop-light", "phone-dark", "phone-light"];
const screen = (id: string, at?: string): ProductScreen => ({ id, name: id, ...(at ? { path: at } : {}) });
const APP = `const page = (b) => new Response("<!doctype html><title>x</title><h1>" + b + "</h1>", { headers: { "content-type": "text/html" } });
const to = (location) => new Response(null, { status: 302, headers: { location } });
Bun.serve({ hostname: process.env.HOST, port: Number(process.env.PORT), fetch(req) {
  const at = new URL(req.url).pathname;
  if (at === "/health") return new Response("ok");
  if (at === "/") return to("/beranda");
  if (["/beranda", "/id/stok", "/masuk", "/promo", "/harga", "/home", "/barang-masuk", "/session/new"].includes(at)) return page(at === "/barang-masuk" ? "goods in" : at);
  if (at === "/stok") return to("/id/stok");
  if (at === "/admin") return to("/masuk");
  if (at === "/mulai") return to("/barang-masuk");
  if (at === "/jobs") return to("/session/new?return_to=/jobs");
  if (at === "/lama") return to("/promo");
  if (at === "/rusak") return new Response("<h1>down</h1>", { status: 500, headers: { "content-type": "text/html" } });
  return new Response("<h1>not found</h1>", { status: 404, headers: { "content-type": "text/html" } });
} });`;

async function project(name: string, files: Record<string, string>, preview = false) {
  const dir = await freshProject(name);
  for (const [f, text] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); }
  if (preview) {
    const file = path.join(dir, ".aidlc/project.json"), cfg = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    cfg.deploy = { preview: { command: ["bun", "deploy/serve.ts"], health: "/health" }, healthTimeoutSec: 20 };
    writeFileSync(file, JSON.stringify(cfg, null, 2));
  }
  await git(dir, "add", "-A"); await git(dir, "commit", "-q", "-m", "the app");
  const out = path.join(`${dir}-home`, "now");
  return { out, now: (screens: ProductScreen[], check: BrowserCheck = realBrowserCheck) => screensNow({ repo: dir, home: `${dir}-home`, id: 1, dir, main: "refs/heads/main", pollMs: 100, check }, screens, out) };
}

describe("pictures of the screens as they are today", () => {
  test.skipIf(!hasChromium)("on the app's own server: an error, a sign-in and another page are told, never shown as the screen", async () => {
    const p = await project("foto-server", { "deploy/serve.ts": APP }, true);
    const got = await p.now([screen("home", "/"), screen("stock", "/stok"), screen("price", "/harga.html"), screen("admin", "/admin"), screen("old", "/lama"), screen("down", "/rusak"), screen("gone", "/tidak-ada"), screen("one"), screen("land", "/home"), screen("start", "/mulai"), screen("jobs", "/jobs")]);
    const of = (id: string) => got.find((s) => s.screen === id)!;
    for (const id of ["home", "stock", "price", "land"]) expect(of(id), id).toEqual({ screen: id, pictures: LOOKS.map((l) => `${id}-${l}.png`) });
    expect([of("admin"), of("old"), of("down"), of("gone"), of("one")]).toEqual([
      { screen: "admin", pictures: [], why: "The app asks for a sign-in at /admin, so there is no picture of it." },
      { screen: "old", pictures: [], why: "The app opened /promo instead of /lama, so there is no picture of it." },
      { screen: "down", pictures: [], why: "The app answered 500 at /rusak, so there is no picture of it." },
      { screen: "gone", pictures: [], why: "The app answered 404 at /tidak-ada, so there is no picture of it." },
      { screen: "one", pictures: [], why: "Nobody could tell at which address this screen opens." },
    ]);
    expect([of("start").why, of("jobs").why]).toEqual(["The app opened /barang-masuk instead of /mulai, so there is no picture of it.", "The app asks for a sign-in at /jobs, so there is no picture of it."]);
    expect(readdirSync(p.out).length).toBe(16);
    // The start page is called "home", and so is this one.
    expect(readFileSync(path.join(p.out, "land-desktop-light.png")).equals(readFileSync(path.join(p.out, "home-desktop-light.png")))).toBe(false);
  });

  test.skipIf(!hasChromium)("on plain pages: each address inside one page is a screen of its own", async () => {
    const show = '<!doctype html><title>x</title><h1></h1><script>const c = { "#/stok": "red", "#/jual": "blue" }; document.body.style.background = c[location.hash] ?? "white"; document.querySelector("h1").textContent = location.hash || "home";</script>';
    const p = await project("foto-halaman", { "index.html": show });
    const got = await p.now([screen("stock", "/index.html#/stok"), screen("sell", "/index.html#/jual"), screen("home", "/index.html"), screen("gone", "/none.html")]);
    for (const [i, id] of ["stock", "sell", "home"].entries()) expect(got[i], id).toEqual({ screen: id, pictures: LOOKS.map((l) => `${id}-${l}.png`) });
    expect(got[3]).toMatchObject({ pictures: [], why: "Nobody could tell at which address this screen opens." });
    const bytes = ["stock", "sell", "home"].map((id) => readFileSync(path.join(p.out, `${id}-desktop-light.png`)).toString("base64"));
    expect(new Set(bytes).size).toBe(3);
  });

  test("a browser that cannot start is told, and nothing is thrown", async () => {
    const p = await project("foto-tanpa", { "index.html": "<h1>x</h1>" });
    const check: BrowserCheck = async () => ({ command: { command: "browser check", exit: 3, ms: 1, tail: "" }, pass: false, shots: [], broken: "no browser" });
    expect(await p.now([screen("home", "/index.html")], check)).toEqual([{ screen: "home", pictures: [], why: "The browser could not open the app: no browser" }]);
  });
});
