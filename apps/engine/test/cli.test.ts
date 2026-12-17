import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { rmSync } from "node:fs";
import path from "node:path";
import { POLICY, buildReady, ciResult, intakeDone, newRun, triaged } from "@starterkit/shared/aidlc/run";
import { describeRun, metricsText } from "../src/cli";
import { computeMetrics } from "@starterkit/shared/aidlc/metrics";
import { sh } from "../src/proc";
import { SCRATCH, track } from "./helpers";

setDefaultTimeout(120_000);
const CLI = path.resolve(import.meta.dir, "../src/cli.ts");

describe("engine CLI (stub agents)", () => {
  test("a person drives a light run from the command line, with separation of duties at G2", async () => {
    const project = track(path.join(SCRATCH, `cli-${process.pid}`));
    rmSync(project, { recursive: true, force: true });
    rmSync(`${project}.aidlc-home`, { recursive: true, force: true });
    const cli = (...args: string[]) => sh(["bun", CLI, ...args, "--project", project], path.dirname(CLI));

    expect((await cli("sample")).exit).toBe(0);
    const sub = await cli("submit", "--as", "Rina:Owner", "--title", "Fix typo in the greeting label", "--text", "The greeting label has a typo users notice.");
    expect(sub.exit).toBe(0);
    expect(sub.out).toMatch(/Run 1/);
    const adv = await cli("advance", "1");
    expect(adv.out).toMatch(/Waiting for a Tech Lead \(G2\)/);
    expect(adv.out).toMatch(/Now: Waiting on the Tech Lead to decide whether the work goes into the app\./);
    const self = await cli("g2", "1", "approve", "--as", "Rina:Approver");
    expect(self.exit).toBe(1);
    expect(self.out).toMatch(/requested this run/i);
    const ok = await cli("g2", "1", "approve", "--as", "Dimas:Approver", "--reason", "Evidence read");
    expect(ok.exit).toBe(0);
    expect(ok.out).toMatch(/Merged/);
    const show = await cli("show", "1");
    expect(show.out).toMatch(/Merge\s+done/);
  });

  test("fleet: runs of two projects from one command, with a cross-project summary and decisions per project", async () => {
    const base = track(path.join(SCRATCH, `cli-fleet-${process.pid}`));
    rmSync(base, { recursive: true, force: true });
    const [a, b] = [path.join(base, "a"), path.join(base, "b")];
    for (const d of [a, b]) expect((await sh(["bun", CLI, "sample", "--project", d], path.dirname(CLI))).exit).toBe(0);
    const fleet = (...args: string[]) => sh(["bun", CLI, "fleet", ...args, "--fleet", path.join(base, "home"), "--projects", `a=${a},b=${b}`, "--cap", "2"], path.dirname(CLI));
    for (const p of ["a", "b"]) {
      const r = await fleet("submit", p, "--as", "Rina:Owner", "--title", "Fix typo in the greeting label", "--text", "The label has a typo.");
      expect(r.exit).toBe(0);
    }
    const adv = await fleet("advance");
    expect(adv.exit).toBe(0);
    expect(adv.out).toMatch(/a run 1: Waiting for a Tech Lead \(G2\)/);
    expect(adv.out).toMatch(/b run 2: Waiting for a Tech Lead \(G2\)/);
    expect(adv.out).toMatch(/Wall time: \d+ s/);
    expect((await fleet("g2", "a", "1", "approve", "--as", "Dimas:Approver")).out).toMatch(/Merged/);
    const sum = await fleet("summary");
    expect(sum.out).toMatch(/Projects 2, runs 2/);
    expect(sum.out).toMatch(/merged 1/);
    expect(sum.out).toMatch(/Waiting on people 1/);
    expect((await fleet("fly")).exit).toBe(2);
  });

  test("an unknown command or a bad --as prints usage and fails", async () => {
    const project = track(path.join(SCRATCH, `cli-bad-${process.pid}`));
    expect((await sh(["bun", CLI, "fly", "--project", project], path.dirname(CLI))).exit).toBe(2);
    expect((await sh(["bun", CLI, "submit", "--as", "Rina", "--project", project], path.dirname(CLI))).out).toMatch(/Name:Role/);
  });
});

describe("engine CLI: what a person reads", () => {
  test("show on a parked run prints the six-line failure card under the status line", () => {
    const T = 1_800_000_000_000, M = { cost: 0.1, ms: 10 };
    let r = buildReady(triaged(intakeDone(newRun({ id: 4, title: "Fix typo in a label", text: "The label says Recieve.", requester: "Rina", at: T }), T), T), T, M);
    r = ciResult(buildReady(ciResult(r, false, T, 10), T, M), false, T, 10, POLICY);
    const out = describeRun(r);
    expect(out).toMatch(/Now: Parked: /);
    for (const line of ["What failed:", "Cause:", "Caused by: agent", "Impact:", "Attempts:", "Next:"]) expect(out).toContain(line);
    expect(describeRun(buildReady(triaged(intakeDone(newRun({ id: 5, title: "x", text: "y", requester: "Rina", at: T }), T), T), T, M))).not.toContain("What failed:");
  });
});

describe("engine CLI: metrics", () => {
  test("prints the five metrics with their exploration label; False PASS reads 'not measured' without a human label", () => {
    const out = metricsText(computeMetrics([]).total);
    expect(out).toMatch(/Exploration numbers/);
    for (const line of ["VDR:", "CVD:", "pass^3:", "False PASS QA: not measured", "AC gap rate: not measured", "Waiting on people per delivery (proxy; active effort not measured):"]) expect(out).toContain(line);
  });
});
