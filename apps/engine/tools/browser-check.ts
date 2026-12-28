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
 * No HTTP listener (AGENTS.md §1): the project's files reach the browser through Playwright's request routing on a made-up
 * origin, and every request to anywhere else is blocked, so the page's code can reach nothing outside the project.
 * Last stdout line: the report as JSON. Exit 0 clean, 1 problems found, 3 the check could not run.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import { play, screenText, type Screen } from "./screen-steps";

export interface BrowserReport { problems: string[]; notes: string[]; pages: string[]; screens: string[]; shots: string[] }
/** What the engine knows besides the page, as the `--with` file. A plan's own `screens.json` is such a file too. */
export interface With {
  /** Pages the change wrote, opened beside the entry. The engine picked them. */
  also?: string[];
  /** States to bring a page into, in its own fresh browser each, desktop light and phone dark. */
  screens?: Screen[];
  /** Nobody named the entry: the engine took the plain page the change is tried on, which may need what is not here. */
  guessed?: boolean;
  /** The commit before the change: a fault its pages already had is not the change's. */
  before?: string;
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
const at = (l: Look) => `${l.view.name} ${l.view.width}px, ${l.scheme}`;
const MAX_PAGES = 12, LOAD_MS = 15_000, SETTLE_MS = 400;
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
const SCREEN_TEXT = `document.body ? document.body.innerText : ""`;
const TOO_WIDE = `document.documentElement.scrollWidth - document.documentElement.clientWidth`;
const SHOWS_OR_RUNS = `!!document.body && (document.body.innerText.trim() !== "" || document.scripts.length > 0 || !!document.querySelector("img,svg,canvas,video,iframe,input,button,select,textarea"))`;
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
    const p = Bun.spawn(["git", "cat-file", "blob", `${sha}:${file}`], { cwd: dir, stdout: "pipe", stderr: "ignore", stdin: "ignore" });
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
async function look(ctx: BrowserContext, o: { url: string; name: string; l: Look; to: Findings; shot?: string; steps?: number; use?: (page: Page, boxes: string[]) => Promise<void> }): Promise<boolean> {
  const { name, to } = o, where = at(o.l), page = await ctx.newPage(), boxes: string[] = [];
  page.on("dialog", (d) => { boxes.push(d.message()); d.accept().catch(() => {}); });
  page.on("pageerror", (e) => to.add(`Script error: ${short(e.message)}`, name, where));
  // A file that does not load is told below, by the request itself: the browser's own line says neither which nor why.
  page.on("console", (m) => { if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) to.add(`Console error: ${short(m.text())}`, name, where); });
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.origin === ORIGIN || !/^(?:https?|wss?):$/.test(u.protocol)) return;
    to.notes.add(`Blocked an address outside the project, which this browser never opens: ${short(u.href, 120)}`);
    if (["script", "stylesheet", "fetch", "xhr"].includes(r.resourceType()) && !FONTS.test(u.hostname)) to.needs.set(name, short(u.origin + u.pathname, 120));
  });
  page.on("response", (r) => {
    if (!r.url().startsWith(`${ORIGIN}/`) || r.status() < 400) return;
    const file = new URL(r.url()).pathname, q = r.request();
    if (["fetch", "xhr"].includes(q.resourceType()) || q.method() !== "GET") to.needs.set(name, file); else to.missing.push({ page: name, file });
    to.add(`A file of the project did not load: ${file} answered ${r.status()}`, name, where);
  });
  /** A page may send the browser on: to another of the project, which is looked at, or out of it, where nothing opens. */
  const left = (when: string) => {
    if (page.url().startsWith(`${ORIGIN}/`)) return false;
    to.notes.add(`${name} ${when} to an address outside the project, so no picture of it was taken`);
    return true;
  };
  try {
    try { await page.goto(o.url, { waitUntil: "load", timeout: LOAD_MS }); } catch (e) {
      const why = String(e);
      if (/Timeout/.test(why)) { to.add(`The page did not finish loading in ${LOAD_MS / 1000} seconds`, name, where); return false; }
      if (!/interrupted by another navigation|ERR_BLOCKED_BY_CLIENT|ERR_ABORTED/.test(why)) throw e;
      await page.waitForLoadState("load", { timeout: LOAD_MS }).catch(() => {});
    }
    return await within(ANSWER_MS + (o.steps ?? 0) * STEP_MS, (async () => {
      await page.waitForTimeout(SETTLE_MS);
      if (left("goes at once")) return false;
      if (o.use) { await o.use(page, boxes); await page.waitForTimeout(SETTLE_MS); if (left("goes, in use,")) return false; }
      for (const line of (await page.evaluate<string>(SCREEN_TEXT)).split("\n")) {
        const m = STRAY.exec(line);
        if (m) to.add(`The word "${m[1] ?? m[2]}" shows on screen, in the line "${short(line, 100)}": a missing value printed as text`, name, where);
      }
      const wide = await page.evaluate<number>(TOO_WIDE);
      if (wide > 1) to.add("The page is wider than the screen: the whole page scrolls sideways", name, `${where}, ${wide}px too wide`);
      if (o.shot) await page.screenshot({ path: o.shot, fullPage: true });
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
  const url = (page: string) => { const file = fileOf(page); return `${ORIGIN}/${file.split("/").map(encodeURIComponent).join("/")}${page.slice(file.length)}`; };
  /** What the engine picked, not the project's settings: such a page may need what is not here. */
  const picked = new Set(more.also), isPicked = (p: string) => more.guessed === true || picked.has(p);
  for (const n of more.notes ?? []) now.notes.add(n);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  // Started again once: on a busy computer the first start may run out of time.
  const browser = await chromium.launch().catch(() => chromium.launch());
  const context = async (l: Look, read: Read) => {
    const ctx = await browser.newContext({ viewport: { width: l.view.width, height: l.view.height }, colorScheme: l.scheme, isMobile: l.view.mobile, hasTouch: l.view.mobile, permissions: ["clipboard-read", "clipboard-write"] });
    await serve(ctx, read, entry);
    return ctx;
  };
  /** Opens `pages` in each of `looks`; one that never loads is not opened again. */
  const open = async (pages: readonly string[], looks: readonly Look[], read: Read, to: Findings, shot?: (page: string, l: Look) => string) => {
    const stuck = new Set<string>();
    for (const l of looks) {
      const ctx = await context(l, read);
      try {
        for (const p of pages) if (!stuck.has(p) && !(await look(ctx, { url: url(p.startsWith("#") ? entry + p : p), name: p, l, to, ...(shot ? { shot: shot(p, l) } : {}) }))) stuck.add(p);
      } finally { await ctx.close(); }
    }
  };
  try {
    const { pages, shells } = await toOpen(browser, disk, entry, more, now);
    const shot = (name: string, l: Look) => { const f = path.join(out, `${name}-${l.view.name}-${l.scheme}.png`); if (!shots.includes(f)) shots.push(f); return f; };
    await open(pages, LOOKS, disk, now, (p, l) => shot(p === entry ? "home" : slug(p.replace(/^#\/?/, "")), l));
    /** The page each state was tried on. */
    const tried = new Map<string, string>();
    for (const [n, s] of (more.screens ?? []).entries()) {
      const page = !s.page ? entry : s.page.startsWith("#") ? entry + s.page : (await disk(fileOf(s.page))) ? s.page : path.posix.join(path.posix.dirname(entry), s.page);
      const name = `screen ${n + 1} "${s.name}"`, line = `Screen ${n + 1} "${s.name}"`;
      if (shells.has(fileOf(page))) { now.notes.add(`${line} was not tried: ${fileOf(page)} does not open by itself`); continue; }
      if (isPicked(fileOf(page))) for (const x of [name, page]) picked.add(x);
      tried.set(name, page);
      screens.push(`${line} on ${page}: ${screenText(s)}.`);
      for (const l of USED) {
        const ctx = await context(l, disk);
        let stopped: string | null = null, loaded = true;
        try {
          loaded = await look(ctx, { url: url(page), name, l, to: now, shot: shot(`screen-${n + 1}-${slug(s.name)}`, l), steps: s.steps.length, use: async (p, boxes) => { stopped = await play(p, s, boxes); } });
        } finally { await ctx.close(); }
        if (!loaded) break;
        if (!stopped) continue;
        // What works on a desktop and not on a phone may sit behind a menu there: for a person to look at.
        if (l.view.mobile) now.notes.add(`On a phone only: ${line}: ${stopped}`);
        else { now.add(`${line}: ${stopped}`, page, at(l)); break; }
      }
    }
    // A file git ignores is made by the project's own build, which nobody ran here.
    for (const { page, file } of now.missing) if (isPicked(page) && !now.needs.has(page) && (await ignored(dir, file, entry))) now.needs.set(page, file);
    for (const [name, page] of tried) if (now.needs.has(name) && !now.needs.has(page)) now.needs.set(page, now.needs.get(name)!);
    const known = new Set<string>();
    if (more.before && now.faults.size) {
      const then = new Findings();
      await open([...new Set([...pages, ...tried.values()])], LOOKS, inCommit(dir, more.before), then);
      for (const what of then.faults.keys()) known.add(what);
    }
    const problems: string[] = [], notes = [...now.notes];
    for (const [what, f] of now.faults) {
      const [first] = f.pages, missing = [...f.pages].every((p) => isPicked(p) && now.needs.has(p)) && `${first} asks for ${now.needs.get(first!)}`;
      if (known.has(what)) notes.push(`There before this change: ${said(what, f)}`);
      else if (missing) notes.push(`${missing}, which this browser has not got, so this may be no fault: ${said(what, f)}`);
      else problems.push(said(what, f));
    }
    return { problems, notes, pages, screens, shots: shots.filter((f) => existsSync(f)) };
  } finally {
    await browser.close();
  }
}

/** Whether git ignores the file a page asked for (`/dist/app.js`), looked up as `serve` does. */
async function ignored(dir: string, file: string, entry: string): Promise<boolean> {
  const rel = decodeURIComponent(file).replace(/^\/+/, ""), names = [rel, path.posix.join(path.posix.dirname(entry), rel)];
  const p = Bun.spawn(["git", "check-ignore", "--no-index", "--", ...names], { cwd: dir, stdout: "ignore", stderr: "ignore", stdin: "ignore" });
  return (await p.exited) === 0;
}
/**
 * The pages to open: the entry with the in-app links it shows (`#...`), and the pages the change wrote. A page the engine
 * picked must open by itself; `shells`: those that do not.
 */
async function toOpen(browser: Browser, read: Read, entry: string, more: With, to: Findings): Promise<{ pages: string[]; shells: Set<string> }> {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }), out: string[] = [], shells = new Set<string>();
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

if (import.meta.main) {
  const o = args(process.argv.slice(2));
  if (!o.dir || !o.entry || !o.out) {
    console.log("Usage: bun apps/engine/tools/browser-check.ts --dir <project> --entry <file> --out <folder> [--with <file.json>]");
    process.exit(3);
  }
  try {
    if (!existsSync(path.join(o.dir, o.entry))) throw new Error(`${o.entry} does not exist in the project.`);
    const r = await browserCheck(o.dir, o.entry, o.out, o.with ? (JSON.parse(readFileSync(o.with, "utf8")) as With) : {});
    // Problems last: the log and the agents get the end of a long report.
    if (r.pages.length) console.log(`Opened ${r.pages.length} page(s) (${r.pages.join(", ")}) at desktop 1440px and phone 390px, light and dark: ${r.shots.length} screenshots.`);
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
