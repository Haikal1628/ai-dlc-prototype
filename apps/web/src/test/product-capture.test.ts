import { execFileSync, spawnSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import reference from "../../tests/e2e/capture/reference.json" with { type: "json" };

/** A module to preload is named by its URL: node takes a Windows path's "C:" for a scheme. */
const clock = pathToFileURL(path.resolve(import.meta.dirname, "../../tests/e2e/capture/clock.mjs")).href;
/** The bun that runs these tests (`bun run test`): the name `bun` may be npm's wrapper on Windows, which node can't start. */
const BUN = /bun(\.exe)?$/i.test(process.env.npm_execpath ?? "") ? process.env.npm_execpath! : "bun";
describe("test-only product capture clock", () => {
  it("refuses the seed in production or on an ordinary database before opening a connection", () => {
    const seed = path.resolve(import.meta.dirname, "../../../api/test/fixtures/product-capture.ts");
    for (const env of [
      { NODE_ENV: "production", DATABASE_URL: "postgresql://localhost/product_capture_e2e" },
      { NODE_ENV: "test", DATABASE_URL: "postgresql://localhost/product_e2e" },
    ] as const) {
      const result = spawnSync(BUN, [seed], { env: { ...process.env, ...env, E2E_PRODUCT_CAPTURE: "1" }, encoding: "utf8" });
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("Product capture seed requires test mode and a dedicated _capture_e2e database.");
    }
  });
  it("refuses production and ordinary test processes", () => {
    for (const env of [{ NODE_ENV: "production", E2E_PRODUCT_CAPTURE: "1" }, { NODE_ENV: "test", E2E_PRODUCT_CAPTURE: "0" }] as const) {
      const result = spawnSync(process.execPath, ["--import", clock, "-e", "Date.now()"], { env: { ...process.env, ...env }, encoding: "utf8" });
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("The product capture clock requires");
    }
  });
  it("pins Date construction and Date.now without freezing timers", () => {
    const output = execFileSync(process.execPath, ["--import", clock, "-e",
      "setTimeout(() => console.log(JSON.stringify([Date.now(), new Date().toISOString(), new Date(0).toISOString()])), 5)"], {
      env: { ...process.env, NODE_ENV: "test", E2E_PRODUCT_CAPTURE: "1" }, encoding: "utf8",
    });
    expect(JSON.parse(output.trim().split("\n").at(-1)!)).toEqual([Date.parse(reference.now), reference.now, "1970-01-01T00:00:00.000Z"]);
  });
  it("defaults empty build directories safely and refuses the dev directory, including normalized paths", () => {
    const config = path.resolve(import.meta.dirname, "../../playwright.config.ts");
    const script = `const {default: c} = await import(${JSON.stringify(pathToFileURL(config).href)}); console.log(c.webServer[1].env.NEXT_DIST_DIR)`;
    for (const value of ["", "   ", ".next", "./.next/", ".next/cache", ".next-e2e/../.next", ".next-e2e/capture"]) {
      const result = spawnSync(BUN, ["-e", script], { encoding: "utf8", env: {
        ...process.env, NEXT_DIST_DIR: value, E2E_DATABASE_URL: "postgresql://localhost/capture_e2e",
      } });
      if (!value.trim() || value === ".next-e2e/capture") {
        expect(result.status).toBe(0);
        expect(result.stdout.trim()).toBe(value.trim() || ".next-e2e");
      } else {
        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain("E2E NEXT_DIST_DIR must be outside the dev .next directory.");
      }
    }
  }, 30_000); // seven processes, one after the other
});
