import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { POLICY, buildReady, ciResult, intakeDone, newRun, triaged } from "@starterkit/shared/aidlc/run";
import { choiceOf, describeRun, metricsText, nextCommand, pickAnswer, pickOf, runCli, viewer } from "../src/cli";
import { stubAgents } from "../src/stub";
import { computeMetrics } from "@starterkit/shared/aidlc/metrics";
import { sh } from "../src/proc";
import { SCRATCH, track } from "./helpers";

setDefaultTimeout(120_000);
const CLI = path.resolve(import.meta.dir, "../src/cli.ts");

describe("engine CLI (stub agents)", () => {
  test("a person drives a light run from the command line; the requester decides G2 of their own run (PRD 0.78)", async () => {
    const project = track(path.join(SCRATCH, `cli-${process.pid}`));
    rmSync(project, { recursive: true, force: true });
    rmSync(`${project}.aidlc-home`, { recursive: true, force: true });
    const cli = (...args: string[]) => sh(["bun", CLI, ...args, "--project", project], path.dirname(CLI));

    expect((await cli("sample")).exit).toBe(0);
    const sub = await cli("submit", "--as", "Rina:Owner", "--title", "Fix typo in the greeting label", "--text", "The greeting label has a typo users notice.");
    expect(sub.exit).toBe(0);
    expect(sub.out).toMatch(/Run 1/);
    const adv = await cli("advance", "1");
    expect(adv.out).toMatch(/Waiting for an Admin \(final approval\)/);
    expect(adv.out).toMatch(/Now: Waiting for the final approval: whether the work goes into the app\./);
    const ok = await cli("g2", "1", "approve", "--as", "Rina:Approver", "--reason", "Evidence read");
    expect(ok.exit).toBe(0);
    expect(ok.out).toMatch(/Merged/);
    const show = await cli("show", "1");
    expect(show.out).toMatch(/Merge\s+done/);
  });

  test("soloDeveloper on main is an accepted no-op (PRD 0.78): the project loads, the requester approves G2, no waiver is logged", async () => {
    const project = path.join(SCRATCH, `cli-solo-${process.pid}`);
    rmSync(project, { recursive: true, force: true });
    rmSync(`${project}.aidlc-home`, { recursive: true, force: true });
    const cli = (...args: string[]) => sh(["bun", CLI, ...args, "--project", project], path.dirname(CLI));
    const git = (...args: string[]) => sh(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...args], project);

    expect((await cli("sample")).exit).toBe(0);
    const file = path.join(project, ".aidlc/project.json");
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), soloDeveloper: true }, null, 2) + "\n");
    expect((await git("commit", "-qam", "one developer")).exit).toBe(0);

    expect((await cli("submit", "--as", "Dimas:Owner", "--title", "Fix typo in the greeting label", "--text", "The greeting label has a typo users notice.")).exit).toBe(0);
    expect((await cli("advance", "1")).out).toMatch(/Waiting for an Admin \(final approval\)/);
    const ok = await cli("g2", "1", "approve", "--as", "Dimas:Approver", "--reason", "Evidence read");
    expect(ok.exit).toBe(0);
    expect(ok.out).toMatch(/Merged/);
    expect((await sh(["git", "log", "-1", "--format=%s", "main"], project)).out).toMatch(/Merge run 1/);
    const events = readFileSync(path.join(`${project}.aidlc-home`, "runs/1/events.jsonl"), "utf8");
    expect(events).not.toMatch(/solo developer|separation of duties|waived/i);
    expect(events).not.toContain("+solo"); // a no-op leaves no mark on the policy version either (pesanan A2)
    expect(events).toContain("The requester, a Product Owner or an Admin decides.");
  });

  test("pipeline: one terminal, every agent in order, Setuju / Ubah / Tolak asked at G1 and G2, then merged", async () => {
    const project = track(path.join(SCRATCH, `cli-pipeline-${process.pid}`));
    rmSync(project, { recursive: true, force: true });
    rmSync(`${project}.aidlc-home`, { recursive: true, force: true });
    const git = (...args: string[]) => sh(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...args], project);
    const quiet = <T>(f: () => Promise<T>) => { const log = console.log; const out: string[] = []; console.log = (...a: unknown[]) => { out.push(a.join(" ")); }; return f().then((v) => ({ v, out: out.join("\n") }), (e) => { throw e; }).finally(() => { console.log = log; }); };

    expect((await quiet(() => runCli(["sample", "--project", project], async () => stubAgents()))).v).toBe(0);
    const file = path.join(project, ".aidlc/project.json");
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), soloDeveloper: true }, null, 2) + "\n");
    expect((await git("commit", "-qam", "one developer")).exit).toBe(0);

    const asked: string[] = [];
    const g1 = ["hmm", "ubah", "", "Tambahkan pesan perpisahan yang sopan", "iya setuju"];
    const ask = async (q: string) => {
      asked.push(q);
      if (q.startsWith("G1")) return g1.shift() ?? "setuju";
      if (q.startsWith("Apa yang harus diubah")) return g1.shift() ?? "x";
      if (q.startsWith("G2")) return "setuju";
      if (q.startsWith("Pilih nomor")) return "1";
      return "setuju";
    };
    const argv = ["pipeline", "--as", "Dimas", "--title", "Tambah salam perpisahan", "--text", "Tambah fitur salam perpisahan di aplikasi.", "--project", project];
    const { v, out } = await quiet(() => runCli(argv, async () => stubAgents(), ask));
    expect(v).toBe(0);
    expect(asked.filter((q) => q.startsWith("G1")).length).toBe(3); // "hmm" (asked again), "ubah", then "iya setuju" on the new plan
    expect(asked.filter((q) => q.startsWith("G2")).length).toBe(1);
    expect(out).toMatch(/Jawab setuju, ubah atau tolak/);
    expect(out).toMatch(/Run 1: selesai/);
    expect(out).toMatch(/Merge\s+done/);
    expect((await sh(["git", "log", "-1", "--format=%s", "main"], project)).out).toMatch(/Merge run 1/);
  });

  test("an answer in several words is taken whole, quoted or not; any other choice followed by more words is refused, never cut", () => {
    expect(choiceOf("answer", ["Use", "the", "blue", "one"])).toBe("Use the blue one");
    expect(choiceOf("answer", [])).toBeUndefined();
    expect(choiceOf("g2", ["rework"])).toBe("rework");
    expect(() => choiceOf("g2", ["rework", "make", "it", "blue"])).toThrow('Not understood: make it blue. Give a reason with --reason "...".');
  });

  test("a question in the pipeline takes an option by its number or the person's own words; a number no option has is asked again", () => {
    const options = ["Day first", "Month first"];
    expect([pickAnswer("2", options), pickAnswer(" Year first, please ", options), pickAnswer("20 rows", options)]).toEqual(["Month first", "Year first, please", "20 rows"]);
    expect([pickAnswer("0", options), pickAnswer("3", options), pickAnswer("  ", options)]).toEqual([null, null, null]);
  });

  test("pickOf reads the answer as typed", () => {
    expect(["iya setuju", "Setuju", "s", "ya", "OK"].map(pickOf)).toEqual(["setuju", "setuju", "setuju", "setuju", "setuju"]);
    expect(["ubah", "U"].map(pickOf)).toEqual(["ubah", "ubah"]);
    expect(["tolak", "t"].map(pickOf)).toEqual(["tolak", "tolak"]);
    expect(["", "nanti", "sip"].map(pickOf)).toEqual([null, null, null]);
  });

  test("soloDeveloper only on a run branch, not on main, changes nothing: the requester decides their own G2 either way (PRD 0.78)", async () => {
    const project = path.join(SCRATCH, `cli-solo-branch-${process.pid}`);
    rmSync(project, { recursive: true, force: true });
    rmSync(`${project}.aidlc-home`, { recursive: true, force: true });
    const cli = (...args: string[]) => sh(["bun", CLI, ...args, "--project", project], path.dirname(CLI));

    expect((await cli("sample")).exit).toBe(0);
    expect((await cli("submit", "--as", "Dimas:Owner", "--title", "Fix typo in the greeting label", "--text", "The greeting label has a typo users notice.")).exit).toBe(0);
    expect((await cli("advance", "1")).out).toMatch(/Waiting for an Admin \(final approval\)/);
    // the working copy (the run branch) says solo; main does not
    const file = path.join(project, ".aidlc/project.json");
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), soloDeveloper: true }, null, 2) + "\n");
    const self = await cli("g2", "1", "approve", "--as", "Dimas:Approver", "--reason", "Evidence read");
    expect(self.exit).toBe(0);
    expect(self.out).toMatch(/Merged/);
    expect(readFileSync(path.join(`${project}.aidlc-home`, "runs/1/events.jsonl"), "utf8")).not.toContain("+solo");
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
    expect(adv.out).toMatch(/a run 1: Waiting for an Admin \(final approval\)/);
    expect(adv.out).toMatch(/b run 2: Waiting for an Admin \(final approval\)/);
    expect(adv.out).toMatch(/Wall time: \d+ s/);
    expect((await fleet("g2", "a", "1", "approve", "--as", "Dimas:Approver")).out).toMatch(/Merged/);
    const sum = await fleet("summary");
    expect(sum.out).toMatch(/Projects 2, runs 2/);
    expect(sum.out).toMatch(/merged 1/);
    expect(sum.out).toMatch(/Waiting on people 1/);
    expect((await fleet("fly")).exit).toBe(2);
  });

  test("fleet: an answer in several words is taken whole there too, and words that would be dropped are refused", async () => {
    const base = track(path.join(SCRATCH, `cli-fleet-answer-${process.pid}`));
    rmSync(base, { recursive: true, force: true });
    const a = path.join(base, "a");
    const agents = async () => stubAgents({ question: { by: "Builder", q: { text: "Which label?", options: ["The blue one", "The red one"], blocking: true } } });
    const said: string[] = [], log = console.log;
    const fleet = (...args: string[]) => runCli(["fleet", ...args, "--as", "Rina:Owner", "--fleet", path.join(base, "home"), "--projects", `a=${a}`], agents);
    console.log = (...x: unknown[]) => { said.push(x.join(" ")); };
    try {
      await runCli(["sample", "--project", a], agents);
      await fleet("submit", "a", "--title", "Fix typo in the greeting label", "--text", "The label has a typo.");
      await fleet("advance");
      expect(said.at(-2)).toContain("a run 1:");
      await expect(fleet("parked", "a", "1", "resume", "at", "once")).rejects.toThrow("Not understood: at once.");
      await fleet("answer", "a", "1", "Use", "the", "blue", "one");
    } finally { console.log = log; }
    const events = readFileSync(path.join(base, "home/projects/a/runs/1/events.jsonl"), "utf8");
    expect(events).toContain("Answer: Use the blue one.");
  });

  test("an unknown command or a bad --as prints usage and fails", async () => {
    const project = track(path.join(SCRATCH, `cli-bad-${process.pid}`));
    expect((await sh(["bun", CLI, "fly", "--project", project], path.dirname(CLI))).exit).toBe(2);
    expect((await sh(["bun", CLI, "submit", "--as", "Rina", "--project", project], path.dirname(CLI))).out).toMatch(/Name:Role/);
  });

  test("the help says who decides as PRD 0.78 does: the requester, a Product Owner or an Admin, no separation of duties (pesanan A2)", async () => {
    const project = track(path.join(SCRATCH, `cli-help-${process.pid}`));
    const help = (await sh(["bun", CLI, "fly", "--project", project], path.dirname(CLI))).out;
    expect(help).not.toMatch(/did not request|separation of duties|another Approver/i);
    for (const cmd of ["g1", "g2", "g3"]) expect(help).toMatch(new RegExp(`${cmd} <id> [^\\n]*\\n?[^\\n]*requester`));
  });
});

