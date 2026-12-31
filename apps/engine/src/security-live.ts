import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import type { Severity } from "@starterkit/shared/aidlc/run";
import type { ServerSettings } from "./server-pages";
import { onServer } from "./server-pages";
import { scrubbedEnv, sh } from "./proc";
import { findingLine, heavy, SCAN_COMMAND, type NewFinding, type ScanOfChange } from "./security-change";
import { cleanText } from "./security-review";

/**
 * The running app of one request, looked at from outside by OWASP ZAP (PRD 19.9, K-8): only a server the engine started itself
 * for this request on 127.0.0.1, from a clean checkout, without a key and with example data; never the live app or another address.
 * It looks at every request; it tries attacks only when the caller says so (`attack`). What the version before this change
 * shows too is nobody's fault here. Not installed or broken off, it says so, and nothing reads as clean.
 */
export interface LiveAlert { rule: string; name: string; level: Severity; cwe: string | null; method: string; path: string; param: string; attacked: boolean }
export interface ZapAsk { origin: string; pages: readonly string[]; attack: boolean; /** An empty folder of its own, removed by the caller. */ dir: string; signal?: AbortSignal }
export type ZapAnswer = { alerts: LiveAlert[] } | { why: "it is not installed on this computer" | "it failed" | "it ran out of time" };
export type Zap = (a: ZapAsk) => Promise<ZapAnswer>;

export const LIVE_COMMAND = `${SCAN_COMMAND} (the running app)`;
const LEVELS: Record<string, Severity> = { "3": "High", "2": "Medium", "1": "Low" };
const LOOK_MS = 5 * 60_000, ATTACK_MIN = 5, ATTACK_MS = LOOK_MS + ATTACK_MIN * 60_000, KEEP_MS = 7 * 86_400_000;
/** The DOM check starts a browser of its own for every page, which no worker may have open on the person's screen. */
const NEEDS_BROWSER = 40026;

/** Where ZAP stands on this computer: its folder holds one `zap-<version>.jar`, or a folder of that version does. */
export function findZap(roots: readonly string[] = [path.join(homedir(), ".local/zap"), "C:/Program Files/ZAP/Zed Attack Proxy", "/usr/share/zaproxy", "/zap"]): string | null {
  for (const root of roots) {
    if (!existsSync(root)) continue;
    const dirs = [root, ...readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(root, d.name)).sort().reverse()];
    for (const dir of dirs) { const jar = readdirSync(dir).find((f) => /^zap-\d[\d.]*\.jar$/.test(f)); if (jar) return path.join(dir, jar); }
  }
  return null;
}

/** What ZAP is told to do. JSON, which its YAML reader takes too. Everything outside `origin` is outside its scope. */
export function planOf(a: Pick<ZapAsk, "origin" | "pages" | "attack" | "dir">): object {
  const own = `${a.origin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(/.*)?(\\?.*)?`, pages = [...new Set(a.pages.map((p) => new URL(p, a.origin)).filter((u) => u.origin === a.origin).map((u) => { u.hash = ""; return u.href; }))];
  return {
    env: { contexts: [{ name: "app", urls: [a.origin], includePaths: [own] }], parameters: { failOnError: true, progressToStdout: true } },
    jobs: [
      ...(pages.length ? [{ type: "requestor", requests: pages.map((url) => ({ url, method: "GET" })) }] : []),
      { type: "spider", parameters: { context: "app", maxDuration: 1 } },
      { type: "passiveScan-wait", parameters: { maxDuration: 2 } },
      ...(a.attack ? [{ type: "activeScan", parameters: { context: "app", maxScanDurationInMins: ATTACK_MIN, threadPerHost: 2 }, policyDefinition: { rules: [{ id: NEEDS_BROWSER, threshold: "off" }] } }] : []),
      { type: "report", parameters: { template: "traditional-json", reportDir: a.dir, reportFile: "report.json" } },
    ],
  };
}

const text = (x: unknown) => (typeof x === "string" ? x : "");
/** Its report, without what only informs. What the app answered (`evidence`) is left out: it may hold anything. */
export function readReport(json: string, origin: string): LiveAlert[] | null {
  let sites: unknown;
  try { sites = (JSON.parse(json) as { site?: unknown }).site; } catch { return null; }
  if (!Array.isArray(sites)) return null;
  return (sites as { alerts?: Record<string, unknown>[] }[]).flatMap((s) => s.alerts ?? []).flatMap((a) => {
    const level = LEVELS[text(a.riskcode)];
    if (!level) return [];
    const common = { rule: text(a.pluginid), name: cleanText(text(a.name), 160), level, cwe: Number(a.cweid) > 0 ? `CWE-${Number(a.cweid)}` : null };
    return (Array.isArray(a.instances) ? a.instances as Record<string, unknown>[] : []).flatMap((i) => {
      if (!URL.canParse(text(i.uri))) return [];
      const at = new URL(text(i.uri));
      return at.origin === origin ? [{ ...common, method: cleanText(text(i.method), 10) || "GET", path: cleanText(at.pathname, 200), param: cleanText(text(i.param), 80), attacked: text(i.attack) !== "" }] : [];
    });
  });
}

export const realZap: Zap = async (a) => {
  const jar = findZap(), java = Bun.which("java");
  if (!jar || !java) return { why: "it is not installed on this computer" };
  const plan = path.join(a.dir, "plan.yaml"), report = path.join(a.dir, "report.json");
  writeFileSync(plan, JSON.stringify(planOf(a)));
  // `-silent`, `-notel`: it asks nothing of the internet and tells nobody it ran. Its settings live and go with `dir`.
  const r = await sh([java, "-Xmx512m", "-jar", jar, "-dir", path.join(a.dir, "home"), "-silent", "-notel", "-cmd", "-autorun", plan], path.dirname(jar), a.attack ? ATTACK_MS : LOOK_MS, scrubbedEnv(), { signal: a.signal, group: true });
  if (r.stopped) return { why: "it ran out of time" };
  const alerts = existsSync(report) ? readReport(readFileSync(report, "utf8"), a.origin) : null;
  return alerts ? { alerts } : { why: "it failed" };
};

