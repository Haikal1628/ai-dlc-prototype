// The scanners on one request's change, and a request that fixes a report's findings (PRD 19.9, K-5 to K-7), with scanners of
// the test's own: they read the files they are given, and no program or network is used.
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { RunState, Viewer } from "@starterkit/shared/aidlc/run";
import type { FixFinding, SecurityFixes } from "@starterkit/shared/aidlc/security-check";
import type { AgentInput } from "../src/agents";
import { Engine } from "../src/engine";
import { git, head } from "../src/git";
import { taskPrompt } from "../src/prompts";
import { findingLine, lookAgain, scanChange, type ChangeScanners } from "../src/security-change";
import { scanLibraries } from "../src/security-libraries";
import { scanCode, scanSecrets, type Scanners } from "../src/security-scan";
import { stubAgents, type StubScript } from "../src/stub";
import { freshProject } from "./helpers";

setDefaultTimeout(90_000);
const ME = ["-c", "user.name=t", "-c", "user.email=t@example.com"];
/** Made up; the test's scanner knows it by this form. */
const KEY = "FAKEKEY_a1B2c3D4";
const filesOf = (dir: string) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name));
/** Sees `eval(` as High, `unsafe(` as Low, and a key; `none`: these programs are not installed. */
function scanners(none: string[] = []): ChangeScanners & { cwds: string[] } {
  const cwds: string[] = [];
  const run: Scanners["run"] = async (cmd, cwd) => {
    cwds.push(cwd);
    let out = "1.2.3";
    if (cmd[1] === "scan") out = JSON.stringify({ errors: [], results: filesOf(cwd).flatMap((f) => readFileSync(f, "utf8").split("\n").flatMap((l, n) => (["eval(", "unsafe("] as const).flatMap((w) => (l.includes(w) ? [{
      check_id: `x.${w === "eval(" ? "eval" : "unsafe"}`, path: path.relative(cwd, f), start: { line: n + 1 }, end: { line: n + 1 },
      extra: { severity: w === "eval(" ? "ERROR" : "INFO", message: w === "eval(" ? "Runs text as code." : "Old call.", metadata: { category: "security", cwe: [w === "eval(" ? "CWE-95: x" : "CWE-477: x"] } },
    }] : [])))) });
    else if (cmd[1] === "dir") { const at = cmd.at(-1)!; out = JSON.stringify(filesOf(at).flatMap((f) => readFileSync(f, "utf8").split("\n").flatMap((l, n) => (l.includes("FAKEKEY_") ? [{ RuleID: "fake-key", Description: "A made-up key", File: f, StartLine: n + 1, EndLine: n + 1, StartColumn: l.indexOf("FAKEKEY_") + 1, EndColumn: l.indexOf("FAKEKEY_") + KEY.length }] : [])))); }
    else if (cmd[1] === "git") {
      const log = Bun.spawnSync(["git", `--git-dir=${cmd.at(-1)!}`, "log", "-p", "--format=commit %H", cmd[cmd.indexOf("--log-opts") + 1]!]).stdout.toString();
      let commit = "", file = "";
      out = JSON.stringify(log.split("\n").flatMap((l) => {
        if (l.startsWith("commit ")) commit = l.slice(7); else if (l.startsWith("+++ b/")) file = l.slice(6);
        else if (l.startsWith("+") && l.includes("FAKEKEY_")) return [{ RuleID: "fake-key", Description: "A made-up key", File: file, StartLine: 1, EndLine: 1, StartColumn: 1, EndColumn: 5, Commit: commit }];
        return [];
      }));
    }
    return { exit: 0, out, stdout: out, ms: 1 };
  };
  return { cwds, scanners: { which: (n) => (none.includes(n) ? null : n), run }, osv: async (at, body) => {
    const bad = (n: string, v: string) => (n === "left-pad" && v === "1.0.0" ? [{ id: "GHSA-aaaa" }] : []);
    if (at === "querybatch") return { results: (body as { queries: { package: { name: string }; version: string }[] }).queries.map((q) => ({ vulns: bad(q.package.name, q.version) })) };
    return { id: "GHSA-aaaa", aliases: ["CVE-2026-0001"], summary: "Made up.", database_specific: { severity: "HIGH" }, affected: [{ package: { name: "left-pad", ecosystem: "npm" }, ranges: [{ type: "SEMVER", events: [{ introduced: "0" }, { fixed: "1.1.0" }] }] }] };
  } };
}
const put = async (dir: string, files: Record<string, string>, message = "change") => {
  for (const [f, text] of Object.entries(files)) writeFileSync(path.join(dir, f), text);
  await git(dir, "add", "-A"); await git(dir, ...ME, "commit", "-qm", message);
  return head(dir);
};
const scan = (dir: string, base: string, at: string, use: ChangeScanners, more: { fixes?: SecurityFixes; judge?: boolean } = {}) => scanChange({ repo: dir, dir: `${dir}-scan`, base, head: at, use, judge: true, may: MAY, ...more });
const MAY = { builderPaths: ["src/"], lockedPaths: ["acceptance/"] };
const lock = (v: string) => JSON.stringify({ lockfileVersion: 3, packages: { "": {}, "node_modules/left-pad": { version: v, resolved: "https://registry.npmjs.org/left-pad/-/x.tgz" } } });
/** A finding as a report has it, with the keys the scanners give it there. */
async function reported(dir: string, at: string, use: ChangeScanners, file: string, more: Partial<FixFinding> = {}): Promise<FixFinding> {
  const copy = `${dir}-keys`;
  await git(dir, "worktree", "add", "-q", "--detach", copy, at);
  const raw = [...(await scanCode(use.scanners, copy, [file])).raw, ...(await scanLibraries(copy, [file], use.osv)).raw, ...(await scanSecrets(use.scanners, { git: null, code: copy, files: [file], log: "" })).raw].find((x) => x.places[0]!.file === file)!;
  await git(dir, "worktree", "remove", "--force", copy);
  return { id: "F-1", keys: raw.keys, level: "High", kind: raw.kind, title: "Text from a visitor runs as code", effect: "They run anything.", fix: "Parse it instead.", places: raw.places, morePlaces: 0, tool: raw.tool, refs: raw.refs, library: raw.library, needs: null, ...more };
}

