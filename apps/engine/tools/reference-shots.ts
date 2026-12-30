/**
 * Pictures of public web pages for the UI/UX Designer (docs/aidlc/rancangan-agent-produk.md, "Referensi dari internet"). Run by
 * the engine as a child process:
 *
 *   bun apps/engine/tools/reference-shots.ts --list <file.json: ["https://..."]> --out <folder>
 *
 * The pages are strangers' and the addresses came from an agent, so the browser itself reaches nothing: it can look up no
 * name, and each request it makes is answered here, by a GET that goes only to a public address. The address is looked up and
 * checked, then that very one is connected to, at every redirect again: a name that points at this computer or its network,
 * now or a moment later, gets nowhere. No sign-in, cookie of ours, download or form; a page that asks for a password or refuses
 * is left out, never worked around. Last stdout line: the report as JSON.
 */
import { lookup } from "node:dns/promises";
import { mkdirSync, readFileSync } from "node:fs";
import https from "node:https";
import path from "node:path";
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";
import { chromium, type Browser } from "playwright-core";

export interface ShotReport { shots: { url: string; files: string[] }[]; skipped: { url: string; why: string }[] }
interface Got { status: number; type: string; body: Buffer; location?: string }
/** One GET without following a redirect; throws when the address may not be reached. */
export type Get = (url: string, headers: Record<string, string>) => Promise<Got>;

const VIEWS = [{ name: "desktop", width: 1440, height: 1600, mobile: false }, { name: "phone", width: 390, height: 1400, mobile: true }] as const;
const HOPS = 5, GET_MS = 12_000, PAGE_MS = 25_000, SETTLE_MS = 1_500, MAX_BYTES = 12_000_000, AT_ONCE = 3;

/** A site by https and a name with a dot; never an address in numbers, another port or a name of a local network. */
export function publicName(u: string): boolean {
  if (!URL.canParse(u)) return false;
  const { protocol, hostname: h, username, password, port } = new URL(u);
  return protocol === "https:" && !username && !password && !port && /\.[a-z][a-z0-9-]+\.?$/i.test(h) && !/\.(local|localhost|internal|intranet|lan|home|corp|test|arpa)\.?$/i.test(h);
}
/** An address on the internet: no private, loopback, link-local, shared, multicast or reserved one, also not wrapped in IPv6. */
export function publicAddress(ip: string): boolean {
  if (/^\d+\.\d+\.\d+\.\d+$/.test(ip)) {
    const [a, b, c] = ip.split(".").map(Number) as [number, number, number, number];
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32)
      || (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)))) || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || (a === 203 && b === 0 && c === 113));
  }
  // Of IPv6 only 2000::/3 is the internet; in it 6to4 (2002) and Teredo (2001:0) carry an IPv4 address, 2001:db8 is for documents.
  const [a = "", b = ""] = ip.toLowerCase().split(":"), first = parseInt(a, 16);
  return first >= 0x2000 && first <= 0x3fff && first !== 0x2002 && !(first === 0x2001 && (b === "" || parseInt(b, 16) === 0 || parseInt(b, 16) === 0xdb8));
}

const unpack = (b: Buffer, how: string) => (how === "gzip" ? gunzipSync(b, { maxOutputLength: MAX_BYTES }) : how === "br" ? brotliDecompressSync(b, { maxOutputLength: MAX_BYTES }) : how === "deflate" ? inflateSync(b, { maxOutputLength: MAX_BYTES }) : b);
export const publicGet: Get = async (url, headers) => {
  if (!publicName(url)) throw new Error("not a public https address");
  const u = new URL(url), found = await lookup(u.hostname, { all: true });
  if (!found.length || !found.every((f) => publicAddress(f.address))) throw new Error("it points at a private network");
  const to = (found.find((f) => f.family === 4) ?? found[0]!).address;
  return new Promise<Got>((ok, no) => {
    // Connected to the address just checked, by name only for the certificate: a second look-up could answer another one.
    const q = https.request({ host: to, servername: u.hostname, port: 443, path: u.pathname + u.search, method: "GET", headers: { ...headers, host: u.hostname, "accept-encoding": "identity" }, timeout: GET_MS }, (r) => {
      const parts: Buffer[] = [];
      let size = 0;
      r.on("data", (d: Buffer) => { size += d.length; if (size > MAX_BYTES) q.destroy(new Error("it is too large")); else parts.push(d); });
      r.on("error", no);
      r.on("end", () => {
        try {
          const body = Buffer.concat(parts), how = String(r.headers["content-encoding"] ?? "");
          ok({ status: r.statusCode ?? 0, type: String(r.headers["content-type"] ?? ""), body: unpack(body, how), ...(r.headers.location ? { location: r.headers.location } : {}) });
        } catch (e) { no(e as Error); }
      });
    });
    const late = setTimeout(() => q.destroy(new Error("it took too long")), GET_MS);
    q.on("close", () => clearTimeout(late));
    q.on("timeout", () => q.destroy(new Error("it took too long")));
    q.on("error", no);
    q.end();
  });
};
/** A GET with its redirects, each checked like the first; `url` is where it ended. */
async function follow(get: Get, url: string, headers: Record<string, string>): Promise<Got & { url: string }> {
  for (let i = 0, at = url; i <= HOPS; i++) {
    if (!publicName(at)) throw new Error("not a public https address");
    const r = await get(at, headers);
    if (r.status < 300 || r.status > 399 || !r.location) return { ...r, url: at };
    at = new URL(r.location, at).href;
  }
  throw new Error("it redirects too often");
}

