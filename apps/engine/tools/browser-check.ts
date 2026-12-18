/**
 * The browser check (owner, 18 Dec 2026: QA said PASS on a page that showed "null"; nobody had opened it). Run by the engine
 * after green CI as a child process, like a CI command:
 *
 *   bun apps/engine/tools/browser-check.ts --dir <project> --entry index.html --out <screenshot folder>
 *
 * It opens the project's page in headless Chromium at desktop (1440 x 900) and phone (390 x 844) size, light and dark, on
 * the entry and on every in-app link the entry shows (`#/...`), and fails on what a person would see at once: a script
 * error, a console error, a file of the project that does not load, text such as "null", "undefined", "NaN" or
 * "[object Object]" on screen, or a page wider than the screen. It saves a full-page screenshot of each, for QA to look at.
 *
 * No HTTP listener (AGENTS.md §1): the project's files reach the browser through Playwright's request routing on a made-up
 * origin, and every request to anywhere else is blocked, so the page's code can reach nothing outside the project.
 * Last stdout line: the report as JSON. Exit 0 clean, 1 problems found, 3 the check could not run.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { chromium, type Browser, type BrowserContext } from "playwright-core";

export interface BrowserReport { problems: string[]; notes: string[]; pages: string[]; shots: string[] }

const ORIGIN = "http://app.aidlc.test";
const TYPES: Record<string, string> = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp",
  ".ico": "image/x-icon", ".woff2": "font/woff2", ".woff": "font/woff", ".txt": "text/plain",
};
const VIEWS = [
  { name: "desktop", width: 1440, height: 900, mobile: false },
  { name: "phone", width: 390, height: 844, mobile: true },
] as const;
const SCHEMES = ["light", "dark"] as const;
const MAX_PAGES = 12;
/** Words a template prints when a value is missing; matched as whole words in the text a person sees. */
const STRAY = /(?:^|[^\p{L}\p{N}_])(null|undefined|NaN|\[object Object\])(?=$|[^\p{L}\p{N}_])/u;

function args(argv: string[]): Record<string, string> {
  const o: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 2) if (argv[i]?.startsWith("--")) o[argv[i]!.slice(2)] = argv[i + 1] ?? "";
  return o;
}
/**
 * What runs inside the page, as text: the engine has no DOM types (it never runs in a browser), and code that only the
 * browser runs keeps it that way. In-app links are `#...` links that point at no element on the page (not a skip link);
 * the screen text is what a person sees (innerText leaves out hidden parts); the width compares the page with the layout
 * viewport, which a phone's zoom-out does not widen.
 */
const IN_APP_LINKS = `[...document.querySelectorAll("a[href^='#']")].map((a) => a.getAttribute("href") ?? "").filter((h) => h.length > 1 && !document.getElementById(h.slice(1)))`;
const SCREEN_TEXT = `document.body ? document.body.innerText : ""`;
const TOO_WIDE = `document.documentElement.scrollWidth - document.documentElement.clientWidth`;
const slug = (hash: string) => (hash.replace(/^#\/?/, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "home").slice(0, 40);
const short = (s: string, n = 160) => { const t = s.replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 3)}...` : t; };

/** Serves the project's files to one browser context: only under `dir`, only on ORIGIN; everything else is blocked. */
async function serve(ctx: BrowserContext, dir: string, notes: Set<string>) {
  const root = path.resolve(dir);
  await ctx.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== ORIGIN) {
      if (!url.protocol.startsWith("data") && !url.protocol.startsWith("blob")) notes.add(`Blocked a request outside the project: ${short(url.href, 120)}`);
      return route.abort("blockedbyclient");
    }
    const file = path.resolve(root, `.${decodeURIComponent(url.pathname)}`);
    if (!file.startsWith(root + path.sep) && file !== root) return route.fulfill({ status: 403, body: "outside the project" });
    if (!existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "not found" });
    return route.fulfill({ status: 200, contentType: TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream", body: readFileSync(file) });
  });
}

/** The in-app links the entry shows: `#...` links that do not point at an element on the page (a skip link). */
async function discover(browser: Browser, dir: string, entry: string, notes: Set<string>): Promise<string[]> {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    await serve(ctx, dir, notes);
    const page = await ctx.newPage();
    await page.goto(`${ORIGIN}/${entry}`, { waitUntil: "load" });
    await page.waitForTimeout(400);
    const hashes = await page.evaluate<string[]>(IN_APP_LINKS);
    return [...new Set(hashes)].slice(0, MAX_PAGES);
  } finally {
    await ctx.close();
  }
}