describe("engine CLI: what a person reads", () => {
  test("show on a parked run prints the six-line failure card under the status line", () => {
    const T = 1_800_000_000_000, M = { cost: 0.1, ms: 10 };
    let r = buildReady(triaged(intakeDone(newRun({ id: 4, title: "Fix typo in a label", text: "The label says Recieve.", requester: "Rina", at: T }), T), T), T, M);
    r = ciResult(buildReady(ciResult(r, false, T, 10), T, M), false, T, 10, POLICY);
    const out = describeRun(r);
    expect(out).toMatch(/Now: Paused: /);
    for (const line of ["What failed:", "Cause:", "Caused by: agent", "Impact:", "Attempts:", "Next:"]) expect(out).toContain(line);
    expect(describeRun(buildReady(triaged(intakeDone(newRun({ id: 5, title: "x", text: "y", requester: "Rina", at: T }), T), T), T, M))).not.toContain("What failed:");
    // A parked run says who acts on it, once, beside the card's own "Next:".
    expect(out.match(/^Decide with: parked 4 resume\|replan\|close --as <Name>:\w+ \(the [^)]+\)$/m)).not.toBeNull();
    expect(out.match(/Next:/g)!.length).toBe(1);
  });

  test("a run waiting on a person names the command and the role, by the job name people see", () => {
    const T = 1_800_000_000_000, M = { cost: 0.1, ms: 10 };
    const r = buildReady(triaged(intakeDone(newRun({ id: 7, title: "x", text: "y", requester: "Rina", at: T }), T), T), T, M);
    expect(nextCommand({ ...r, stage: "g1" })).toBe("g1 7 approve|change|reject --as <Name>:Owner (the Product Owner)");
    expect(nextCommand({ ...r, stage: "verified" })).toBe("g2 7 approve|rework|reject --as <Name>:Approver (the Admin)");
    expect(nextCommand({ ...r, stage: "g3" })).toBe("g3 7 release|hold|cancel --as <Name>:Owner (the Product Owner)");
    expect(describeRun({ ...r, stage: "verified" })).toContain("Decide with: g2 7 approve|rework|reject --as <Name>:Approver (the Admin)");
    // While agents or CI work, nobody needs to type anything.
    expect(nextCommand(r)).toBeNull();
    expect(describeRun(r)).not.toContain("Decide with:");
  });

  test("--as takes the role or its job name, in any case or spacing", () => {
    for (const as of ["Dimas:Approver", "Dimas:Tech Lead", "Dimas:techlead", "Dimas:tech-lead"]) expect(viewer(as)).toEqual({ person: "Dimas", role: "Approver" });
    expect(viewer("Rina:Product Owner")).toEqual({ person: "Rina", role: "Owner" });
    expect(viewer("Ana:project admin")).toEqual({ person: "Ana", role: "Admin" });
    // The G2 seat shows as "Admin" too (decision 31 revised): the role's id wins, so "Admin" is the Admin.
    expect(viewer("Ana:Admin")).toEqual({ person: "Ana", role: "Admin" });
    expect(() => viewer("Dimas:Boss")).toThrow(/Approver \(Admin\)/);
    expect(() => viewer("Dimas")).toThrow(/Name:Role/);
  });
});

