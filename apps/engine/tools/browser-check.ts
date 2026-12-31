/**
 * The browser check (owner, 18 Dec 2026: QA said PASS on a page that showed "null"; nobody had opened it). Run by the engine
 * after green CI as a child process, like a CI command:
 *
 *   bun apps/engine/tools/browser-check.ts --dir <project> --entry index.html --out <screenshot folder> [--with <file.json>]
 *
 * It opens the project's page in headless Chromium at desktop (1440 x 900) and phone (390 x 844) size, light and dark, on
 * the entry and on every in-app link the entry shows (`#/...`), and fails on what a person would see at once: a script
 * error, a console error, a file of the project that does not load, text such as "null", "undefined", "NaN" or
 * "[object Object]" on screen, or a page wider than the screen. It saves a full-page screenshot of each, for QA to look at.
 * Then it brings the page into each state the plan names (`With.screens`): a page left alone shows its empty state only.
 *
 * A project with a server of its own (`With.server`, PRD 19.1 Q-3) is opened there instead: the engine started it on 127.0.0.1 with
 * example data and stops it afterwards. Its first page and the pages that one links to are opened, and nothing but that server.
 *
 * No HTTP listener (AGENTS.md §1): the project's files reach the browser through Playwright's request routing on a made-up
 * origin, and every request to anywhere else is blocked, so the page's code can reach nothing outside the project.
 * Last stdout line: the report as JSON. Exit 0 clean, 1 problems found, 3 the check could not run.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import { play, reading, screenText, type Screen } from "./screen-steps";

/** `faults`: the problems, in their order, without where they were seen, so the engine can tell which of them the version before had too. */
export interface BrowserReport { problems: string[]; faults?: string[]; notes: string[]; pages: string[]; screens: string[]; shots: string[]; /** With `only`: the screens (counted from 0) no picture was taken of, and why. */ unseen?: { screen: number; why: string }[] }
/** What the engine knows besides the page, as the `--with` file. A plan's own `screens.json` is such a file too. */
export interface With {
  /** Pages the change wrote, opened beside the entry. The engine picked them. */
  also?: string[];
  /** States to bring a page into, in its own fresh browser each, desktop light and phone dark. */
  screens?: Screen[];
  /** Those screens and nothing else, each in every size and theme: pictures of an app as it is, to compare a new look with (PRD 19.8). */
  only?: true;
  /** Nobody named the entry: the engine took the plain page the change is tried on, which may need what is not here. */
  guessed?: boolean;
  /** The commit before the change: a fault its pages already had is not the change's. */
  before?: string;
  /** The project's own server, started by the engine for this check: `http://127.0.0.1:<port>`. */
  server?: string;
  /** An app for phones (PRD 19.5 A-2): opened at phone size only. */
  phone?: boolean;
  /** What the engine has to say to whoever reads the report. */
  notes?: string[];
}

/** `localhost`, as the address a person opens it at: a page there may use what a browser keeps for safe origins (crypto.randomUUID, the clipboard). */
const ORIGIN = "http://app.localhost";
const TYPES: Record<string, string> = {
  ".html": "text/html", ".htm": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp",
  ".ico": "image/x-icon", ".woff2": "font/woff2", ".woff": "font/woff", ".txt": "text/plain",
};
const VIEWS = [
  { name: "desktop", width: 1440, height: 900, mobile: false },
  { name: "phone", width: 390, height: 844, mobile: true },
] as const;
const SCHEMES = ["light", "dark"] as const;
interface Look { view: (typeof VIEWS)[number]; scheme: (typeof SCHEMES)[number] }
const LOOKS: readonly Look[] = VIEWS.flatMap((view) => SCHEMES.map((scheme) => ({ view, scheme })));
/** The two a state is tried in: enough to see it on both screens and in both themes. */
const USED: readonly Look[] = [LOOKS[0]!, LOOKS[3]!];
/** Every size and theme, or for an app for phones those of a phone. */
const looksOf = (more: With): readonly Look[] => (more.phone ? LOOKS.filter((l) => l.view.mobile) : LOOKS);
/** The window the first page is opened in to see where it leads. */
const firstView = (more: With) => { const { width, height } = looksOf(more)[0]!.view; return { viewport: { width, height } }; };
const at = (l: Look) => `${l.view.name} ${l.view.width}px, ${l.scheme}`;
/** Flutter draws nothing until its engine runs, long after the page itself has loaded, and says so with an event of its own. */
const FLUTTER = { seen: "addEventListener('flutter-first-frame', () => { window.__drawn = true; }, true)", drawn: "!document.querySelector('script[src*=\"flutter\"]') || window.__drawn === true" };
/** False when it never drew. A page of anything else is drawn at once. */
const drawn = (page: Page): Promise<boolean> => page.waitForFunction(FLUTTER.drawn, undefined, { timeout: LOAD_MS }).then(() => true, () => false);
const MAX_PAGES = 12, LOAD_MS = 15_000, SETTLE_MS = 400, DATA_MS = 3_000;
/** How long a page may take to answer once it is open, and what each step of a state adds to that. */
const ANSWER_MS = 20_000, STEP_MS = 8_000;
/**
 * What a template prints when a value is missing, in the text a person sees. "null" as a whole word only (or as a price,
 * "Rpnull"): other words hold it. The others are part of no word, so also where they stick to one ("RpNaN").
 */
