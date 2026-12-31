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
  it("the Decision card loads only what some decisions show on demand, each inside a ChunkBoundary: G3's parts, the AI recommendation, the clash box, the note, the answer, the parked ways and G2's evidence", () => {
    const s = src("components/decision-card.tsx");
    for (const f of ["./g3-facts", "./recommendation-box", "./decision-fields", "./decision-picked", "./decision-parked", "./g2-facts", "./g1-facts", "./decision-term", "./due-line", "./untried-notice"]) {
      expect(staticFrom(s)).not.toContain(f);
      expect(lazy(s, f)).toBe(true);
    }
    // Each call on its own line has ssr: false and a loading shape (the shared regex can run past one call into the next).
    const calls = s.split("\n").filter((l) => /= dynamic\(/.test(l));
    expect(calls).toHaveLength(13);
    // The first-time tip floats over the card and takes no room, so it has no shape to hold; the others hold theirs.
    for (const l of calls) expect(l).toMatch(l.includes("./decision-tip") ? /ssr: false, loading: \(\) => null/ : /ssr: false, loading: \(\) => <LazyShape h=\{\d+\} \/>/);
    for (const c of ["ReadyBlock", "ReleaseFacts", "RecommendationBox", "PlanClash", "ParkedWays", "PickedNote", "NoteField", "G2Facts", "DecisionTip", "PlanFacts", "TermLine", "DueLine", "UntriedNotice"]) expect(s).toMatch(new RegExp(`<ChunkBoundary><${c}\\b`));
  });
  it("a product's plan loads on the run page only for the request that writes one", () => {
    const s = src("run-screen.tsx");
    expect(staticFrom(s)).not.toContain("./components/product-plan");
    expect(lazy(s, "./components/product-plan")).toBe(true);
    expect(s).toMatch(/<ChunkBoundary><ProductPlan\b/);
  });
  it("the project page imports Runs statically and the other tabs only through next/dynamic", () => {
    const s = src("project-screen.tsx");
    expect(staticFrom(s)).toContain("./project-runs");
    for (const tab of ["./project-members", "./project-parts", "./project-settings-tab", "./project-care", "./project-product"]) {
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
  it("the run flow takes the page's own stepper and loads the network view only through next/dynamic; the run page reads the legend from its own file", () => {
    const f = src("components/run-flow.tsx");
    expect(staticFrom(f)).not.toContain("./run-stepper");
    expect(staticFrom(src("run-screen.tsx"))).toContain("./components/flow-stepper");
    expect(staticFrom(f)).not.toContain("./network-view");
    expect(lazy(f, "./network-view")).toBe(true);
    expect(staticFrom(src("run-screen.tsx"))).not.toContain("./components/network-view");
  });
  it("the run page and its flow never read the network themselves: its model loads with the drawing or the 3D office", () => {
    for (const f of ["run-screen.tsx", "components/run-flow.tsx"]) {
      const from = staticFrom(src(f)).map((x) => x.replace(/^\.+\//, ""));
      for (const heavy of ["network", "run-network", "work-model"]) expect(from, f).not.toContain(heavy);
    }
  });
  it("the Activity tab (not the default) loads through next/dynamic, with its feed and its wording of the events", () => {
    const s = src("run-screen.tsx"), from = staticFrom(s);
    for (const heavy of ["./components/activity-tab", "./components/activity-feed", "./activity", "./activity-entries", "./use-activity"]) expect(from).not.toContain(heavy);
    expect(lazy(s, "./components/activity-tab")).toBe(true);
    expect(s).toMatch(/<ChunkBoundary><ActivityTab\b/);
    expect(s).toMatch(/activity-tab"\), \{ ssr: false, loading: \(\) => <LazyShape\b/);
  });
  it("the run page's dialogs (full path, stop, the check of QA's result) are one lazy part, not one each", () => {
    const s = src("run-screen.tsx");
    expect(lazy(s, "./components/run-dialogs")).toBe(true);
    for (const d of ["move-full-dialog", "stop-dialog", "check-qa-dialog"]) {
      expect(s).not.toContain(`./components/${d}`);
      expect(staticFrom(src("components/run-dialogs.tsx"))).toContain(`./${d}`);
    }
  });
  it("the shell takes Help's key and the kill switch's failure from their own small files, not the closed panel's or dialog's", () => {
    for (const f of ["side-bar.tsx", "components/help-panel.tsx", "kill-row.tsx"]) {
      for (const from of staticFrom(src(f))) expect(from, f).not.toMatch(/\/(help-v2|kill-model)$/);
    }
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
