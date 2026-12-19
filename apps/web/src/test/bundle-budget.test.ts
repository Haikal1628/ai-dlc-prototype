import { describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { gzipSync } from "node:zlib";
// @ts-expect-error: plain .mjs script without types
import { BUDGET_EXCEPTIONS, budgetFrom, ceilingOf } from "../../scripts/bundle-budget.mjs";

describe("bundle-budget arguments", () => {
  it("reads --budget wherever it is; defaults to 300 KiB (DEC-040)", () => {
    expect(budgetFrom([], {})).toBe(300);
    expect(budgetFrom(["--json"], {})).toBe(300); // was NaN: the value after a missing --budget is args[0]
    expect(budgetFrom(["--json", "--budget", "180"], {})).toBe(180);
    expect(budgetFrom([], { BUNDLE_BUDGET_KB: "200" })).toBe(200);
  });
  it("refuses a budget that isn't a positive number (a NaN budget would pass every route)", () => {
    for (const a of [["--budget"], ["--budget", "abc"], ["--budget", "0"], ["--budget", "--json"]]) expect(() => budgetFrom(a, {}), a.join(" ")).toThrow(/budget/);
    expect(() => budgetFrom([], { BUNDLE_BUDGET_KB: "x" })).toThrow(/budget/);
  });
});

describe("bundle-budget byte boundary", () => {
  it("accepts the exact budget and rejects one byte over, even when both display the same rounded size", () => {
    const web = path.resolve(import.meta.dirname, "../..");
    const scratch = path.resolve(web, "../../.superpowers/scratch");
    mkdirSync(scratch, { recursive: true });
    const fixture = mkdtempSync(path.join(scratch, "budget-boundary-"));
    try {
      // Deterministic incompressible fixture: gzip level 9 produces exactly 256,000 and 256,001 bytes.
      const content = Buffer.alloc(255_903);
      let seed = 0x12345678;
      for (let i = 0; i < content.length; i++) { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; content[i] = seed & 255; }
      const chunk = content.subarray(0, 255_902);
      const bytes = gzipSync(chunk, { level: 9 }).length;
      expect(bytes).toBe(256_000);
      mkdirSync(path.join(fixture, "server/app/users"), { recursive: true });
      writeFileSync(path.join(fixture, "chunk.js"), chunk);
      writeFileSync(path.join(fixture, "build-manifest.json"), JSON.stringify({ rootMainFiles: ["chunk.js"] }));
      writeFileSync(path.join(fixture, "server/app/users/page_client-reference-manifest.js"),
        'globalThis.__RSC_MANIFEST = { "/users/page": { entryJSFiles: { page: ["chunk.js"] } } };');
      const run = () => spawnSync(process.execPath,
        [path.join(web, "scripts/bundle-budget.mjs"), "--json", "--budget", "250"],
        { encoding: "utf8", env: { ...process.env, NEXT_DIST_DIR: path.relative(web, fixture) } });
      const exact = run();
      expect(exact.status, exact.stderr).toBe(0);
      const text = spawnSync(process.execPath, [path.join(web, "scripts/bundle-budget.mjs")],
        { encoding: "utf8", env: { ...process.env, BUNDLE_BUDGET_KB: "300", NEXT_DIST_DIR: path.relative(web, fixture) } });
      expect(text.status, text.stderr).toBe(0);
      expect(text.stdout).toContain("excluding deferred chunks — budget 300 KiB");
      expect(text.stdout).toMatch(/250\.0 KiB/);
      writeFileSync(path.join(fixture, "chunk.js"), content);
      expect(gzipSync(content, { level: 9 }).length).toBe(256_001);
      const over = run();
      expect(over.status, over.stderr).toBe(1);
      expect(over.stderr).toContain("1 route(s) over the 250 KiB budget.");
      // The root and route share one chunk; it must be counted only once.
      expect(JSON.parse(exact.stdout).rows[0]).toMatchObject({ route: "/users", bytes, chunks: 1 });
    } finally {
      rmSync(fixture, { recursive: true, force: true });
    }
  });
});

describe("bundle-budget exceptions (DEC-067)", () => {
  it("only the two AI-DLC detail pages may go past the budget, the project page to 310 KiB and the run page to 312 (DEC-067 amendments), each with its reason", () => {
    expect(Object.keys(BUDGET_EXCEPTIONS).sort()).toEqual(["/aidlc/projects/[id]", "/aidlc/requests/[id]"]);
    for (const [route, x] of Object.entries(BUDGET_EXCEPTIONS as Record<string, { kb: number; why: string }>)) {
      expect(x.kb, route).toBe(route === "/aidlc/requests/[id]" ? 312 : 310);
      expect(x.why, route).toMatch(/DEC-067/);
    }
    expect(ceilingOf("/aidlc/requests/[id]", 300)).toBe(312);
    expect(ceilingOf("/aidlc/projects/[id]", 300)).toBe(310);
    expect(ceilingOf("/aidlc/requests", 300)).toBe(300);
    expect(ceilingOf("/users", 300)).toBe(300);
  });

  it("a listed route over its own ceiling (312 KiB for the run page) still fails, and an unlisted route over 300 KiB still fails", () => {
    const web = path.resolve(import.meta.dirname, "../..");
    const scratch = path.resolve(web, "../../.superpowers/scratch");
    mkdirSync(scratch, { recursive: true });
    const fixture = mkdtempSync(path.join(scratch, "budget-exceptions-"));
    // Incompressible bytes, so the gzip size is about the length: a chunk of about `kb` KiB gzip.
    const chunkOf = (kb: number) => {
      const b = Buffer.alloc(Math.round(kb * 1024));
      let seed = 0x9e3779b9;
      for (let i = 0; i < b.length; i++) { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; b[i] = seed & 255; }
      return b;
    };
    const page = (dir: string, entry: string, file: string) => {
      mkdirSync(path.join(fixture, "server/app", dir), { recursive: true });
      writeFileSync(path.join(fixture, "server/app", dir, "page_client-reference-manifest.js"),
        `globalThis.__RSC_MANIFEST = { "${entry}": { entryJSFiles: { page: ["${file}"] } } };`);
    };
    const run = () => spawnSync(process.execPath, [path.join(web, "scripts/bundle-budget.mjs")],
      { encoding: "utf8", env: { ...process.env, BUNDLE_BUDGET_KB: "300", NEXT_DIST_DIR: path.relative(web, fixture) } });
    try {
      writeFileSync(path.join(fixture, "build-manifest.json"), JSON.stringify({ rootMainFiles: [] }));
      writeFileSync(path.join(fixture, "listed.js"), chunkOf(305));
      page("run", "/(aidlc)/aidlc/requests/[id]/page", "listed.js");
      // 305 KiB on a listed route: within its ceiling.
      const ok = run();
      expect(ok.status, ok.stderr).toBe(0);
      expect(ok.stdout).toMatch(/ok +\/aidlc\/requests\/\[id\].*ceiling 312 KiB/);
      // The same 305 KiB on a route that is not listed fails.
      writeFileSync(path.join(fixture, "other.js"), chunkOf(305));
      page("list", "/(aidlc)/aidlc/requests/page", "other.js");
      const unlisted = run();
      expect(unlisted.status).toBe(1);
      expect(unlisted.stderr).toContain("1 route(s) over the 300 KiB budget.");
      expect(unlisted.stdout).toMatch(/OVER {2}\/aidlc\/requests {2}/);
      // A listed route past its 312 KiB ceiling fails too.
      rmSync(path.join(fixture, "server/app/list"), { recursive: true });
      writeFileSync(path.join(fixture, "listed.js"), chunkOf(313));
      const past = run();
      expect(past.status).toBe(1);
      expect(past.stdout).toMatch(/OVER {2}\/aidlc\/requests\/\[id\]/);
    } finally {
      rmSync(fixture, { recursive: true, force: true });
    }
  });
});
