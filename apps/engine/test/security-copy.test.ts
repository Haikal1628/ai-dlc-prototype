import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { copyRepo, type RepoCopy } from "../src/security-copy";
import { type Scanners, scanCode, scanSecrets } from "../src/security-scan";

// Starting a program takes a tenth of a second or more on Windows, and some tests here start many: bun's own 5 s is too short.
setDefaultTimeout(60_000);

const root = mkdtempSync(path.join(tmpdir(), "security-copy-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
/** Made up, in the form one kind of key has. */
const SECRET = `ghp_${"a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8"}`;
const git = (dir: string, ...a: string[]) => {
  const r = Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "core.autocrlf=false", ...a], { cwd: dir });
  if (r.exitCode) throw new Error(r.stderr.toString());
  return r.stdout.toString().trim();
};
/** Every file of a folder, its history included: what is in it, when it was written, its rights and how many names share it. */
function print(dir: string): Record<string, string> {
  return Object.fromEntries(readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => {
    const f = path.join(e.parentPath, e.name), s = statSync(f);
    return [path.relative(dir, f), [createHash("sha256").update(readFileSync(f)).digest("hex"), s.mtimeMs, s.mode, s.nlink].join(" ")];
  }));
}
function source(name: string): string {
  const dir = path.join(root, name);
  mkdirSync(path.join(dir, "src"), { recursive: true });
  git(dir, "init", "-q", "-b", "master");
  writeFileSync(path.join(dir, "src/mail.ts"), `export const key = "${SECRET}";\n`);
  writeFileSync(path.join(dir, ".env"), "DB_PASSWORD=short1\n");
  writeFileSync(path.join(dir, ".semgrepignore"), "src/\n");
  git(dir, "add", "-A"); git(dir, "commit", "-qm", "one");
  // Work somebody has not committed yet.
  writeFileSync(path.join(dir, "src/mail.ts"), `export const key = "${SECRET}"; // unfinished\n`);
  writeFileSync(path.join(dir, "notes.txt"), "mine\n");
  return dir;
}

describe("a security check never touches the source (PRD 19.9, K-10)", () => {
  test("the folder it reads is the same afterwards, byte for byte, its history and unfinished work included", async () => {
    const from = source("source"), before = print(from), status = git(from, "status", "--porcelain"), printed = print(from), dir = path.join(root, "check");
    const c = await copyRepo({ kind: "folder", from }, dir) as RepoCopy;
    const started: { cmd: string[]; cwd: string }[] = [];
    const leak = JSON.stringify([{ RuleID: "github-pat", Description: "A key", File: path.join(c.code, "src/mail.ts"), StartLine: 1, EndLine: 1, StartColumn: 21, EndColumn: 60, Commit: "" }]);
    let dirRuns = 0;
    const scanners: Scanners = { which: (n) => n, run: async (cmd, cwd) => {
      started.push({ cmd, cwd });
      const out = cmd[1] === "dir" ? (dirRuns++ ? "[]" : leak) : cmd[1] === "git" ? "[]" : cmd[1] === "scan" ? '{"results":[],"errors":[]}' : "1.2.3";
      return { exit: 0, out, stdout: out, ms: 1 };
    } };
    expect((await scanSecrets(scanners, c)).blanked).toBe(true);
    await scanCode(scanners, c.code, c.files);
    // The copy was changed: the secret is gone from it.
    // It still reads as code, so the code scanner can go through it.
    expect(readFileSync(path.join(c.code, "src/mail.ts"), "utf8")).toBe(`export const key = "${"x".repeat(SECRET.length)}";\n`);
    expect(readFileSync(path.join(c.code, ".env"), "utf8")).not.toContain("short1");
    // No scanner was started in the source, or told its address.
    expect(started.length).toBeGreaterThan(3);
    for (const { cmd, cwd } of started) { expect(cwd.startsWith(from)).toBe(false); expect(cmd.some((a) => a.includes(from))).toBe(false); }
    rmSync(dir, { recursive: true, force: true });
    expect(print(from)).toEqual(printed);
    expect(Object.keys(printed).sort()).toEqual(Object.keys(before).sort());
    expect(git(from, "status", "--porcelain")).toBe(status);
    expect(existsSync(dir)).toBe(false);
  });
  test("it reads the default branch whatever its name, what is committed, and names what tells a scanner to look away", async () => {
    const from = source("named"), c = await copyRepo({ kind: "folder", from }, path.join(root, "check2")) as RepoCopy;
    expect(c.branch).toBe("master");
    expect(c.commit).toBe(git(from, "rev-parse", "HEAD"));
    expect(c.files.sort()).toEqual([".env", "src/mail.ts"]);
    expect(readFileSync(path.join(c.code, "src/mail.ts"), "utf8")).not.toContain("unfinished");
    expect(c.exceptions).toEqual([{ file: ".semgrepignore", what: ".semgrepignore" }]);
  });
  test("an address that can't be read and an empty repository say so", async () => {
    expect(await copyRepo({ kind: "folder", from: path.join(root, "nowhere") }, path.join(root, "c3"))).toEqual({ failure: "copy" });
    const empty = path.join(root, "empty"); mkdirSync(empty); git(empty, "init", "-q");
    expect(await copyRepo({ kind: "folder", from: empty }, path.join(root, "c4"))).toEqual({ failure: "empty" });
  });
});