async function shoot(browser: Browser, url: string, n: number, out: string, get: Get, agent: string): Promise<string[]> {
  const files: string[] = [];
  const first = await follow(get, url, { accept: "text/html,*/*;q=0.8", "accept-language": "en", "user-agent": agent });
  if (first.status >= 400) throw new Error(`it answered ${first.status}`);
  if (!/text\/html|application\/xhtml/.test(first.type)) throw new Error("it is no web page");
  for (const v of VIEWS) {
    const ctx = await browser.newContext({ viewport: { width: v.width, height: v.height }, isMobile: v.mobile, hasTouch: v.mobile, acceptDownloads: false, serviceWorkers: "block", colorScheme: "light", permissions: [],
      // Many sites choose the phone's layout by the browser's name; it still says it is headless.
      userAgent: v.mobile ? agent.replace(/\([^)]*\)/, "(Linux; Android 10; K)").replace(" Safari/", " Mobile Safari/") : agent });
    try {
      await ctx.route("**/*", async (route) => {
        const q = route.request();
        try {
          if (q.method() !== "GET") return await route.abort("blockedbyclient");
          const h = q.headers(), r = await follow(get, q.url(), { accept: h.accept ?? "*/*", "user-agent": h["user-agent"] ?? "", "accept-language": "en", ...(h.referer ? { referer: h.referer } : {}) });
          await route.fulfill({ status: r.status, headers: { ...(r.type ? { "content-type": r.type } : {}), "access-control-allow-origin": "*" }, body: r.body });
        } catch { await route.abort("blockedbyclient").catch(() => {}); }
      });
      const page = await ctx.newPage();
      page.on("dialog", (d) => { d.dismiss().catch(() => {}); });
      page.on("popup", (p) => { p.close().catch(() => {}); });
      await page.goto(first.url, { waitUntil: "domcontentloaded", timeout: PAGE_MS });
      await page.waitForLoadState("load", { timeout: 10_000 }).catch(() => {});
      await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {}); // photos that come after the page
      await page.waitForTimeout(SETTLE_MS);
      const seen = await page.evaluate<{ text: number; password: boolean }>(`({ text: (document.body ? document.body.innerText.trim().length : 0), password: [...document.querySelectorAll("input[type=password]")].some((e) => e.getClientRects().length > 0) })`);
      if (seen.password) throw new Error("it asks to sign in");
      if (seen.text < 40) throw new Error("it shows nothing without more than a visit");
      const file = `reference-${n}-${v.name}.jpg`;
      await page.screenshot({ path: path.join(out, file), type: "jpeg", quality: 80, timeout: 15_000 });
      files.push(file);
    } finally { await ctx.close(); }
  }
  return files;
}

export async function referenceShots(urls: readonly string[], out: string, get: Get = publicGet): Promise<ShotReport> {
  mkdirSync(out, { recursive: true });
  const report: ShotReport = { shots: [], skipped: [] }, waiting = urls.map((url, i) => ({ url, n: i + 1 }));
  // The browser finds no address of its own, not even a bare number: whatever `route` does not see (a socket) goes nowhere.
  const browser = await chromium.launch({ args: ["--host-resolver-rules=MAP * ~NOTFOUND", "--disable-quic", "--force-webrtc-ip-handling-policy=disable_non_proxied_udp"] });
  try {
    // It says what it is, a headless browser: a site that does not want one may refuse it.
    const blank = await browser.newPage(), agent = await blank.evaluate<string>("navigator.userAgent");
    await blank.close();
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      for (let next = waiting.shift(); next; next = waiting.shift()) {
        const { url, n } = next;
        try { report.shots.push({ url, files: await shoot(browser, url, n, out, get, agent) }); } catch (e) {
          report.skipped.push({ url, why: String((e as Error).message ?? e).split("\n")[0]!.slice(0, 160) });
        }
      }
    }));
  } finally { await browser.close(); }
  return { ...report, shots: report.shots.sort((a, b) => urls.indexOf(a.url) - urls.indexOf(b.url)) };
}

if (import.meta.main) {
  const o = process.argv.slice(2), given = (f: string) => o[o.indexOf(f) + 1] ?? "";
  if (!o.includes("--list") || !o.includes("--out")) { console.log("Usage: bun apps/engine/tools/reference-shots.ts --list <file.json> --out <folder>"); process.exit(3); }
  try {
    console.log(JSON.stringify(await referenceShots(JSON.parse(readFileSync(given("--list"), "utf8")) as string[], given("--out"))));
    process.exit(0);
  } catch (e) { console.log(String((e as Error).message ?? e).split("\n")[0]); process.exit(3); }
}
