import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PLAIN_STEPS } from "@starterkit/shared/aidlc/plain";
import { DASH_STEPS } from "./office-dash";

/**
 * The 3D office loads on demand, but a module it shares with the run page's first load is split into a file of its own,
 * which costs that page several hundred bytes (measured 28 Dec 2026: 659 B on /aidlc/requests/[id], whose ceiling leaves
 * about a KiB). So the office takes what it needs of these from small files: who-words.ts and event-pages.ts.
 */
const HERE = import.meta.dirname;
const SHARED = ["plain-words", "use-run-events", "aidlc/plain"];
const valueImports = (s: string) => [...s.matchAll(/^import\s+(?!type\b)[^;]*?from\s+["']([^"']+)["']/gm)].map((m) => m[1]!);
const files = [
  ...readdirSync(HERE).filter((f) => f.startsWith("office-")).map((f) => f),
  ...readdirSync(path.join(HERE, "components")).filter((f) => f.startsWith("office-")).map((f) => `components/${f}`),
  ...readdirSync(path.join(HERE, "office")).map((f) => `office/${f}`),
].filter((f) => /\.tsx?$/.test(f) && !f.includes(".test."));

describe("what the 3D office costs the run page's first load", () => {
  it("no file of the office imports the run page's own modules as values", () => {
    expect(files.length).toBeGreaterThan(20);
    for (const f of files) for (const from of valueImports(readFileSync(path.join(HERE, f), "utf8")))
      expect(SHARED.some((x) => from.endsWith(x)), `${f} imports ${from}`).toBe(false);
  });
  it("the wall screen's own list of steps is the request page's", () => { expect(DASH_STEPS).toEqual(PLAIN_STEPS); });
});
