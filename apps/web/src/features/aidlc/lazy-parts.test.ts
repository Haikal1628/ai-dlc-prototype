import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The AI-DLC project and run pages load what their first paint doesn't show on demand (bundle budget, 19 Dec 2026):
 * the project page's members, parts and settings tabs (Runs is the default) and the run page's network view (the
 * stepper is the default). Each arrives through next/dynamic with a loading shape held by useDelayedFlag, inside a
 * ChunkBoundary.
 */
const HERE = import.meta.dirname;
const src = (f: string) => readFileSync(path.join(HERE, f), "utf8");
/** Value imports only: `import type` loads nothing. */
const staticFrom = (s: string) => [...s.matchAll(/^import\s+(?!type\b)[^;]*?from\s+["']([^"']+)["']/gm)].map((m) => m[1]!);
const lazy = (s: string, spec: string) => new RegExp(`dynamic\\(\\s*\\(\\)\\s*=>\\s*import\\(["']${spec.replace(/[.]/g, "\\.")}["']\\)[\\s\\S]*?ssr:\\s*false`).test(s);

describe("lazy parts of the AI-DLC project and run pages", () => {
  it("the project page imports Runs statically and the other tabs only through next/dynamic", () => {
    const s = src("project-screen.tsx");
    expect(staticFrom(s)).toContain("./project-runs");
    for (const tab of ["./project-members", "./project-parts", "./project-settings-tab"]) {
      expect(staticFrom(s)).not.toContain(tab);
      expect(lazy(s, tab)).toBe(true);
    }
  });
  it("the Requests tab keeps its table static and loads the board (not the default view) through next/dynamic", () => {
    const s = src("project-runs.tsx");
    expect(staticFrom(s)).not.toContain("./project-board");
    expect(lazy(s, "./project-board")).toBe(true);
    expect(s).toMatch(/loading:\s*\(\)\s*=>\s*<LazyShape\b/);
    expect(s).toMatch(/<ChunkBoundary>/);
  });
  it("the run flow imports the stepper statically and the network view only through next/dynamic; the run page reads the legend from its own file", () => {
    const f = src("components/run-flow.tsx");
    expect(staticFrom(f)).toContain("./run-stepper");
    expect(staticFrom(f)).not.toContain("./network-view");
    expect(lazy(f, "./network-view")).toBe(true);
    expect(staticFrom(src("run-screen.tsx"))).not.toContain("./components/network-view");
  });
  it("each lazy part shows a loading shape through useDelayedFlag, inside a ChunkBoundary", () => {
    const shape = src("components/lazy-shape.tsx");
    expect(shape).toMatch(/useDelayedFlag\(true\)/);
    for (const f of ["project-screen.tsx", "components/run-flow.tsx"]) {
      expect(src(f)).toMatch(/loading:\s*\(\)\s*=>\s*<LazyShape\b/);
      expect(src(f)).toMatch(/<ChunkBoundary>/);
    }
  });
});
