import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { rmSync } from "node:fs";
import path from "node:path";
import { sh } from "../src/proc";
import { SCRATCH } from "./helpers";

setDefaultTimeout(120_000);
const CLI = path.resolve(import.meta.dir, "../src/cli.ts");

describe("engine CLI (stub agents)", () => {
  test("a person drives a light run from the command line, with separation of duties at G2", async () => {
    const project = path.join(SCRATCH, `cli-${process.pid}`);
    rmSync(project, { recursive: true, force: true });
    rmSync(`${project}.aidlc-home`, { recursive: true, force: true });
    const cli = (...args: string[]) => sh(["bun", CLI, ...args, "--project", project], path.dirname(CLI));

    expect((await cli("sample")).exit).toBe(0);
    const sub = await cli("submit", "--as", "Rina:Owner", "--title", "Fix typo in the greeting label", "--text", "The greeting label has a typo users notice.");
    expect(sub.exit).toBe(0);
    expect(sub.out).toMatch(/Run 1/);
    const adv = await cli("advance", "1");
    expect(adv.out).toMatch(/Waiting for an Approver \(G2\)/);
    const self = await cli("g2", "1", "approve", "--as", "Rina:Approver");
    expect(self.exit).toBe(1);
    expect(self.out).toMatch(/requested this run/i);
    const ok = await cli("g2", "1", "approve", "--as", "Dimas:Approver", "--reason", "Evidence read");
    expect(ok.exit).toBe(0);
    expect(ok.out).toMatch(/Merged/);
    const show = await cli("show", "1");
    expect(show.out).toMatch(/Merge\s+done/);
  });

  test("an unknown command or a bad --as prints usage and fails", async () => {
    const project = path.join(SCRATCH, `cli-bad-${process.pid}`);
    expect((await sh(["bun", CLI, "fly", "--project", project], path.dirname(CLI))).exit).toBe(2);
    expect((await sh(["bun", CLI, "submit", "--as", "Rina", "--project", project], path.dirname(CLI))).out).toMatch(/Name:Role/);
  });
});
