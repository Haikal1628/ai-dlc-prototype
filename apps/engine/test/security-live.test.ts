import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { SecurityFixes } from "@starterkit/shared/aidlc/security-check";
import type { Viewer } from "@starterkit/shared/aidlc/run";
import type { BrowserRun } from "../src/browser";
import { Engine } from "../src/engine";
import { git, head } from "../src/git";
import { findZap, LIVE_COMMAND, planOf, readReport, scanLive, type LiveAlert, type Zap, type ZapAsk } from "../src/security-live";
import type { ChangeScanners } from "../src/security-change";
import { serverSettings } from "../src/server-pages";
import { stubAgents, type StubScript } from "../src/stub";
import { freshProject, stopServers } from "./helpers";

/** PRD 19.9, K-8: the running app of a request, looked at by a ZAP of these tests' own. The real one is never started here. */
setDefaultTimeout(180_000);
afterAll(stopServers, 120_000);

/** Answers with its own source, so the fake below knows which version runs. */
const APP = (body: string) => `const body = ${JSON.stringify(body)};\nBun.serve({ hostname: process.env.HOST, port: Number(process.env.PORT), fetch: () => new Response(body) });\n`;
const alert = (o: Partial<LiveAlert> = {}): LiveAlert => ({ rule: "40012", name: "Cross Site Scripting (Reflected)", level: "High", cwe: "CWE-79", method: "GET", path: "/cari", param: "kata", attacked: true, ...o });
const HEADER = alert({ rule: "10038", name: "Content Security Policy (CSP) Header Not Set", level: "Medium", cwe: "CWE-693", path: "/", param: "", attacked: false });
/** Sees a word in what the app answers as a weakness: `xss` only when it may attack. */
function fakeZap(asks: ZapAsk[] = []): Zap {
  return async (a) => {
    asks.push({ ...a });
    const body = await (await fetch(a.origin)).text();
    return { alerts: [...(body.includes("nocsp") ? [HEADER, { ...HEADER, path: "/lain" }] : []), ...(a.attack && body.includes("xss") ? [alert()] : []), ...(body.includes("minor") ? [alert({ rule: "1", level: "Low", attacked: false })] : [])] };
  };
}
async function project(name: string, app: string, server = true) {
  const dir = await freshProject(name), file = path.join(dir, ".aidlc/project.json"), cfg = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  mkdirSync(path.join(dir, "deploy"), { recursive: true });
  writeFileSync(path.join(dir, "deploy/serve.ts"), 'await import("../src/app.ts");\n');
  if (server) cfg.deploy = { preview: { command: ["bun", "deploy/serve.ts"], health: "/health" }, healthTimeoutSec: 20 };
  writeFileSync(file, JSON.stringify(cfg, null, 2));
  return { dir, base: await put(dir, app) };
}
const put = async (dir: string, app: string) => {
  writeFileSync(path.join(dir, "src/app.ts"), app);
  await git(dir, "add", "-A"); await git(dir, "commit", "-qm", "the app");
  return head(dir);
};
const scan = async (dir: string, base: string, sha: string, zap: Zap, more: { attack?: boolean; back?: boolean } = {}) =>
  scanLive({ repo: dir, home: `${dir}-home`, id: 1, pollMs: 100, zap, sha, base, settings: (await serverSettings(dir, base, sha))!, pages: [], attack: true, back: false, dir: `${dir}-live`, keep: `${dir}-keep`, ...more });

