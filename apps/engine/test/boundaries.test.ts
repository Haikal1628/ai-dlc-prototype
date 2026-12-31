import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { violations } from "./boundaries";

const ROOT = path.resolve(import.meta.dir, "..");
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : e.name.endsWith(".ts") ? [path.join(dir, e.name)] : []));
const read = (dir: string) => files(path.join(ROOT, dir)).map((f) => ({ f: path.relative(ROOT, f), src: readFileSync(f, "utf8") }));

describe("engine boundaries (AGENTS.md §1)", () => {
  test("src/ imports only @starterkit/shared, node:, bun and its own files; no HTTP listener", () => {
    expect(violations(read("src"), "src")).toEqual([]);
  });
  test("tools/ imports only playwright-core, node:, bun and other tools; no HTTP listener", () => {
    expect(violations(read("tools"), "tools")).toEqual([]);
    const bad = [
      { f: "tools/a.ts", src: `import { claudeCli } from "../src/claude";` },
      { f: "tools/b.ts", src: `import express from "express";` },
      { f: "tools/c.ts", src: `Bun.serve({ fetch: () => new Response("") });` },
      { f: "tools/d.ts", src: `import http from "node:http";\nhttp.createServer(() => {});` },
    ];
    // The one allowed listener is allowed only on 127.0.0.1, and only under its own name.
    const serve = (host: string) => `Bun.serve({ hostname: ${host}, port: 1, fetch: () => new Response("") });`;
    expect(violations([{ f: "tools/static-page-server.ts", src: serve('"127.0.0.1"') }], "tools")).toEqual([]);
    expect(violations([{ f: "tools/static-page-server.ts", src: serve('"0.0.0.0"') }], "tools")).toHaveLength(1);
    expect(violations([{ f: "tools/static-page-server.ts", src: serve("process.env.HOST") }], "tools")).toHaveLength(1);
    expect(violations([{ f: "tools/other.ts", src: serve('"127.0.0.1"') }], "tools")).toHaveLength(1);
    expect(violations(bad, "tools").map((v) => v.split(":")[0])).toEqual(bad.map((b) => b.f));
    expect(violations([{ f: "tools/ok.ts", src: `import { chromium } from "playwright-core";\nimport path from "node:path";` }], "tools")).toEqual([]);
  });
  // A bare rename fails on Windows when an indexer or an editor reads the folder at that moment; lock.ts has a wait of its own.
  test("src/ puts a file or folder in place through proc.ts, which rides out Windows holding it", () => {
    expect(read("src").filter(({ src }) => /\brenameSync\b/.test(src)).map(({ f }) => path.basename(f)).sort()).toEqual(["lock.ts", "proc.ts"]);
  });
  test("tests never start the Claude CLI or reach the network", () => {
    expect(violations(read("test").filter(({ f }) => !f.endsWith("boundaries.test.ts") && !f.endsWith("boundaries.ts")), "test")).toEqual([]);
  });
  test("fixtures: each kind of violation is caught, the allowed imports pass", () => {
    const bad = [
      { f: "src/a.ts", src: `import { x } from "@starterkit/web/x";` },
      { f: "src/b.ts", src: `import { db } from "../../api/src/kernel/db";` },
      { f: "src/c.ts", src: `import pg from "pg";` },
      { f: "src/d.ts", src: `Bun.serve({ port: 1, fetch: () => new Response("") });` },
      { f: "src/e.ts", src: `import { y } from "@/lib/y";` },
    ];
    expect(violations(bad, "src").map((v) => v.split(":")[0])).toEqual(bad.map((b) => b.f));
    const tests = [{ f: "test/x.test.ts", src: `Bun.spawn(["claude", "-p", "hi"]);` }, { f: "test/y.test.ts", src: `await fetch("https://example.com");` }, { f: "test/z.test.ts", src: `import { claudeCli } from "../src/claude";` }];
    expect(violations(tests, "test").map((v) => v.split(":")[0])).toEqual(tests.map((t) => t.f));
    // Only a server on 127.0.0.1 that the test started itself: any other host, localhost included, is the network.
    const far = ["http://localhost:4801/health", "http://127.0.0.2:4801/", "http://127.0.0.1.example.com/", "https://127.0.0.1:4801/", "http://127.0.0.1:@evil.host/"]
      .map((u, i) => ({ f: `test/n${i}.test.ts`, src: `await fetch("${u}");` }));
    expect(violations(far, "test").map((v) => v.split(":")[0])).toEqual(far.map((t) => t.f));
    expect(violations([{ f: "test/local.test.ts", src: "await fetch(`http://127.0.0.1:${port}/health`);" }], "test")).toEqual([]);
    const ok = [{ f: "src/ok.ts", src: `import { triage } from "@starterkit/shared/aidlc/run";\nimport path from "node:path";\nimport { $ } from "bun";\nimport { a } from "./a";` }];
    expect(violations(ok, "src")).toEqual([]);
  });
});
