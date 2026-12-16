import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { git } from "./git";

/**
 * The sample target project for the engine's tests and first real runs: a tiny TypeScript library with Bun tests,
 * one locked acceptance test, and its `.aidlc/project.json`. Created fresh in its own git repository.
 */
const FILES: Record<string, string> = {
  "package.json": JSON.stringify({ name: "aidlc-sample", private: true, type: "module", scripts: { test: "bun test" } }, null, 2) + "\n",
  "tsconfig.json": JSON.stringify({ compilerOptions: { strict: true, module: "esnext", target: "es2022", moduleResolution: "bundler", types: [] } }, null, 2) + "\n",
  "src/greet.ts": "export function greet(name: string): string {\n  return `Hello, ${name}`;\n}\n",
  "test/greet.test.ts": 'import { expect, test } from "bun:test";\nimport { greet } from "../src/greet";\n\ntest("greets by name", () => {\n  expect(greet("Ana")).toBe("Hello, Ana");\n});\n',
  "test/acceptance/greet.accept.test.ts": 'import { expect, test } from "bun:test";\nimport { greet } from "../../src/greet";\n\ntest("AC-1: the greeting names the person", () => {\n  expect(greet("Budi")).toContain("Budi");\n});\n',
  ".aidlc/project.json": JSON.stringify({ ci: [["bun", "test"]], builderPaths: ["src/", "test/"], lockedPaths: ["test/acceptance/"], maxDiffLines: 400 }, null, 2) + "\n",
};

export async function createFixture(dir: string): Promise<void> {
  for (const [f, text] of Object.entries(FILES)) {
    mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    writeFileSync(path.join(dir, f), text);
  }
  await git(dir, "init", "-q", "-b", "main");
  await git(dir, "config", "user.name", "sample-owner");
  await git(dir, "config", "user.email", "owner@sample.local");
  await git(dir, "config", "core.autocrlf", "false");
  await git(dir, "add", "-A");
  await git(dir, "commit", "-q", "-m", "Sample project");
}