describe("what ZAP is told and what is read back", () => {
  test("only the engine's own server is in its scope; attacks only when asked; the check that opens a browser is off", () => {
    const plan = (attack: boolean) => planOf({ origin: "http://127.0.0.1:4100", pages: ["jobs?id=1", "/jobs?id=1", "http://evil.test/x", "http://127.0.0.1:9/x"], attack, dir: "C:/x" }) as { env: { contexts: { urls: string[]; includePaths: string[] }[] }; jobs: { type: string; requests?: { url: string }[]; policyDefinition?: unknown }[] };
    const [ctx] = plan(false).env.contexts, own = new RegExp(`^${ctx!.includePaths[0]!}$`);
    expect(ctx!.urls).toEqual(["http://127.0.0.1:4100"]);
    expect(["http://127.0.0.1:4100", "http://127.0.0.1:4100/a?b=1"].every((u) => own.test(u))).toBe(true);
    expect(["http://127.0.0.1:41000/", "http://127x0.0.1:4100/", "http://127.0.0.1:4100.evil.test/", "http://127.0.0.1:4100@evil.test/"].some((u) => own.test(u))).toBe(false);
    expect(plan(false).jobs.map((j) => j.type)).toEqual(["requestor", "spider", "passiveScan-wait", "report"]);
    expect(plan(false).jobs[0]!.requests!.map((r) => r.url)).toEqual(["http://127.0.0.1:4100/jobs?id=1"]);
    expect(plan(true).jobs.map((j) => j.type)).toContain("activeScan");
    expect(JSON.stringify(plan(true))).toContain('"id":40026,"threshold":"off"');
  });
  test("its report: kind, page and field; never what the app answered or was sent, nor another address", () => {
    const one = (o: object) => ({ pluginid: "40012", name: "Cross Site Scripting (Reflected)", riskcode: "3", cweid: "79", instances: [{ uri: "http://127.0.0.1:4100/cari?kata=RAHASIA", method: "GET", param: "kata", attack: "<x>", evidence: "RAHASIA", otherinfo: "RAHASIA" }], ...o });
    const text = JSON.stringify({ site: [{ alerts: [one({}), one({ riskcode: "0" }), one({ instances: [{ uri: "http://other.test/", method: "GET", param: "", attack: "" }] })] }] });
    expect(readReport(text, "http://127.0.0.1:4100")).toEqual([alert()]);
    expect(JSON.stringify(readReport(text, "http://127.0.0.1:4100"))).not.toContain("RAHASIA");
    expect(readReport("{", "http://127.0.0.1:4100")).toBeNull();
    expect(readReport("{}", "http://127.0.0.1:4100")).toBeNull();
  });
  test("where it stands: its newest version, or nowhere", async () => {
    const dir = `${await freshProject("zap-where")}-zap`;
    for (const v of ["2.16.0", "2.17.1"]) { mkdirSync(path.join(dir, `ZAP_${v}`), { recursive: true }); writeFileSync(path.join(dir, `ZAP_${v}`, `zap-${v}.jar`), ""); }
    expect(findZap([`${dir}-none`, dir])).toBe(path.join(dir, "ZAP_2.17.1", "zap-2.17.1.jar"));
    expect(findZap([`${dir}-none`])).toBeNull();
  });
});

describe("the running app of a change (K-8)", () => {
  test("only what the change brought in counts; what was there is said, and is asked of the version before it only once", async () => {
    const { dir, base } = await project("live-new", APP("nocsp")), at = await put(dir, APP("nocsp xss")), asks: ZapAsk[] = [], zap = fakeZap(asks);
    const x = await scan(dir, base, at, zap);
    expect(x.command).toMatchObject({ command: LIVE_COMMAND, exit: 0 });
    expect(x.security.found).toEqual([{ level: "High", kind: "code", says: "Cross Site Scripting (Reflected)", refs: ["CWE-79"], tool: "OWASP ZAP", places: [{ file: "GET /cari (kata)", line: null, commit: null }] }]);
    expect(x.command.tail).toContain("NOTE There before this change: 1 more.");
    expect(asks.every((a) => /^http:\/\/127\.0\.0\.1:\d+$/.test(a.origin))).toBe(true);
    expect(asks).toHaveLength(2);
    // Its servers are stopped and its folder is gone.
    for (const a of asks) expect(await fetch(a.origin).then(() => "up", () => "gone")).toBe("gone");
    expect(existsSync(`${dir}-live`)).toBe(false);
    expect((await scan(dir, base, at, zap)).security.found).toHaveLength(1);
    expect(asks).toHaveLength(3);
  });
  test("nothing serious: the version before is not started; without attacks none is tried", async () => {
    const { dir, base } = await project("live-calm", APP("")), at = await put(dir, APP("xss minor")), asks: ZapAsk[] = [];
    const x = await scan(dir, base, at, fakeZap(asks), { attack: false });
    expect(x.security.found).toEqual([]);
    expect(x.command.tail).toContain("without attacking it. It sees nothing new of Medium or higher.");
    expect(asks.map((a) => a.attack)).toEqual([false]);
  });
  test("a version before that can't be seen: a missing header is not called new, an attack that worked is told", async () => {
    const { dir, base } = await project("live-old-dead", "process.exit(3);\n"), at = await put(dir, APP("nocsp xss"));
    const x = await scan(dir, base, at, fakeZap());
    expect(x.security.found.map((f) => f.refs[0])).toEqual(["CWE-79"]);
    expect(x.command.tail).toContain("could not be seen, so what may have been there already (1) is not called new");
  });
  test("not installed, out of time, fallen over or an app that does not start: said, never read as clean", async () => {
    const { dir, base } = await project("live-none", APP("")), dead = await put(dir, "process.exit(3);\n");
    const told = async (sha: string, zap: Zap) => { const x = await scan(dir, base, sha, zap); expect(x.command.exit).toBe(0); expect(x.command.tail).not.toContain("nothing new"); return x.command.tail; };
    expect(await told(base, async () => ({ why: "it is not installed on this computer" }))).toContain("NOTE Not checked for security: the running app, because of OWASP ZAP: it is not installed on this computer.");
    expect(await told(base, async () => ({ why: "it ran out of time" }))).toContain("it ran out of time");
    expect(await told(base, async () => { throw new Error("fell over"); })).toContain("broke off, so nothing was checked by it");
    expect(await told(dead, fakeZap())).toContain("its own server did not start here");
  });
  test("without a Security Engineer, a request that fixes findings gets a new one back at once", async () => {
    const { dir, base } = await project("live-back", APP("")), at = await put(dir, APP("xss"));
    const x = await scan(dir, base, at, fakeZap(), { back: true });
    expect(x.command.exit).toBe(1);
    expect(x.command.tail).toContain("PROBLEM New: High: Cross Site Scripting (Reflected) (GET /cari (kata); CWE-79; OWASP ZAP)");
  });
});