describe("the scanners on a change (K-7)", () => {
  test("only what the change brought in counts: a weakness that was there, moved, or in a renamed file is nobody's fault here", async () => {
    const dir = await freshProject("scan-new"), use = scanners(), base = await put(dir, { "src/old.ts": "export const a = (x: string) => eval(x);\n", "src/named.ts": "export const b = (x: string) => eval(x);\nexport const c = 1;\nexport const d = 2;\n" });
    renameSync(path.join(dir, "src/named.ts"), path.join(dir, "src/renamed.ts"));
    const status = (await git(dir, "status", "--porcelain")).out;
    const at = await put(dir, { "src/old.ts": "// moved down\n\nexport const a = (x: string) => eval(x);\n", "src/new.ts": "export const e = (x: string) => eval(`${x}`);\nexport const f = unsafe(1);\n" });
    const x = await scan(dir, base, at, use);
    expect(x.security.found.map((f) => [f.level, f.places[0]!.file, f.places[0]!.line])).toEqual([["High", "src/new.ts", 1], ["Low", "src/new.ts", 2]]);
    expect(x.command).toMatchObject({ command: "security scan", exit: 0 });
    // The code itself is in no line of it, the scanners never worked in the project, and what they read is gone.
    expect(x.command.tail).not.toContain("${x}");
    expect(findingLine(x.security.found[0]!)).toBe("High: Runs text as code. (src/new.ts:1; CWE-95; Semgrep)");
    expect(use.cwds.some((c) => path.resolve(c) === path.resolve(dir) || path.resolve(c).startsWith(path.resolve(dir) + path.sep))).toBe(false);
    expect(existsSync(`${dir}-scan`)).toBe(false);
    expect(status).not.toBe("");
    expect((await git(dir, "status", "--porcelain")).out).toBe("");
  });
  test("a new key is found and never written down; one taken out again stays in the history, and that is said", async () => {
    const dir = await freshProject("scan-key"), use = scanners(), base = await head(dir), with_ = await put(dir, { "src/key.ts": `export const key = "${KEY}";\n` });
    const x = await scan(dir, base, with_, use);
    expect(x.security.found).toMatchObject([{ kind: "secret", places: [{ file: "src/key.ts", line: 1 }] }]);
    expect(JSON.stringify(x)).not.toContain(KEY);
    const y = await scan(dir, base, await put(dir, { "src/key.ts": "export const key = process.env.KEY;\n" }), use);
    expect(y.security.found).toEqual([]);
    expect(y.command.tail).toContain("NOTE A secret this request wrote in src/key.ts and took out again stays in its history");
  });
  test("a library is looked at when its file changed, a known one stays nobody's fault, and a file that tells a scanner to skip is not obeyed", async () => {
    const dir = await freshProject("scan-lib"), use = scanners(), base = await head(dir), a = await put(dir, { "package-lock.json": lock("1.0.0"), ".semgrepignore": "src/\n", "src/x.ts": "eval(1);\n" });
    expect((await scan(dir, base, a, use)).security.found.map((f) => f.kind)).toEqual(["code", "library"]);
    expect((await scan(dir, a, await put(dir, { "package-lock.json": `${lock("1.0.0")}\n` }), use)).security.found).toEqual([]);
  });
  test("a scanner that is not there is said, never read as clean", async () => {
    const dir = await freshProject("scan-none"), base = await head(dir), at = await put(dir, { "src/x.ts": "eval(1);\n" });
    const x = await scan(dir, base, at, scanners(["semgrep", "gitleaks"]));
    expect(x.command.exit).toBe(0);
    expect(x.command.tail).toContain("Not checked for security: Semgrep, because it is not installed on this computer.");
    expect(x.command.tail).not.toContain("nothing new");
  });
});