const STRAY = /(?:^|Rp|[^\p{L}\p{N}_])(null)(?=$|[^\p{L}\p{N}_])|(undefined|NaN(?!\p{Ll})|\[object Object\])/u;
/** Marks of a page something else fills in first (a server's template, a library from outside). */
const TEMPLATE = /\{\{[^{}]*\}\}|\{%[^%]*%\}|<%[^%]*%>/;
/** Where web fonts come from: without them the page reads in its fallback typeface, nothing is broken. */
const FONTS = /^(?:fonts\.(?:googleapis|gstatic)\.com|fonts\.bunny\.net|(?:use|p)\.typekit\.net|api\.fontshare\.com|rsms\.me)$/;

function args(argv: string[]): Record<string, string> {
  const o: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 2) if (argv[i]?.startsWith("--")) o[argv[i]!.slice(2)] = argv[i + 1] ?? "";
  return o;
}
/**
 * What runs inside the page, as text: the engine has no DOM types (it never runs in a browser), and code that only the
 * browser runs keeps it that way. In-app links are `#...` links that point at no element on the page (not a skip link);
 * the screen text is what a person sees (innerText leaves out hidden parts); the width compares the page with the layout
 * viewport, which a phone's zoom-out does not widen; a page that shows nothing and runs nothing is a shell to be built.
 */