describe("secrets that are only in the history", () => {
  const OLD = `ghp_${"Zq7Lm2Xv9Rt4Bn8Kc1Wd6Yh3Pf5Gs0JaUeQi"}`;
  /** One file: an earlier token, then another in its place, which later moved to line 3. `more` is a commit the scanner names and nobody can read. */
  async function look(more: object[] = [], log?: string) {
    const from = path.join(root, `past-${Math.random().toString(36).slice(2)}`), file = path.join(from, "src/send.js"), commits: string[] = [];
    mkdirSync(path.dirname(file), { recursive: true }); git(from, "init", "-q", "-b", "main");
    for (const t of [`const token = "${OLD}";\n`, `const token = "${SECRET}";\n`, `// sends\n\nexport const token = "${SECRET}";\n`]) { writeFileSync(file, t); git(from, "add", "-A"); git(from, "commit", "-qm", "x"); commits.push(git(from, "rev-parse", "HEAD")); }
    const c = await copyRepo({ kind: "folder", from }, `${from}-check`) as RepoCopy;
    // As Gitleaks says it: past a file's first line its columns are one too high, and the value itself is never in its answer.
    const leak = (line: number, column: number, Commit: string) => ({ RuleID: "github-pat", Description: "A GitHub token", File: "src/send.js", StartLine: line, EndLine: line, StartColumn: column, EndColumn: column + SECRET.length - 1, Commit });
    const past = [leak(1, 16, commits[0]!), leak(1, 16, commits[1]!), leak(3, 24, commits[2]!), ...more];
    const fake: Scanners = { which: (x) => x, run: async (cmd) => {
      const at = cmd[1] === "dir" ? (readFileSync(path.join(c.code, "src/send.js"), "utf8").includes(SECRET) ? [leak(3, 24, "")] : []) : past, out = cmd.length === 2 ? "1.2.3" : JSON.stringify(at);
      return { exit: 0, out, stdout: out, ms: 1 };
    } };
    return { r: await scanSecrets(fake, { git: c.git, code: c.code, files: c.files, ...(log ? { log } : {}) }), commits };
  }
  test("an earlier token of a file that holds another one now is a finding of its own; the one still there is told once", async () => {
    const { r, commits } = await look();
    expect(r.raw.map((x) => x.places)).toEqual([[{ file: "src/send.js", line: 3, commit: null }], [{ file: "src/send.js", line: 1, commit: commits[0]!.slice(0, 12) }]]);
    expect(r.raw[0]!.keys).not.toEqual(r.raw[1]!.keys);
    expect(r.raw[1]).toMatchObject({ level: "High", needs: "rotateSecret", exempted: false });
    expect(JSON.stringify(r)).not.toContain(OLD); expect(JSON.stringify(r)).not.toContain(SECRET);
    expect(r.blanked).toBe(true);
  });
  test("a commit that can't be read is told too, not taken for the one still there", async () => {
    const { r } = await look([{ RuleID: "github-pat", File: "src/send.js", StartLine: 1, EndLine: 1, StartColumn: 1, EndColumn: 40, Commit: "0".repeat(40) }]);
    expect(r.raw[1]!.places.map((p) => p.commit)).toContain("0".repeat(12));
  });
  test("one request's change is compared with what was there before it, so nothing more is told", async () => {
    expect((await look([], "a..b")).r.raw).toHaveLength(1);
  });
});
