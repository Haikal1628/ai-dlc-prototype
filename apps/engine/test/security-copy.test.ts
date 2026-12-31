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