const IN_APP_LINKS = `[...document.querySelectorAll("a[href^='#']")].map((a) => a.getAttribute("href") ?? "").filter((h) => h.length > 1 && !document.getElementById(h.slice(1)))`;
/** The app's own pages this one links to: `#/...` as above, else a path of the same site; no file to download. */
const APP_LINKS = `[...document.querySelectorAll("a[href]:not([download])")].flatMap((a) => { const h = a.getAttribute("href") ?? ""; if (h.startsWith("#")) return h.length > 1 && !document.getElementById(h.slice(1)) ? [h] : []; return a.origin === location.origin ? [a.pathname + a.search] : []; })`;
const SCREEN_TEXT = `document.body ? document.body.innerText : ""`;
const TOO_WIDE = `document.documentElement.scrollWidth - document.documentElement.clientWidth`;
/** An app for phones scrolls inside its screen, not as a page: how much of the longest such part lies below the screen, and how much one is too wide. */
const INSIDE = `(() => { let tall = 0, wide = 0; for (const e of document.querySelectorAll("*")) { if (!/auto|scroll/.test(getComputedStyle(e).overflowY) || !e.getClientRects().length || e.clientHeight < 200) continue; tall = Math.max(tall, e.scrollHeight - e.clientHeight); wide = Math.max(wide, e.scrollWidth - e.clientWidth); } return { tall, wide }; })()`;
/** A list that goes on for ever ends here, for its picture. */
const TALLEST = 6_000;
const SHOWS_OR_RUNS = `!!document.body && (document.body.innerText.trim() !== "" || document.scripts.length > 0 || !!document.querySelector("img,svg,canvas,video,iframe,input,button,select,textarea"))`;
/** How a page that was asked for ended: its status, where the browser is now, and whether it asks for a password or shows nothing at all. */
const LANDED = `JSON.stringify({ status: performance.getEntriesByType("navigation")[0]?.responseStatus ?? 0, at: location.pathname, asks: [...document.querySelectorAll("input[type=password]")].some((e) => e.checkVisibility()), empty: !document.body || (document.body.innerText.trim() === "" && !document.querySelector("img,svg,canvas,video,iframe,input")) })`;
const slug = (s: string) => (s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "home").slice(0, 40);
const short = (s: string, n = 160) => { const t = s.replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 3)}...` : t; };

/** The file of a page such as `shop/index.html#/cart`. */
const fileOf = (page: string) => page.replace(/[?#].*$/, "");

/** A project's file by its path, or null: the working copy's, or a commit's. */
type Read = (file: string) => Promise<Buffer | null>;
const onDisk = (dir: string): Read => {
  const root = path.resolve(dir);
  return async (file) => {
    const f = path.resolve(root, file);
    return f.startsWith(root + path.sep) && existsSync(f) && statSync(f).isFile() ? readFileSync(f) : null;
  };
};
const inCommit = (dir: string, sha: string): Read => {
  const seen = new Map<string, Promise<Buffer | null>>();
  const show = async (file: string) => {
    const p = Bun.spawn(["git", "cat-file", "blob", `${sha}:${file}`], { cwd: dir, windowsHide: true, stdout: "pipe", stderr: "ignore", stdin: "ignore" });
    const body = Buffer.from(await new Response(p.stdout).arrayBuffer());
    return (await p.exited) === 0 ? body : null;
  };
  return (file) => { const had = seen.get(file) ?? show(file); seen.set(file, had); return had; };
};

/**
 * Serves the project's files to one browser context, as the test server does (`static-page-server.ts`): a folder is its
 * index.html, a file is looked up from the project's folder and then beside the page, a hidden one is not there. Only on
 * ORIGIN; everything else is blocked.
 */
async function serve(ctx: BrowserContext, read: Read, entry: string) {
  await ctx.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== ORIGIN) return route.abort("blockedbyclient");
    let rel = "";
    try { rel = decodeURIComponent(url.pathname).replace(/^\/+/, ""); } catch { /* no name of a file: not found */ }
    const home = path.posix.dirname(entry), hidden = rel.split(/[\\/]/).some((s) => s.startsWith("."));
    for (const f of hidden ? [] : [rel, path.posix.join(rel, "index.html"), path.posix.join(home, rel), path.posix.join(home, rel, "index.html")]) {
      const body = f && f !== "." ? await read(f) : null;
      if (body) return route.fulfill({ status: 200, contentType: TYPES[path.extname(f).toLowerCase()] ?? "application/octet-stream", body });
    }
    return route.fulfill({ status: 404, body: "not found" });
  });
}

/** Lets the browser reach the project's own server and nothing else: no other address, also not by a socket. */
async function onlyServer(ctx: BrowserContext, server: string) {
  await ctx.route("**/*", (route) => (new URL(route.request().url()).origin === server ? route.continue() : route.abort("blockedbyclient")));
  await ctx.routeWebSocket((u) => u.host !== new URL(server).host, (ws) => { void ws.close(); });
}
/** How the server answers a page, before a browser opens it: a file to download is none. A redirect inside the app is one. */
async function pageAt(ctx: BrowserContext, server: string, to: string): Promise<{ status: number; page: boolean }> {
  const r = await ctx.request.get(server + to, { maxRedirects: 0, timeout: LOAD_MS, headers: { accept: "text/html" } }), h = r.headers();
  const on = r.status() >= 300 && r.status() < 400 && URL.canParse(h.location ?? "", server + to) && new URL(h.location!, server + to).origin === server;
  return { status: r.status(), page: on || (r.ok() && /text\/html/.test(h["content-type"] ?? "")) };
}
/**
 * Where the server has a page the plan names as a file (`src/public/shop/index.html`): the same path, or without the folders
 * the server leaves out, the ending or the index.html. Null: nowhere. An address (`/shop?open=1`) is taken as it is.
 */
async function addressOf(ctx: BrowserContext, server: string, page: string): Promise<string | null> {
  const file = fileOf(page).replace(/^\/+/, ""), rest = page.replace(/^\/+/, "").slice(file.length);
  if (!/\.html?$/i.test(file)) return `/${file}${rest}`;
  const parts = file.split("/");
  for (let i = 0; i < parts.length; i++) {
    const p = `/${parts.slice(i).map(encodeURIComponent).join("/")}`;
    for (const a of new Set([p, p.replace(/index\.html?$/i, ""), p.replace(/\/?(?:index)?\.html?$/i, "")])) if (a && (a !== "/" || i === parts.length - 1) && (await pageAt(ctx, server, a)).page) return a + rest;
  }
  return null;
}