describe("findings that were to be fixed (K-5 and K-6)", () => {
  test("still there: code is the Security Engineer's to weigh, a library or a key goes back at once, without that agent all of it does", async () => {
    const dir = await freshProject("scan-still"), use = scanners(), base = await put(dir, { "src/old.ts": "export const a = (x: string) => eval(x);\n", "package-lock.json": lock("1.0.0") });
    const code = await reported(dir, base, use, "src/old.ts"), lib = await reported(dir, base, use, "package-lock.json", { id: "F-2" }), other = await put(dir, { "README.md": "# More\n" });
    const fixes = (findings: FixFinding[]): SecurityFixes => ({ check: "c", commit: base, findings });
    expect(await scan(dir, base, other, use, { fixes: fixes([code]) })).toMatchObject({ command: { exit: 0 }, security: { still: ["F-1"] } });
    expect(await scan(dir, base, other, use, { fixes: fixes([code]), judge: false })).toMatchObject({ command: { exit: 1 } });
    const back = await scan(dir, base, other, use, { fixes: fixes([lib]) });
    expect(back.command.exit).toBe(1);
    expect(back.command.tail).toContain("PROBLEM Still there: F-2");
    expect((await scan(dir, base, await put(dir, { "package-lock.json": lock("1.1.0") }), use, { fixes: fixes([lib]) })).command.exit).toBe(0);
    const agentOnly: FixFinding = { ...code, id: "F-3", keys: [], tool: null };
    const fixed = await scan(dir, base, await put(dir, { "src/old.ts": "export const a = (x: string) => JSON.parse(x);\n" }), use, { fixes: fixes([code, agentOnly]) });
    expect(fixed).toMatchObject({ command: { exit: 0 }, security: { still: [], untold: ["F-3"] } });
    expect(fixed.command.tail).toContain("Of the 2 findings to fix, 1 is gone on a second scan.");
  });
  test("the code went on since the report: what a scanner no longer sees is gone, what no scanner can tell stays", async () => {
    const dir = await freshProject("scan-again"), use = scanners(), base = await put(dir, { "src/a.ts": "export const a = (x: string) => eval(x);\n", "src/b.ts": "export const b = (y: string) => eval(y);\n" });
    const a = await reported(dir, base, use, "src/a.ts"), b = await reported(dir, base, use, "src/b.ts", { id: "F-2" }), c: FixFinding = { ...a, id: "F-3", keys: [] };
    const at = await put(dir, { "src/a.ts": "export const a = 1;\n" });
    const x = await lookAgain({ repo: dir, dir: `${dir}-scan`, at, use, fixes: { check: "c", commit: base, findings: [a, b, c] } });
    expect([x!.gone.map((f) => f.id), x!.untold.map((f) => f.id), x!.fixes.findings.map((f) => Boolean(f.gone))]).toEqual([["F-1"], ["F-3"], [true, false, false]]);
  });
});