describe("engine: the running app after green CI", () => {
  const RINA: Viewer = { person: "Rina", role: "Owner" };
  const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
  const quiet: Pick<ChangeScanners, "scanners" | "osv"> = { scanners: { which: () => null, run: async () => ({ exit: 1, out: "", ms: 1 }) }, osv: async () => ({ results: [] }) };
  const clean: BrowserRun = { command: { command: "browser check (stub)", exit: 0, ms: 1, tail: "" }, pass: true, shots: [] };
  async function go(dir: string, zap: Zap | null, o: { script?: StubScript; risk?: string[]; fixes?: SecurityFixes } = {}) {
    const e = new Engine({ dir, home: `${dir}-home`, deployPollMs: 100, roles: ["Security"], scanners: { ...quiet, ...(zap ? { zap } : {}) }, ...(o.risk ? { highRiskPaths: o.risk } : {}), agents: stubAgents(o.script), browserCheck: async () => clean });
    let r = await e.advance((await e.submit(RINA, LIGHT.title, LIGHT.text)).id);
    // A high-risk path takes the full path, where a person decides first.
    if (r.stage === "g1") { await e.decideG1(r.id, RINA, "approve", ""); r = await e.advance(r.id); }
    const events = (await e.since(r.id, {})).events;
    return { r, lines: events.filter((x) => x.command === LIVE_COMMAND), agents: events.filter((x) => x.title === "Step started").map((x) => x.text.split(",")[0]) };
  }
  test("an ordinary change is only looked at", async () => {
    const asks: ZapAsk[] = [], calm = await project("live-engine", APP(""));
    const a = await go(calm.dir, fakeZap(asks));
    expect(a.r.stage).toBe("verified");
    expect(a.lines).toHaveLength(1);
    expect(asks.map((x) => x.attack)).toEqual([false]);
  });
  test("a high-risk path is attacked, and the Security Engineer reads what that finds", async () => {
    const risky = await project("live-risky", APP("")), tried: ZapAsk[] = [];
    const b = await go(risky.dir, fakeZap(tried), { risk: ["src/"], script: { /* The first is set aside when the work moves to the full path. */ builds: [{ "src/app.ts": APP("xss") }, { "src/app.ts": APP("xss") }, { "src/app.ts": APP("") }], security: [["High"], []] } });
    expect(tried[0]!.attack).toBe(true);
    expect(b.lines[0]!.text).toContain("Cross Site Scripting");
    expect(b.agents.filter((a) => a === "Security")).toHaveLength(2);
    expect(b.r.stage).toBe("verified");
  });
  test("a project without a server of its own, or an engine without ZAP, gets no line", async () => {
    const asks: ZapAsk[] = [], none = await project("live-noserver", APP(""), false), off = await project("live-off", APP(""));
    expect((await go(none.dir, fakeZap(asks))).lines).toEqual([]);
    expect((await go(off.dir, null)).lines).toEqual([]);
    expect(asks).toEqual([]);
  });
});