/** A weakness of the whole app (a header it never sends) is one, whatever page shows it; an attack that worked is one of its page and field. */
const keyOf = (a: LiveAlert) => (a.attacked ? [a.rule, a.method, a.path.replace(/\/(\d+|[0-9a-f]{8}-[0-9a-f-]{27,})(?=\/|$)/gi, "/*"), a.param] : [a.rule, a.param]).join("|");
const once = (list: readonly LiveAlert[]) => [...Map.groupBy(list, keyOf).values()];
const findingOf = (same: readonly LiveAlert[]): NewFinding => ({
  level: same[0]!.level, kind: "code", says: same[0]!.name, refs: same[0]!.cwe ? [same[0]!.cwe] : [], tool: "OWASP ZAP",
  places: [...new Set(same.map((a) => `${a.method} ${a.path}${a.param ? ` (${a.param})` : ""}`))].slice(0, 5).map((file) => ({ file, line: null, commit: null })),
});

export interface LiveScan {
  repo: string; home: string; id: number; pollMs: number; signal?: AbortSignal; zap: Zap;
  /** The version to look at, how it starts, and the version before the change. */
  sha: string; settings: ServerSettings; base: string;
  /** Pages the plan names, beside the ones it finds from the first page on. */
  pages: readonly string[];
  attack: boolean;
  /** The request fixes a report's findings, and no Security Engineer is there to weigh: a new one goes back at once. */
  back: boolean;
  /** A folder of its own, removed at the end, and where what a commit showed is kept for the next round. */
  dir: string; keep: string;
}

export async function scanLive(o: LiveScan): Promise<ScanOfChange> {
  const t0 = performance.now(), found: NewFinding[] = [], notes: string[] = [];
  let left: string | null = null;
  /** Both versions the same way: an attack makes an app show more, which would else look new. */
  const look = async (sha: string): Promise<ZapAnswer | null> => {
    const dir = path.join(o.dir, sha.slice(0, 12));
    mkdirSync(dir, { recursive: true });
    return onServer(o, sha, o.settings.read, async (app) => (app.healthy ? o.zap({ origin: new URL(app.url).origin, pages: o.pages, attack: o.attack, dir, signal: o.signal }) : null), (said) => { left = said; });
  };
  /** The keys of the version before the change; null: it can't be told. Kept, since every round of every request on that commit asks the same. */
  const earlier = async (): Promise<Set<string> | null> => {
    const file = path.join(o.keep, `live-${o.base}-${o.attack ? "attack" : "look"}.json`);
    try { return new Set(JSON.parse(readFileSync(file, "utf8")) as string[]); } catch { /* not looked at yet */ }
    const r = await look(o.base).catch((e: unknown) => { if (o.signal?.aborted) throw e; return null; });
    if (!r || "why" in r) return null;
    const keys = [...new Set(r.alerts.map(keyOf))];
    mkdirSync(o.keep, { recursive: true });
    for (const f of readdirSync(o.keep)) if (f.startsWith("live-") && Date.now() - statSync(path.join(o.keep, f)).mtimeMs > KEEP_MS) rmSync(path.join(o.keep, f), { force: true });
    writeFileSync(file, JSON.stringify(keys));
    return new Set(keys);
  };
  const end = (said: string[], exit = 0): ScanOfChange => ({
    command: { command: LIVE_COMMAND, exit, ms: Math.max(1, Math.round(performance.now() - t0)), tail: [...said, ...notes, ...(left ? [left] : [])].join("\n") }, security: { found, still: [], untold: [] },
  });
  try {
    const r = await look(o.sha);
    o.signal?.throwIfAborted();
    if (!r) return end(["NOTE Not checked for security: the running app, because its own server did not start here."]);
    if ("why" in r) return end([`NOTE Not checked for security: the running app, because of OWASP ZAP: ${r.why}.`]);
    const all = once(r.alerts), serious = all.filter((a) => heavy(a[0]!));
    // Without anything serious nothing has to be compared, and the version before this change is not started.
    const had = serious.length ? await earlier() : new Set<string>();
    o.signal?.throwIfAborted();
    // Not comparable: an attack that worked is told all the same, since somebody can use it; a missing header is only said.
    const fresh = serious.filter((a) => (had ? !had.has(keyOf(a[0]!)) : a[0]!.attacked));
    found.push(...fresh.map(findingOf));
    if (!had) notes.push(`NOTE What the app showed before this change could not be seen, so what may have been there already (${serious.length - fresh.length}) is not called new.`);
    else if (serious.length > fresh.length) notes.push(`NOTE There before this change: ${serious.length - fresh.length} more.`);
    notes.push("NOTE Only pages that open without signing in were looked at.");
    const lines = found.map(findingLine), how = o.attack ? "looked at the running app and tried known attacks on it" : "looked at the running app, without attacking it";
    return end([`OWASP ZAP ${how}. ${lines.length ? `This change brings in ${lines.length} new:\n${lines.join("\n")}` : "It sees nothing new of Medium or higher."}`, ...(o.back ? lines.map((l) => `PROBLEM New: ${l}`) : [])], o.back && lines.length ? 1 : 0);
  } catch (e) {
    if (o.signal?.aborted) throw e;
    return end(["NOTE The security scan of the running app broke off, so nothing was checked by it."]);
  } finally { rmSync(o.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
}
