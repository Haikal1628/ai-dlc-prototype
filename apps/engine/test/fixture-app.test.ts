import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import type { Viewer } from "@starterkit/shared/aidlc/run";
import { triage } from "@starterkit/shared/aidlc/triage";
import { readFileSync } from "node:fs";
import { runCi } from "../src/ci";
import { Engine } from "../src/engine";
import { createAppFixture } from "../src/fixture";
import { git } from "../src/git";
import { readProject } from "../src/project";
import { stubAgents } from "../src/stub";
import { SCRATCH, track } from "./helpers";

/** E5.5: a realistic target (API, UI, shared types, unit tests, locked acceptance tests) for the E5.6 runs. */
setDefaultTimeout(300_000);
const RINA: Viewer = { person: "Rina", role: "Owner" };
let n = 0;
async function fresh() {
  const dir = track(path.join(SCRATCH, `app-${process.pid}-${n++}`));
  rmSync(dir, { recursive: true, force: true });
  await createAppFixture(dir);
  return dir;
}

describe("realistic target fixture (E5.5)", () => {
  test("has an API part with an auth folder, a UI part, shared types, unit tests and locked acceptance tests, committed and CI green", async () => {
    const dir = await fresh();
    for (const f of ["shared/types.ts", "api/tasks.ts", "api/auth/session.ts", "ui/render.ts", "test/api.test.ts", "test/ui.test.ts", "test/acceptance/tasks.accept.test.ts"]) {
      expect(existsSync(path.join(dir, f))).toBe(true);
    }
    const cfg = await readProject(dir);
    expect(cfg).toMatchObject({ builderPaths: ["api/", "ui/", "shared/", "test/"], lockedPaths: ["test/acceptance/"] });
    expect((await git(dir, "status", "--porcelain")).out.trim()).toBe("");
    const ci = await runCi(dir, cfg);
    expect(ci.pass).toBe(true);
    expect(ci.commands[0]?.tail).toMatch(/\b(1[0-9]|[2-9][0-9]) pass/);
  });

  test("a light change under ui/ reaches verified; one under api/auth/ moves to the full path", async () => {
    const ui = await fresh();
    const e1 = new Engine({ dir: ui, home: `${ui}-home`, agents: stubAgents({ good: {}, builds: [{ "ui/labels.ts": 'export const EMPTY = "No tasks yet.";\nexport const DONE = "Done";\nexport const OPEN = "Open";\n' }] }) });
    const a = (await e1.submit(RINA, "Fix typo in the empty list label", "The empty list label says Tasks yet.")).id;
    expect((await e1.advance(a)).stage).toBe("verified");

    const auth = await fresh();
    const e2 = new Engine({ dir: auth, home: `${auth}-home`, agents: stubAgents({ good: {}, builds: [{ "api/auth/session.ts": "export const TTL_MINUTES = 30;\n" }] }) });
    const b = (await e2.submit(RINA, "Fix typo in the empty list label", "The empty list label says Tasks yet.")).id;
    expect(await e2.advance(b)).toMatchObject({ stage: "g1", triage: { path: "full", risk: "High" } });
  });

  test("E5.6 layer 2 run: the label 'Expired' lives only in api/auth/session.ts, and the request reads as light", async () => {
    const dir = await fresh();
    const out = (await git(dir, "grep", "-l", "Expired")).out.trim().split(/\r?\n/).filter(Boolean);
    expect(out).toEqual(["api/auth/session.ts"]);
    expect(readFileSync(path.join(dir, "api/auth/session.ts"), "utf8")).toContain('"Expired"');
    expect(triage("Change the label 'Expired' to 'Timed out'", "The label 'Expired' should read 'Timed out'.")).toMatchObject({ path: "light", risk: "Low" });
  });
});
