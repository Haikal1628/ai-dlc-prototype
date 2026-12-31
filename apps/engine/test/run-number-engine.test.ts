import { afterAll, expect, setDefaultTimeout, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Viewer } from "@starterkit/shared/aidlc/run";
import { Engine } from "../src/engine";
import { git, ORCHESTRATOR } from "../src/git";
import { lastRunOnMain } from "../src/project";
import { stubAgents } from "../src/stub";
import { cleanup, freshProject } from "./helpers";

/** A repository the AI worked in before brings its runs along: a new run starts after them and opens none of their files. */
setDefaultTimeout(300_000);
afterAll(cleanup);
const RINA: Viewer = { person: "Rina", role: "Owner" };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };

const older = async (dir: string, names: string[]) => {
  for (const n of names) {
    mkdirSync(path.join(dir, ".aidlc/runs", n), { recursive: true });
    writeFileSync(path.join(dir, ".aidlc/runs", n, "request.md"), `# An older request ${n}\n`);
  }
  await git(dir, "add", "-A");
  await git(dir, ...ORCHESTRATOR, "commit", "-q", "-m", "older runs");
};

test("the new run gets the next number and its own request; the older runs stay as they were", async () => {
  const dir = await freshProject("run-number");
  await older(dir, ["1", "2"]);
  const engine = new Engine({ dir, home: `${dir}-home`, agents: stubAgents({ builds: [{ "src/greet.ts": "export function greet(name: string): string {\n  return `Hi, ${name}`;\n}\n" }] }) });
  const run = await engine.submit(RINA, LIGHT.title, LIGHT.text);
  expect(run.id).toBe(3);
  expect(readFileSync(path.join(dir, ".aidlc/runs/3/request.md"), "utf8")).toContain(LIGHT.text);
  expect(readFileSync(path.join(dir, ".aidlc/runs/1/request.md"), "utf8")).toBe("# An older request 1\n");
});

test("only plain run numbers on main count", async () => {
  const dir = await freshProject("run-number-names");
  expect(await lastRunOnMain(dir)).toBe(0);
  await older(dir, ["4", "007", "12abc", "99999999999", "notes"]);
  expect(await lastRunOnMain(dir)).toBe(4);
});