/**
 * What was found, each fault once with the pages and sizes it showed on; and, per page, what it asks for that is not here
 * (`needs`), and the project files it did not get, which may only be built later (`missing`).
 */
class Findings {
  readonly faults = new Map<string, { pages: Set<string>; where: Set<string> }>();
  readonly notes = new Set<string>();
  readonly needs = new Map<string, string>();
  readonly missing: { page: string; file: string }[] = [];
  add(what: string, page: string, where: string) {
    const f = this.faults.get(what) ?? { pages: new Set<string>(), where: new Set<string>() };
    f.pages.add(page); f.where.add(where); this.faults.set(what, f);
  }
}
/** One line per fault: the same one on many pages and sizes is one thing to fix. */
const said = (what: string, f: { pages: Set<string>; where: Set<string> }) =>
  `${what}. Seen on ${[...f.pages].join(", ")} (${f.where.size === LOOKS.length ? "every size and theme" : [...f.where].join("; ")})`;

/** Nothing in a page whose script never ends has a time limit of its own. */
const STUCK = "the page stopped answering";
async function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([work, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error(STUCK)), ms); })]); } finally { clearTimeout(timer); }
}
/** Opens one page, watches it load, lets `use` act on it (in `steps` steps), then reads what a person would see. False when that is not worth another try. */
async function look(ctx: BrowserContext, o: { origin: string; server?: boolean; phone?: boolean; url: string; name: string; l: Look; to: Findings; shot?: string; steps?: number; use?: (page: Page, boxes: string[]) => Promise<void> }): Promise<boolean> {
  const { name, to, origin } = o, where = at(o.l), page = await ctx.newPage(), boxes: string[] = [];
  await page.addInitScript(FLUTTER.seen);
  page.on("dialog", (d) => { boxes.push(d.message()); d.accept().catch(() => {}); });
  page.on("pageerror", (e) => to.add(`Script error: ${short(e.message)}`, name, where));
  // A file that does not load is told below, by the request itself: the browser's own line says neither which nor why.
  page.on("console", (m) => { if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) to.add(`Console error: ${short(m.text())}`, name, where); });
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.origin === origin || !/^(?:https?|wss?):$/.test(u.protocol)) return;
    to.notes.add(`Blocked an address outside the project, which this browser never opens: ${short(u.href, 120)}`);
    if (["script", "stylesheet", "fetch", "xhr"].includes(r.resourceType()) && !FONTS.test(u.hostname)) to.needs.set(name, short(u.origin + u.pathname, 120));
  });
  page.on("response", (r) => {
    if (!r.url().startsWith(`${origin}/`) || r.status() < 400) return;
    const file = new URL(r.url()).pathname, q = r.request();
    if (o.server) {
      // An app says no with a 4xx (not signed in, a field left out): that is how it works, not a fault. A failure of its own is one.
      if (r.status() >= 500) to.add(`The app's server failed: ${q.method()} ${file} answered ${r.status()}`, name, where);
      else if (["fetch", "xhr", "document"].includes(q.resourceType()) || q.method() !== "GET") to.notes.add(`${name}: the app answered ${r.status()} to ${q.method()} ${file}`);
      else if (file !== "/favicon.ico") to.add(`A file of the project did not load: ${file} answered ${r.status()}`, name, where);
      return;
    }
    if (["fetch", "xhr"].includes(q.resourceType()) || q.method() !== "GET") to.needs.set(name, file); else to.missing.push({ page: name, file });
    to.add(`A file of the project did not load: ${file} answered ${r.status()}`, name, where);
  });
  /** A page may send the browser on: to another of the project, which is looked at, or out of it, where nothing opens. */
  const left = (when: string) => {
    if (page.url().startsWith(`${origin}/`)) return false;
    to.notes.add(`${name} ${when} to an address outside the project, so no picture of it was taken`);
    return true;
  };
  try {
    try { await page.goto(o.url, { waitUntil: "load", timeout: LOAD_MS }); } catch (e) {
      const why = String(e);
      if (/Timeout/.test(why)) { to.add(`The page did not finish loading in ${LOAD_MS / 1000} seconds`, name, where); return false; }
      const net = /net::(ERR_\w+)/.exec(why)?.[1];
      if (o.server && net && !/^ERR_(?:BLOCKED_BY_CLIENT|ABORTED)$/.test(net)) {
        // Every name leads to the app's server here, which speaks no https: the page sent the browser on to a site of others.
        if (/^ERR_(?:SSL|CERT)_/.test(net)) to.notes.add(`${name} goes at once to an address outside the project, so no picture of it was taken`);
        else to.add(net === "ERR_TOO_MANY_REDIRECTS" ? "The page sends the browser round in a circle and never opens" : `The app's server gave no answer when this page was opened (${net}): it stopped or broke off`, name, where);
        return false;
      }
      if (!/interrupted by another navigation|ERR_BLOCKED_BY_CLIENT|ERR_ABORTED/.test(why)) throw e;
      await page.waitForLoadState("load", { timeout: LOAD_MS }).catch(() => {});
    }
    if (!(await drawn(page))) { to.add(`The app drew nothing within ${LOAD_MS / 1000} seconds after its page had loaded`, name, where); return false; }
    return await within(ANSWER_MS + (o.steps ?? 0) * STEP_MS, (async () => {
      if (o.server) await page.waitForLoadState("networkidle", { timeout: DATA_MS }).catch(() => {}); // what the page asks its server for
      await page.waitForTimeout(SETTLE_MS);
      if (left("goes at once")) return false;
      if (o.use) { await o.use(page, boxes); if (o.server) await page.waitForLoadState("networkidle", { timeout: DATA_MS }).catch(() => {}); await page.waitForTimeout(SETTLE_MS); if (left("goes, in use,")) return false; }
      for (const line of (await reading(page, () => page.evaluate<string>(SCREEN_TEXT))).split("\n")) {
        const m = STRAY.exec(line);
        if (m) to.add(`The word "${m[1] ?? m[2]}" shows on screen, in the line "${short(line, 100)}": a missing value printed as text`, name, where);
      }
      const wide = await reading(page, () => page.evaluate<number>(TOO_WIDE));
      const inside = o.phone ? await reading(page, () => page.evaluate<{ tall: number; wide: number }>(INSIDE)) : { tall: 0, wide: 0 };
      if (wide > 1) to.add("The page is wider than the screen: the whole page scrolls sideways", name, `${where}, ${wide}px too wide`);
      else if (inside.wide > 1) to.add("What a screen holds is wider than the screen, so part of it cannot be seen", name, `${where}, ${inside.wide}px too wide`);
      if (o.shot) {
        if (inside.tall > 1) { await page.setViewportSize({ width: o.l.view.width, height: Math.min(TALLEST, o.l.view.height + inside.tall) }); await page.waitForTimeout(SETTLE_MS); }
        await page.screenshot({ path: o.shot, fullPage: true });
      }
      return true;
    })());
  } catch (e) {
    if ((e as Error).message !== STUCK) throw e;
    to.add("The page stopped answering: a script on it never ends", name, where);
    return false;
  } finally {
    await page.close();
  }
}

