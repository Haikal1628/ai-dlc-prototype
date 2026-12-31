import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { looseFiles, planAlsoChanges, type RunState } from "@starterkit/shared/aidlc/run";
import type { AgentInput } from "../src/agents";
import { Engine } from "../src/engine";
import { git } from "../src/git";
import { taskPrompt } from "../src/prompts";
import { stubAgents } from "../src/stub";
import { freshProject } from "./helpers";

setDefaultTimeout(120_000);
const RINA = { person: "Rina", role: "Owner" as const };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };

describe("a refused change is not paid for twice (run #3, 23 Dec 2026)", () => {
  test("a file outside the area: the rest is back in place for the next try, the outside file is not", async () => {
    const dir = await freshProject("kept-area"), f = path.join(dir, ".aidlc/project.json");
    writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, "utf8")), builderPaths: ["src/", "lib/", "test/"], areas: [{ id: "core", name: "Greetings", paths: ["src/", "test/"] }] }, null, 2));
    await git(dir, "add", "-A");
    await git(dir, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "areas");
    const seen: { restored?: boolean; own: string | null; outside: boolean }[] = [];
    const text = "export const page = \"Bali é\";\n";
    const stub = stubAgents({ builds: [{ "src/page.ts": text, "lib/x.ts": "export const x = 1;\n" }, {}] });
    const agents = { ...stub, builder: (i: AgentInput) => {
      const own = path.join(i.dir, "src/page.ts");
      seen.push({ restored: i.restored, own: existsSync(own) ? readFileSync(own, "utf8").replace(/\r\n/g, "\n") : null, outside: existsSync(path.join(i.dir, "lib/x.ts")) });
      return stub.builder(i);
    } };
    const engine = new Engine({ dir, home: `${dir}-home`, agents });
    const r = await engine.advance((await engine.submit(RINA, LIGHT.title, LIGHT.text, { area: "core" })).id);
    expect(seen).toEqual([{ restored: undefined, own: null, outside: false }, { restored: true, own: text, outside: false }]);
    expect([r.stage, r.reworks]).toEqual(["verified", 1]);
  });
  test("the prompt says the files are back, and only then", () => {
    const log = [{ actor: "Orchestrator", title: "Gate failed", text: "The UI/UX Designer changed a path it is not allowed to touch: src/a.ts.", at: 1 }];
    const input = { run: { id: 1, title: "t", text: "x", stage: "building", log, requester: "Rina" } as unknown as RunState, dir: ".", runDir: ".aidlc/runs/1/", attempt: 2, findings: [], ci: null };
    const paths = { builderPaths: ["src/"], lockedPaths: [] };
    expect(taskPrompt("designer", { ...input, restored: true }, paths)).toContain("its files are back in place");
    expect(taskPrompt("designer", input, paths)).toContain("refused and undone");
  });
});

describe("a file no part holds, named by the plan's tasks", () => {
  const cfg = { builderPaths: ["src/", "test/", "package.json", "README.md"], lockedPaths: ["test/acceptance/"], sharedPaths: ["src/shared/"], areas: [{ id: "a", name: "Page", paths: ["src/page/"] }] };
  test("only what the tasks name, where the Software Engineer may write, outside every part, shared folder and locked test", () => {
    expect(looseFiles("- [ ] Buat `package.json` dengan skrip dev\n- [ ] src/page/index.html, src/other/a.ts, src/shared/b.ts\n- [ ] run test/acceptance/x.test.ts\n- [ ] docs/readme.md", cfg)).toEqual(["package.json", "src/other/a.ts", "docs/readme.md"]);
    expect(looseFiles("- [ ] src/page/index.html", cfg)).toEqual([]);
  });
  test("it is on the run for the approval, by its path alone", () => {
    const run = { stage: "g1", area: cfg.areas[0]!, log: [] } as unknown as RunState;
    const r = planAlsoChanges(run, [], cfg.areas, 1, ["package.json"]);
    expect(r.alsoAreas).toEqual([{ id: "file:package.json", name: "package.json", paths: ["package.json"] }]);
    expect(r.log.at(-1)?.text).toStartWith("This plan also changes package.json.");
  });
});