/**
 * The same fault on many pages and sizes is one thing to fix: one line per fault, naming every page and size it showed on.
 * `found` maps a fault to the pages and the sizes it was seen on, in the order they were checked.
 */
function grouped(found: Map<string, { pages: Set<string>; where: Set<string> }>, all: number): string[] {
  return [...found].map(([what, f]) => {
    const where = f.where.size === all ? "every size and theme" : [...f.where].join("; ");
    return `${what}. Seen on ${[...f.pages].join(", ")} (${where})`;
  });
}

export async function browserCheck(dir: string, entry: string, out: string): Promise<BrowserReport> {
  const notes = new Set<string>(), shots: string[] = [];
  const found = new Map<string, { pages: Set<string>; where: Set<string> }>();
  const add = (what: string, page: string, where: string) => {
    const f = found.get(what) ?? { pages: new Set<string>(), where: new Set<string>() };
    f.pages.add(page); f.where.add(where); found.set(what, f);
  };
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  try {
    const pages = ["", ...(await discover(browser, dir, entry, notes))];
    for (const view of VIEWS) {
      for (const scheme of SCHEMES) {
        const where = `${view.name} ${view.width}px, ${scheme}`;
        const ctx = await browser.newContext({ viewport: { width: view.width, height: view.height }, colorScheme: scheme, isMobile: view.mobile, hasTouch: view.mobile });
        try {
          await serve(ctx, dir, notes);
          for (const hash of pages) {
            const name = hash || entry;
            const page = await ctx.newPage();
            page.on("pageerror", (e) => add(`Script error: ${short(e.message)}`, name, where));
            page.on("console", (m) => { if (m.type() === "error") add(`Console error: ${short(m.text())}`, name, where); });
            page.on("response", (r) => { if (r.url().startsWith(ORIGIN) && r.status() >= 400) add(`A file of the project did not load: ${new URL(r.url()).pathname} answered ${r.status()}`, name, where); });
            await page.goto(`${ORIGIN}/${entry}${hash}`, { waitUntil: "load" });
            await page.waitForTimeout(400);
            const text = await page.evaluate<string>(SCREEN_TEXT);
            for (const line of text.split("\n")) {
              const m = STRAY.exec(line);
              if (m) add(`The word "${m[1]}" shows on screen, in the line "${short(line, 100)}": a missing value printed as text`, name, where);
            }
            const wide = await page.evaluate<number>(TOO_WIDE);
            if (wide > 1) add("The page is wider than the screen: the whole page scrolls sideways", name, `${where}, ${wide}px too wide`);
            const file = path.join(out, `${slug(hash)}-${view.name}-${scheme}.png`);
            await page.screenshot({ path: file, fullPage: true });
            shots.push(file);
            await page.close();
          }
        } finally {
          await ctx.close();
        }
      }
    }
    return { problems: grouped(found, VIEWS.length * SCHEMES.length), notes: [...notes], pages: pages.map((h) => h || entry), shots };
  } finally {
    await browser.close();
  }
}

if (import.meta.main) {
  const o = args(process.argv.slice(2));
  if (!o.dir || !o.entry || !o.out) {
    console.log("Usage: bun apps/engine/tools/browser-check.ts --dir <project> --entry <file> --out <folder>");
    process.exit(3);
  }
  try {
    if (!existsSync(path.join(o.dir, o.entry))) throw new Error(`${o.entry} does not exist in the project.`);
    const r = await browserCheck(o.dir, o.entry, o.out);
    console.log(`Opened ${r.pages.length} page(s) (${r.pages.join(", ")}) at desktop 1440px and phone 390px, light and dark: ${r.shots.length} screenshots.`);
    for (const p of r.problems) console.log(`PROBLEM ${p}`);
    for (const n of r.notes) console.log(`NOTE ${n}`);
    if (!r.problems.length) console.log("No problem found on screen.");
    console.log(JSON.stringify(r));
    process.exit(r.problems.length ? 1 : 0);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.log(`The browser check could not run: ${short(msg, 400)}${/Executable doesn't exist|browserType\.launch/.test(msg) ? " (install the browser once: bunx playwright install chromium)" : ""}`);
    console.log(JSON.stringify({ problems: [], notes: [], pages: [], shots: [], error: short(msg, 400) }));
    process.exit(3);
  }
}