describe("findings in a file no agent may change (K-5)", () => {
  const code = `export const key = "${KEY}";\n`;
  test("a key file, a locked test and .aidlc hold nothing up and are named as open; the same key in ordinary code still does", async () => {
    const dir = await freshProject("scan-hand"), use = scanners();
    for (const d of ["acceptance", ".aidlc"]) mkdirSync(path.join(dir, d), { recursive: true });
    const base = await put(dir, { ".env": `KEY=${KEY}\n`, "acceptance/a.test.ts": code, ".aidlc/notes.md": `${KEY}\n`, "src/key.ts": code }), other = await put(dir, { "README.md": "# More\n" });
    const of = (file: string, id: string) => reported(dir, base, use, file, { id }), only = (l: FixFinding[]) => ({ fixes: { check: "c", commit: base, findings: l }, judge: false });
    const env = await of(".env", "F-1"), locked = await of("acceptance/a.test.ts", "F-2"), notes = await of(".aidlc/notes.md", "F-3"), plain = await of("src/key.ts", "F-4");
    const x = await scan(dir, base, other, use, only([env, locked, notes]));
    expect([x.command.exit, x.security.byHand]).toEqual([0, ["F-1", "F-2", "F-3"]]);
    expect(x.command.tail).toContain("Of the 3 findings to fix, 0 are gone");
    expect(x.command.tail).toContain("NOTE Still open, not fixed by this change: F-1");
    expect(x.command.tail).toContain("A person has to take it out of git and replace the keys in it");
    const y = await scan(dir, base, other, use, only([env, plain]));
    expect([y.command.exit, y.security.byHand]).toEqual([1, ["F-1"]]);
    expect(y.command.tail).toContain("PROBLEM Still there: F-4");
    expect(y.command.tail).not.toContain("PROBLEM Still there: F-1");
    // Both places in one finding: the one in ordinary code is the agent's.
    const both = { ...env, keys: [...env.keys, ...plain.keys], places: [...env.places, ...plain.places] };
    expect((await scan(dir, base, other, use, only([both]))).command.exit).toBe(1);
    // Taken out by a person since: gone, and nobody's to do any more.
    rmSync(path.join(dir, ".env"));
    expect((await scan(dir, base, await put(dir, {}), use, only([env]))).security).toMatchObject({ still: [], byHand: [] });
  });
});

const RINA: Viewer = { person: "Rina", role: "Owner" };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
const agentsSeen = async (e: Engine, id: number) => (await e.since(id, {})).events.filter((x) => x.title === "Step started").map((x) => x.text.split(",")[0]);
function engineOf(dir: string, script: StubScript, use: ChangeScanners, spy: (role: string, i: AgentInput) => void = () => {}, highRiskPaths?: string[]) {
  let clock = 1_800_000_000_000;
  const stub = stubAgents(script);
  return new Engine({ dir, home: `${dir}-home`, now: () => (clock += 1000), roles: ["Security"], scanners: use, ...(highRiskPaths ? { highRiskPaths } : {}), agents: { ...stub, builder: (i) => { spy("Builder", i); return stub.builder(i); }, security: (i) => { spy("Security", i); return stub.security!(i); }, qa: (i) => { spy("QA", i); return stub.qa(i); } } });
}

