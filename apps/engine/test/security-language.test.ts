import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { nothingFound } from "@starterkit/shared/aidlc/security-check";
import { checkRepository } from "../src/security-check";
import type { Scanners } from "../src/security-scan";

/** PRD 19.9, K-12: a repository in any language, on whatever its default branch is called, is checked, and what no scanner reads is named. */
setDefaultTimeout(60_000);
const root = mkdtempSync(path.join(tmpdir(), "aidlc-language-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const scanners: Scanners = { which: (x) => x, run: async (cmd) => { const out = cmd[1] === "scan" ? '{"results":[],"errors":[]}' : cmd[1] === "dir" || cmd[1] === "git" ? "[]" : "1.2.3"; return { exit: 0, out, stdout: out, ms: 1 }; } };
let n = 0;
async function check(files: Record<string, string>, branch = "trunk") {
  const from = path.join(root, `source-${n++}`), git = (...a: string[]) => expect(Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@example.com", ...a], { cwd: from }).exitCode).toBe(0);
  for (const [f, text] of Object.entries(files)) { mkdirSync(path.dirname(path.join(from, f)), { recursive: true }); writeFileSync(path.join(from, f), text); }
  git("init", "-q", "-b", branch); git("add", "-A"); git("commit", "-qm", "one");
  const r = await checkRepository({ source: { kind: "folder", from }, dir: path.join(root, `check-${n}`), language: "id", scanners, osv: async () => ({ results: [] }), runner: null });
  if (!("report" in r)) throw new Error(r.failure);
  return r.report;
}
const unread = (r: Awaited<ReturnType<typeof check>>) => r.unchecked.filter((u) => u.why === "language").map((u) => [u.step, u.what, u.files]);

describe("a language the code scanner has no rules for", () => {
  test("is named with how many files it is, and the report is never clean", async () => {
    const r = await check({ "App/Main.swift": 'print("hi")\n', "App/View.swift": 'print("view")\n', "tools/run.pl": "print 1;\n" });
    expect([r.branch, nothingFound(r)]).toEqual(["trunk", "partly"]);
    expect(unread(r)).toEqual([["code", "Swift", 2], ["code", "Perl", 1]]);
  });
  test("beside one it can read: only the first is named", async () => {
    expect(unread(await check({ "src/a.ts": "export const a = 1;\n", "native/b.rs": "fn main() {}\n" }))).toEqual([["code", "Rust", 1]]);
  });
  test("also one that is on no list of ours", async () => {
    const r = await check({ "src/solve.f90": "program solve\nend program\n", "src/main.zig": "pub fn main() void {}\n", "README.md": "# Solver\n" });
    expect(unread(r).map((u) => u[1]).sort()).toEqual(["Fortran", "Zig"]);
    expect(nothingFound(r)).toBe("partly");
  });
});