export async function browserCheck(dir: string, entry: string, out: string, more: With = {}): Promise<BrowserReport> {
  const shots: string[] = [], screens: string[] = [], now = new Findings(), disk = onDisk(dir);
  const server = more.server, origin = server ?? ORIGIN;
  const url = (page: string) => { if (server) return server + page; const file = fileOf(page); return `${ORIGIN}/${file.split("/").map(encodeURIComponent).join("/")}${page.slice(file.length)}`; };
  /** What the engine picked, not the project's settings: such a page may need what is not here. */
  const picked = new Set(more.also), isPicked = (p: string) => more.guessed === true || picked.has(p);
  for (const n of more.notes ?? []) now.notes.add(n);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  // Started again once: on a busy computer the first start may run out of time.
  // The routing below does not see where a redirect leads, so for this browser every address there is, is the app's own server.
  const how = server ? { args: [`--host-resolver-rules=MAP * ${new URL(server).host}`] } : {};
  const browser = await chromium.launch(how).catch(() => chromium.launch(how));
  const context = async (l: Look, read: Read) => {
    const ctx = await browser.newContext({ viewport: { width: l.view.width, height: l.view.height }, colorScheme: l.scheme, isMobile: l.view.mobile, hasTouch: l.view.mobile, permissions: ["clipboard-read", "clipboard-write"] });
    await (server ? onlyServer(ctx, server) : serve(ctx, read, entry));
    return ctx;
  };
  /** Opens `pages` in each of `looks`; one that never loads is not opened again. */
  const open = async (pages: readonly string[], looks: readonly Look[], read: Read, to: Findings, shot?: (page: string, l: Look) => string) => {
    const stuck = new Set<string>();
    for (const l of looks) {
      const ctx = await context(l, read);
      try {
        for (const p of pages) if (!stuck.has(p) && !(await look(ctx, { origin, server: !!server, phone: !!more.phone, url: url(p.startsWith("#") ? entry + p : p), name: p, l, to, ...(shot ? { shot: shot(p, l) } : {}) }))) stuck.add(p);
      } finally { await ctx.close(); }
    }
  };
  try {
    const { pages, shells } = more.only ? { pages: [], shells: new Set<string>() } : server ? { pages: await pagesOn(browser, server, entry, more, now), shells: new Set<string>() } : await toOpen(browser, disk, entry, more, now);
    const shot = (name: string, l: Look) => { const f = path.join(out, `${name}-${l.view.name}-${l.scheme}.png`); if (!shots.includes(f)) shots.push(f); return f; };
    // Two pages never share a picture: a long address is cut, and one may be called "home" itself.
    const names = new Map<string, string>();
    const called = (p: string) => {
      if (!names.has(p)) {
        const name = p === entry ? "home" : slug(p.replace(/^[#/]+/, "")), used = new Set(names.values());
        let one = name;
        for (let n = 2; used.has(one) || (one === "home" && p !== entry); n++) one = `${name}-${n}`;
        names.set(p, one);
      }
      return names.get(p)!;
    };
    await open(pages, looksOf(more), disk, now, (p, l) => shot(called(p), l));
    /** The page each state was tried on. */
    const tried = new Map<string, string>(), unseen: { screen: number; why: string }[] = [];
    for (const [n, s] of (more.screens ?? []).entries()) {
      const name = `screen ${n + 1} "${s.name}"`, line = `Screen ${n + 1} "${s.name}"`;
      const page = !s.page ? entry : s.page.startsWith("#") ? entry + s.page : server ? await onServer(browser, server, s.page)
        : (await disk(fileOf(s.page))) ? s.page : path.posix.join(path.posix.dirname(entry), s.page);
      if (page === null) { now.notes.add(`${line} was not tried: the app's server has no page for ${s.page}`); unseen.push({ screen: n, why: `the app's server has no page for ${s.page}` }); continue; }
      if (shells.has(fileOf(page))) { now.notes.add(`${line} was not tried: ${fileOf(page)} does not open by itself`); continue; }
      if (isPicked(fileOf(page))) for (const x of [name, page]) picked.add(x);
      tried.set(name, page);
      screens.push(`${line} on ${page}: ${screenText(s)}.`);
      for (const l of more.phone ? looksOf(more) : more.only ? LOOKS : USED) {
        const ctx = await context(l, disk), to = `screen-${n + 1}-${slug(s.name)}`;
        let stopped: string | null = null, loaded = true, missed: string | null = null;
        try {
          loaded = await look(ctx, { origin, server: !!server, phone: !!more.phone, url: url(page), name, l, to: now, shot: shot(to, l), steps: s.steps.length, use: async (p, boxes) => { stopped = await play(p, s, boxes); if (more.only) missed = await notIt(p, new URL(url(page)).pathname, server); } });
        } finally { await ctx.close(); }
        if (more.only && (!loaded || missed)) {
          // A picture of something else would pass for this screen.
          for (const x of LOOKS) rmSync(shot(to, x), { force: true });
          unseen.push({ screen: n, why: missed ?? "it did not open" });
          break;
        }
        if (!loaded) break;
        if (!stopped) continue;
        // What works on a desktop and not on a phone may sit behind a menu there: for a person to look at.
        if (l.view.mobile && !more.phone) now.notes.add(`On a phone only: ${line}: ${stopped}`);
        else { now.add(`${line}: ${stopped}`, page, at(l)); break; }
      }
    }
    // A file git ignores is made by the project's own build, which nobody ran here.
    for (const { page, file } of now.missing) if (isPicked(page) && !now.needs.has(page) && (await ignored(dir, file, entry))) now.needs.set(page, file);
    for (const [name, page] of tried) if (now.needs.has(name) && !now.needs.has(page)) now.needs.set(page, now.needs.get(name)!);
    const known = new Set<string>();
    if (more.before && now.faults.size) {
      const then = new Findings();
      await open([...new Set([...pages, ...tried.values()])], looksOf(more), inCommit(dir, more.before), then);
      for (const what of then.faults.keys()) known.add(what);
    }
    const problems: string[] = [], faults: string[] = [], notes = [...now.notes];
    for (const [what, f] of now.faults) {
      const [first] = f.pages, missing = [...f.pages].every((p) => isPicked(p) && now.needs.has(p)) && `${first} asks for ${now.needs.get(first!)}`;
      if (known.has(what)) notes.push(`There before this change: ${said(what, f)}`);
      else if (missing) notes.push(`${missing}, which this browser has not got, so this may be no fault: ${said(what, f)}`);
      else { problems.push(said(what, f)); faults.push(what); }
    }
    return { problems, faults, notes, pages, screens, shots: shots.filter((f) => existsSync(f)), ...(more.only ? { unseen } : {}) };
  } finally {
    await browser.close();
  }
}

/** One spelling for an address: a server may leave out the ending, the index.html or the last slash. */
const spelled = (p: string): string => {
  let name = p;
  try { name = decodeURIComponent(p); } catch { /* as it stands */ }
  return `/${name.replace(/^\/+/, "").replace(/(?:^|\/)index\.html?$|\.html?$/i, "").replace(/\/+$/, "")}`;
};
/** Why the page that opened is not the screen that was asked for; null when it is. */
async function notIt(page: Page, asked: string, server?: string): Promise<string | null> {
  const r = JSON.parse(await page.evaluate<string>(LANDED)) as { status: number; at: string; asks: boolean; empty: boolean }, want = spelled(asked), got = spelled(r.at);
  if (r.status >= 400) return server ? `the app answered ${r.status} for ${asked}` : `the project has no page ${asked}`;
  if (r.empty) return "it opened empty: something has to build it or fill it first";
  if (r.asks && got !== want) return `the app asks to sign in first (it went on to ${r.at})`;
  // Its first page may lead to the one people start at, and an app may put a language before an address (`/id/stock`).
  return want === "/" || got === want || got.endsWith(want) ? null : `the app went on to ${r.at} instead of ${asked}`;
}
/** Whether git ignores the file a page asked for (`/dist/app.js`), looked up as `serve` does. */
async function ignored(dir: string, file: string, entry: string): Promise<boolean> {
  const rel = decodeURIComponent(file).replace(/^\/+/, ""), names = [rel, path.posix.join(path.posix.dirname(entry), rel)];
  const p = Bun.spawn(["git", "check-ignore", "--no-index", "--", ...names], { cwd: dir, windowsHide: true, stdout: "ignore", stderr: "ignore", stdin: "ignore" });
  return (await p.exited) === 0;
}
/**
 * The pages to open: the entry with the in-app links it shows (`#...`), and the pages the change wrote. A page the engine
 * picked must open by itself; `shells`: those that do not.
 */
async function toOpen(browser: Browser, read: Read, entry: string, more: With, to: Findings): Promise<{ pages: string[]; shells: Set<string> }> {
  const ctx = await browser.newContext(firstView(more)), out: string[] = [], shells = new Set<string>();
  try {
    await serve(ctx, read, entry);
    for (const p of [entry, ...(more.also ?? []).filter((x) => x !== entry)]) {
      const page = await ctx.newPage();
      page.on("dialog", (d) => { d.accept().catch(() => {}); });
      try {
        await page.goto(`${ORIGIN}/${p}`, { waitUntil: "load", timeout: LOAD_MS });
        await page.waitForTimeout(SETTLE_MS);
        await within(ANSWER_MS, (async () => {
          const alone = (p === entry && !more.guessed) || ((await page.evaluate<boolean>(SHOWS_OR_RUNS)) && !TEMPLATE.test(await page.evaluate<string>(SCREEN_TEXT)));
          if (!alone) { shells.add(p); to.notes.add(`${p} does not open by itself (something builds it or fills it in first), so no picture of it was taken`); return; }
          out.push(p);
          if (p === entry) out.push(...new Set((await page.evaluate<string[]>(IN_APP_LINKS)).slice(0, MAX_PAGES)));
        })());
      } catch { if (!out.includes(p)) out.push(p); } finally { await page.close(); }
    }
    return { pages: out, shells };
  } finally {
    await ctx.close();
  }
}

/** `addressOf` in a browser of its own. */
async function onServer(browser: Browser, server: string, page: string): Promise<string | null> {
  const ctx = await browser.newContext();
  try { return await addressOf(ctx, server, page); } finally { await ctx.close(); }
}
/** The pages of an app on its own server: the first one, those it links to inside the app, and those the change wrote. */
async function pagesOn(browser: Browser, server: string, entry: string, more: With, to: Findings): Promise<string[]> {
  const ctx = await browser.newContext(firstView(more)), out = new Set<string>();
  try {
    await onlyServer(ctx, server);
    const home = await pageAt(ctx, server, entry).catch(() => null);
    if (!home || home.page || home.status >= 500) out.add(entry);
    else to.notes.add(`The app's server has no page at ${entry} (it answered ${home.status}), where people open an app first`);
    for (const f of more.also ?? []) { const a = await addressOf(ctx, server, f); if (a) out.add(a); }
    if (!out.has(entry)) return [...out];
    const page = await ctx.newPage();
    await page.addInitScript(FLUTTER.seen);
    page.on("dialog", (d) => { d.accept().catch(() => {}); });
    const links = await (async () => {
      await page.goto(server + entry, { waitUntil: "load", timeout: LOAD_MS });
      await drawn(page);
      await page.waitForLoadState("networkidle", { timeout: DATA_MS }).catch(() => {});
      return within(ANSWER_MS, page.evaluate<string[]>(APP_LINKS));
    })().catch(() => [] as string[]); // what is wrong with the first page is told when it is looked at
    const first = new URL(page.url()).pathname;
    for (const l of new Set(links)) {
      if (out.size > MAX_PAGES) break;
      if (l === entry || l === first) continue;
      if (l.startsWith("#")) { out.add(entry + l); continue; }
      const at = await pageAt(ctx, server, l).catch(() => null);
      if (at?.page) out.add(l);
      else if (at && (at.status === 404 || at.status >= 500)) to.add(`A link leads to ${short(l, 100)}, which answered ${at.status}`, entry, "every size and theme");
    }
    return [...out];
  } finally { await ctx.close(); }
}

if (import.meta.main) {
  const o = args(process.argv.slice(2));
  if (!o.dir || !o.entry || !o.out) {
    console.log("Usage: bun apps/engine/tools/browser-check.ts --dir <project> --entry <file> --out <folder> [--with <file.json>]");
    process.exit(3);
  }
  try {
    const given = o.with ? (JSON.parse(readFileSync(o.with, "utf8")) as With) : {};
    if (!given.server && !existsSync(path.join(o.dir, o.entry))) throw new Error(`${o.entry} does not exist in the project.`);
    const r = await browserCheck(o.dir, o.entry, o.out, given);
    // Problems last: the log and the agents get the end of a long report.
    if (r.pages.length) console.log(`Opened ${r.pages.length} page(s) (${r.pages.join(", ")}) at ${given.phone ? "" : "desktop 1440px and "}phone 390px, light and dark: ${r.shots.length} screenshots.`);
    for (const s of r.screens) console.log(s);
    for (const n of r.notes) console.log(`NOTE ${n}`);
    for (const p of r.problems) console.log(`PROBLEM ${p}`);
    if (!r.problems.length) console.log(r.shots.length ? "No problem found on screen." : "No page was opened, so nobody saw the change in a browser.");
    console.log(JSON.stringify(r));
    process.exit(r.problems.length ? 1 : 0);
  } catch (e) {
    // The first line says it; what follows is the library's own advice, boxed for a terminal.
    const msg = (e instanceof Error ? e.message : String(e)).split("\n")[0]!;
    const error = `${short(msg, 300)}${/Executable doesn't exist/.test(msg) ? " (install the browser once: bunx playwright install chromium)" : ""}`;
    console.log(`The browser check could not run: ${error}`);
    console.log(JSON.stringify({ problems: [], notes: [], pages: [], screens: [], shots: [], error }));
    process.exit(3);
  }
}