describe("engine: a request with findings only a person can close (K-5)", () => {
  test("nothing else left: a person hears what to do and no agent is paid, also when it is set going again", async () => {
    const dir = await freshProject("engine-hand"), use = scanners(), base = await put(dir, { ".env": `KEY=${KEY}\n` });
    const fixes: SecurityFixes = { check: "c", commit: base, findings: [await reported(dir, base, use, ".env")] };
    const e = engineOf(dir, {}, use), id = (await e.submit(RINA, LIGHT.title, LIGHT.text, { fixes })).id, r = await e.advance(id);
    expect([r.stage, r.parkCause, r.fixes!.findings[0]!.byHand, r.fixes!.findings[0]!.gone]).toEqual(["parked", "stepFailed", true, undefined]);
    expect(r.log.at(-1)!.text + JSON.stringify(r.log)).toContain("Take a file with keys out of git and replace its keys");
    await e.decideParked(id, { person: "Ana", role: "Admin" }, "resume", "Try again.");
    expect((await e.advance(id)).stage).toBe("parked");
    expect(await agentsSeen(e, id)).toEqual([]);
  });
  test("beside one an agent can fix: that one is fixed, the other stays open for whoever decides, in one round", async () => {
    const dir = await freshProject("engine-hand-mixed"), use = scanners(), base = await put(dir, { ".env": `KEY=${KEY}\n`, "src/a.ts": "export const run = (x: string) => eval(x);\n" });
    const fixes: SecurityFixes = { check: "c", commit: base, findings: [await reported(dir, base, use, ".env"), await reported(dir, base, use, "src/a.ts", { id: "F-2" })] }, got: Record<string, AgentInput> = {};
    const e = engineOf(dir, { builds: [{ "src/a.ts": "export const run = (x: string) => JSON.parse(x);\n" }] }, use, (role, i) => { got[role] = i; });
    const id = (await e.submit(RINA, LIGHT.title, LIGHT.text, { fixes })).id, r = await e.advance(id);
    expect([r.stage, r.ci, r.reworks]).toEqual(["verified", 0, 0]);
    expect(r.fixes!.findings.map((f) => [f.id, f.byHand])).toEqual([["F-1", true], ["F-2", undefined]]);
    for (const role of ["Builder", "Security", "QA"] as const) expect(taskPrompt(role === "Builder" ? "builder" : role === "QA" ? "qa" : "security", got[role]!, MAY)).toContain("never call it fixed");
    expect(taskPrompt("qa", got.QA!, MAY)).toContain("A person's to do: no agent may change that file");
  });
});