describe("engine CLI: metrics", () => {
  test("prints the five metrics with their exploration label; False PASS reads 'not measured' without a human label", () => {
    const out = metricsText(computeMetrics([]).total);
    expect(out).toMatch(/Exploration numbers/);
    for (const line of ["VDR:", "CVD:", "pass^3:", "False PASS QA: not measured", "AC gap rate: not measured", "Waiting on people per delivery (proxy; active effort not measured):"]) expect(out).toContain(line);
  });
});

describe("--live", () => {
  test("liveLine shows time, actor, title, cost and the start of the text", async () => {
    const { liveLine } = await import("../src/store");
    const line = liveLine({ v: 3, run: 1, seq: 5, at: Date.UTC(2026, 11, 17, 15, 36, 0), actor: "Builder", kind: "step", title: "Change ready", text: "Wrote src/a.js\nand tests", cost: 0.289, policyVersion: "p", source: "agent", basis: "narrative" } as never);
    expect(line).toContain("Builder");
    expect(line).toContain("Change ready ($0.29): Wrote src/a.js and tests");
  });
  test("activityLine puts an agent's own step in the same columns, marked with >", async () => {
    const { activityLine, liveLine } = await import("../src/store");
    const at = Date.UTC(2026, 11, 18, 2, 25, 30);
    const a = activityLine("Builder", "Reading src/app.js", at);
    const e = liveLine({ v: 3, run: 1, seq: 5, at, actor: "Builder", kind: "step", title: "Step started", policyVersion: "p", source: "system", basis: "evidence" } as never);
    expect(a.endsWith("Builder        > Reading src/app.js")).toBe(true);
    expect(a.slice(0, a.indexOf(">"))).toBe(e.slice(0, e.indexOf("Step started")));
    // A block's further lines sit under its text, at the same column.
    const b = activityLine("Builder", "Editing src/app.js\n- old\n+ new", at).split("\n");
    expect(b.length).toBe(3);
    expect(b[1]!.indexOf("- old")).toBe(b[0]!.indexOf("Editing"));
    expect(b[2]!.trim()).toBe("+ new");
  });
  test("LiveRunStore prints each event it saves, after the save", async () => {
    const { LiveRunStore } = await import("../src/store");
    const { mkdtempSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const printed: string[] = [];
    const s = new LiveRunStore(mkdtempSync(path.join(tmpdir(), "live-")), (l) => printed.push(l));
    const ev = (seq: number, title: string) => ({ v: 3, run: 1, seq, at: 0, actor: "Orchestrator", kind: "step", title, text: "", policyVersion: "p", source: "system", basis: "evidence" }) as never;
    await s.create({ run: { id: 1 }, seq: 1 } as never, [ev(1, "Request sent")]);
    await s.save({ run: { id: 1 }, seq: 2 } as never, [ev(2, "Triage")], 1);
    expect(printed.map((l) => l.trim().split(/\s+/).slice(1).join(" "))).toEqual(["Orchestrator Request sent", "Orchestrator Triage"]);
  });
});
