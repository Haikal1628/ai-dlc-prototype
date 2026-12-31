import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { starterConfig } from "@starterkit/shared/aidlc/new-project";
import type { Viewer } from "@starterkit/shared/aidlc/run";
import { Engine } from "../src/engine";
import { git } from "../src/git";
import { stubAgents, type StubScript } from "../src/stub";
import { freshProject, stopServers } from "./helpers";

/** PRD 19.3 M-2: a request may bring another framework, with settings files at the root nobody listed when the project was made. */
setDefaultTimeout(120_000);
afterAll(stopServers);
const RINA: Viewer = { person: "Rina", role: "Owner" };

async function run(name: string, builds: StubScript["builds"]) {
  const dir = await freshProject(name);
  writeFileSync(path.join(dir, ".aidlc/project.json"), JSON.stringify(starterConfig({ testScript: false, entries: [{ name: "src", dir: true }] })));
  mkdirSync(path.join(dir, "src"), { recursive: true });
  await git(dir, "add", "-A"); await git(dir, "commit", "-q", "-m", "starter");
  const engine = new Engine({ dir, home: `${dir}-home`, worktrees: `${dir}-trees`, agents: stubAgents({ builds }) });
  const { id } = await engine.submit(RINA, "Add a farewell message", "Users get a farewell message with their name when they leave.");
  if ((await engine.advance(id)).stage === "g1") await engine.decideG1(id, RINA, "approve", "");
  const r = await engine.advance(id);
  return { r, dir, events: (await engine.since(id, {})).events, files: (await git(dir, "ls-tree", "-r", "--name-only", `aidlc/run-${id}`)).out.split("\n") };
}

describe("a request that brings another framework", () => {
  test("its settings files at the root and folders of its own pass, with nobody touching the project's settings", async () => {
    const t = await run("m2-next", [{ "next.config.ts": "export default {};\n", "tsconfig.json": "{}\n", "app/page.tsx": "export default () => null;\n", ".env.example": "KUNCI=isi-sendiri\n" }]);
    expect(t.r.stage).toBe("verified");
    expect(t.files).toEqual(expect.arrayContaining(["next.config.ts", "tsconfig.json", "app/page.tsx", ".env.example"]));
    expect(t.events.filter((e) => e.kind === "command").at(-1)!.text).not.toContain("how the tests are run");
  });
  test.each([[".env", "KUNCI=1\n"], [".aidlc/lain.json", "{}"], ["test/acceptance/lama.test.ts", "x"]])("%s is still refused", async (file, text) => {
    const t = await run(`m2-no-${file.replace(/\W+/g, "-")}`, [{ [file]: text, "src/a.ts": "export {};\n" }]);
    expect(t.events.filter((e) => e.title === "Gate refused").map((e) => e.text)[0]).toContain(file);
    expect(t.files).not.toContain(file);
  });
  test("a change to how the tests run is said to QA: it could hide what a locked test looks at", async () => {
    const t = await run("m2-setup", [{ "bunfig.toml": '[test]\npreload = ["./src/siap.ts"]\n', "src/siap.ts": "export {};\n" }]);
    expect(t.r.stage).toBe("verified");
    expect(t.events.filter((e) => e.kind === "command").at(-1)!.text).toContain("NOTE This change also changes how the tests are run: bunfig.toml, src/siap.ts.");
  });
});