describe("engine: the scanners after green CI", () => {
  test("a new Medium or higher calls the Security Engineer with what they saw, on a path nobody calls sensitive; the work goes back and comes in clean", async () => {
    const dir = await freshProject("engine-scan"), seen: AgentInput[] = [];
    const e = engineOf(dir, { builds: [{ "src/greet.ts": "export function greet(name: string): string {\n  if (name === \"never\") eval(name);\n  return `Hello, ${name}`;\n}\n" }, {}], security: [["High"], []] }, scanners(), (role, i) => { if (role === "Security") seen.push(i); });
    const id = (await e.submit(RINA, LIGHT.title, LIGHT.text)).id, r = await e.advance(id);
    expect(r.stage).toBe("verified");
    expect(await agentsSeen(e, id)).toEqual(["Builder", "Security", "Builder", "QA"]);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.security!.found).toMatchObject([{ level: "High", places: [{ file: "src/greet.ts", line: 2 }] }]);
    expect(taskPrompt("security", seen[0]!, { builderPaths: ["src/"], lockedPaths: [] })).toContain("What the scanners see new in this change");
    expect(r.log.some((x) => x.roster?.some((y) => y.agent === "Security" && y.reason === "newFinding"))).toBe(true);
  });
  test("nothing new calls nobody, and an engine without scanners runs none", async () => {
    const dir = await freshProject("engine-quiet"), e = engineOf(dir, {}, scanners()), id = (await e.submit(RINA, LIGHT.title, LIGHT.text)).id;
    expect((await e.advance(id)).stage).toBe("verified");
    expect(await agentsSeen(e, id)).toEqual(["Builder", "QA"]);
    expect((await e.since(id, {})).events.filter((x) => x.command === "security scan")).toHaveLength(1);
  });
  test("a request made from a report: its findings reach every agent, the second scan and the proof of its tests reach QA", async () => {
    const dir = await freshProject("engine-fix"), use = scanners(), base = await put(dir, { "src/a.ts": "export const run = (x: string) => eval(x);\n" });
    const fixes: SecurityFixes = { check: "c", commit: base, findings: [await reported(dir, base, use, "src/a.ts")] }, got: Record<string, AgentInput> = {};
    const e = engineOf(dir, { good: {}, builds: [{ "src/a.ts": "export const run = (x: string) => JSON.parse(x);\n", "test/a.test.ts": 'import { expect, test } from "bun:test";\nimport { run } from "../src/a";\n\ntest("text is read, not run", () => {\n  expect(() => run("1+1")).toThrow();\n});\n' }] }, use, (role, i) => { got[role] = i; });
    const id = (await e.submit(RINA, LIGHT.title, LIGHT.text, { fixes })).id, r: RunState = await e.advance(id);
    expect(r.stage).toBe("verified");
    expect(await agentsSeen(e, id)).toEqual(["Builder", "Security", "QA"]);
    expect(taskPrompt("builder", got.Builder!, { builderPaths: ["src/"], lockedPaths: [] })).toContain("F-1 (High, code) Text from a visitor runs as code");
    const qa = taskPrompt("qa", got.QA!, { builderPaths: ["src/"], lockedPaths: [] });
    expect(qa).toContain("Second scan: gone");
    expect(qa).toContain("fail on the code before it and pass now: test/a.test.ts: text is read, not run");
    expect(await git(path.join(dir), "status", "--porcelain").then((x) => x.out)).toBe("");
  });
  test("the lock file a new package changes stays with the change, also when its tests were tried on the code before it", async () => {
    const dir = await freshProject("engine-fix-lock"), use = scanners(), pkg = (...names: string[]) => JSON.stringify({ name: "aidlc-sample", private: true, type: "module", dependencies: Object.fromEntries(names.map((n) => [n, `file:./lib/${n}`])) });
    for (const n of ["teh", "kopi"]) { mkdirSync(path.join(dir, "lib", n), { recursive: true }); writeFileSync(path.join(dir, `lib/${n}/package.json`), JSON.stringify({ name: n, version: "1.0.0" })); }
    writeFileSync(path.join(dir, "package.json"), pkg("teh"));
    // The project has a lock file already: git puts a file it knows back, where a new one would stay lying there.
    expect(Bun.spawnSync([process.execPath, "install", "--lockfile-only"], { cwd: dir, windowsHide: true }).exitCode).toBe(0);
    const base = await put(dir, { "src/a.ts": "export const run = (x: string) => eval(x);\n" }), lock = async (at: string) => (await git(dir, "show", `${at}:bun.lock`)).out;
    expect(await lock("HEAD")).not.toContain("kopi");
    const fixes: SecurityFixes = { check: "c", commit: base, findings: [await reported(dir, base, use, "src/a.ts")] };
    const e = engineOf(dir, { good: {}, builds: [{ "src/a.ts": "export const run = (x: string) => JSON.parse(x);\n", "package.json": pkg("teh", "kopi"), "test/a.test.ts": 'import { expect, test } from "bun:test";\nimport { run } from "../src/a";\n\ntest("text is read, not run", () => {\n  expect(() => run("1+1")).toThrow();\n});\n' }] }, use, undefined, []);
    const id = (await e.submit(RINA, LIGHT.title, LIGHT.text, { fixes })).id;
    await e.advance(id);
    expect((await e.since(id, {})).events.find((x) => x.command === "security scan")?.text).toContain("fail on the code before it and pass now");
    expect(await lock(`aidlc/run-${id}`)).toContain("kopi");
  });
  test("every finding already gone when the request begins: a person hears that, and no agent is paid", async () => {
    const dir = await freshProject("engine-gone"), use = scanners(), base = await put(dir, { "src/a.ts": "export const run = (x: string) => eval(x);\n" });
    const fixes: SecurityFixes = { check: "c", commit: base, findings: [await reported(dir, base, use, "src/a.ts")] };
    await put(dir, { "src/a.ts": "export const run = 1;\n" });
    const e = engineOf(dir, {}, use), id = (await e.submit(RINA, LIGHT.title, LIGHT.text, { fixes })).id, r = await e.advance(id);
    expect([r.stage, r.parkCause, r.fixes!.findings[0]!.gone]).toEqual(["parked", "stepFailed", true]);
    expect(await agentsSeen(e, id)).toEqual([]);
  });
});
