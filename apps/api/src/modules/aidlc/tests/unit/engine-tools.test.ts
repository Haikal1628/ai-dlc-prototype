// Settings / AI helpers says what the AI works with from `aidlc/engine-tools.ts`; these hold it to the engine's own code.
import { afterEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { SKILL_FILES, SLOP_FILES } from "@starterkit/engine/src/antislop";
import { runCi } from "@starterkit/engine/src/ci";
import { AGENT_SKILLS, CHECKS_RUN_ON, SKILLS_AGENT } from "@starterkit/shared/aidlc/engine-tools";

const made: string[] = [];
const folder = () => { const d = mkdtempSync(path.join(tmpdir(), "aidlc-tools-")); made.push(d); return d; };
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

describe("the tools behind the AI", () => {
  it("the skills named are the ones the engine hands out, to the UI/UX Designer alone", () => {
    expect(AGENT_SKILLS.map((s) => s.folder).sort()).toEqual([...new Set(Object.values(SKILL_FILES).map((f) => f.split("/")[0]!))].sort());
    const skilled = Object.entries(SLOP_FILES).filter(([, files]) => files.some((f) => f in SKILL_FILES)).map(([role]) => role);
    expect(skilled).toEqual([SKILLS_AGENT.toLowerCase()]);
  });

  it("the checks run on the server without a sandbox: a check command reads a file outside its project", async () => {
    expect(CHECKS_RUN_ON).toBe("server");
    const outside = path.join(folder(), "outside.txt");
    writeFileSync(outside, "seen from the check");
    const run = await runCi(folder(), { ci: [[process.execPath, "-e", `console.log(await Bun.file(${JSON.stringify(outside)}).text())`]], builderPaths: [], lockedPaths: [], maxDiffLines: 400, highRiskPaths: [], areas: [], sharedPaths: [] });
    expect(run.pass).toBe(true);
    expect(run.commands[0]?.tail).toBe("seen from the check");
  });
});
