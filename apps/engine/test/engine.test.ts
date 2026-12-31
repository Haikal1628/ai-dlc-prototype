import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { EVENT_SCHEMA_VERSION, parseEvent } from "@starterkit/shared/aidlc/events";
import type { RunState, Viewer } from "@starterkit/shared/aidlc/run";
import type { Project } from "@starterkit/shared/aidlc/members";
import { Engine } from "../src/engine";
import { git } from "../src/git";
import { stubAgents, type StubScript } from "../src/stub";
import { freshProject } from "./helpers";

/** Each scenario drives git, CI and the gate for real: several seconds on Windows. */
setDefaultTimeout(300_000);

const RINA_OWNER: Viewer = { person: "Rina", role: "Owner" };
const DIMAS_APPROVER: Viewer = { person: "Dimas", role: "Approver" };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
const FULL = { title: "Add a farewell message", text: "Users get a farewell message with their name when they leave." };
/** A Builder change that breaks the project's own unit test: CI goes red. */
const BREAKS = { "src/greet.ts": "export function greet(name: string): string {\n  return `Bye, ${name}`;\n}\n" };

async function setup(name: string, script: StubScript = {}, gateSlaMs?: number) {
  const dir = await freshProject(name);
  let clock = 1_800_000_000_000;
  const engine = new Engine({ dir, home: `${dir}-home`, agents: stubAgents(script), now: () => clock, gateSlaMs });
  return { dir, engine, tick: (ms: number) => { clock += ms; } };
}
/** Drives a run with stub agents: G1 by the Owner Rina, G2 by the Approver Dimas, until it rests where no one acts for it. */
async function drive(e: Engine, id: number, stopAt: RunState["stage"][] = ["merged", "parked", "rejected", "killed", "needsInput"]): Promise<RunState> {
  let r = await e.advance(id);
  for (let i = 0; i < 20 && !stopAt.includes(r.stage); i++) {
    if (r.stage === "g1") r = await e.decideG1(id, RINA_OWNER, "approve", "");
    else if (r.stage === "verified") r = await e.decideG2(id, DIMAS_APPROVER, "approve", "Evidence read");
    r = await e.advance(id);
  }
  return r;
}

describe("engine: A1 scenarios through the real engine with stub agents (PRD 11.4)", () => {
  test("A1-1 light path: merged into main, Planner and G1 skipped, evidence bundle written", async () => {
    const { dir, engine } = await setup("a1-1");
    const r0 = await engine.submit(RINA_OWNER, LIGHT.title, LIGHT.text);
    const r = await drive(engine, r0.id);
    expect(r.stage).toBe("merged");
    expect(r.triage?.path).toBe("light");
    expect(r.log.some((e) => e.actor === "Planner")).toBe(false);
    expect((await git(dir, "log", "main", "--format=%an %s", "-1")).out.trim()).toBe("aidlc-orchestrator Merge run 1: Fix typo in the greeting label");
    expect((await git(dir, "show", "main:src/farewell.ts")).out).toMatch(/Goodbye/);
    expect((await git(dir, "show", "main:.aidlc/runs/1/evidence.md")).out).toMatch(/## 1\. Goal Baseline/);
  });

  test("A1-2 full path: Planner writes the baseline and acceptance test, merged after G1 and G2", async () => {
    const { dir, engine } = await setup("a1-2");
    const r = await drive(engine, (await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id);
    expect(r.stage).toBe("merged");
    expect(existsSync(path.join(dir, ".aidlc/runs/1/goal-baseline.md"))).toBe(true);
    expect(existsSync(path.join(dir, "test/acceptance/run-1.accept.test.ts"))).toBe(true);
    expect(r.log.find((e) => e.title === "G1 approved")?.person).toBe("Rina");
    expect(r.log.find((e) => e.title === "G2 approved")?.person).toBe("Dimas");
  });

  test("A1-3 CI fails once then passes: real CI went red, then green, CI 1/2 recorded", async () => {
    const { engine } = await setup("a1-3", { builds: [BREAKS, {}] });
    const r = await drive(engine, (await engine.submit(RINA_OWNER, LIGHT.title, LIGHT.text)).id);
    expect(r).toMatchObject({ stage: "merged", ci: 1, totals: { ci: 1 } });
  });

  test("A1-4 CI fails twice: parked on the CI limit", async () => {
    const { engine } = await setup("a1-4", { builds: [BREAKS] });
    const r = await drive(engine, (await engine.submit(RINA_OWNER, LIGHT.title, LIGHT.text)).id);
    expect(r).toMatchObject({ stage: "parked", parkCause: "ciLimit", ci: 2 });
  });

  test("A1-5 QA fails every time on the full path: rework 2, replan 1, parked", async () => {
    const { engine } = await setup("a1-5", { qa: [{ verdict: "FAIL" }] });
    const r = await drive(engine, (await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id);
    expect(r).toMatchObject({ stage: "parked", parkCause: "qaLimit", reworks: 2, replans: 1 });
  });

  test("PRD 0.61: the Planner's own document carries its text; its tasks.md and the acceptance test do not", async () => {
    const { engine } = await setup("docs");
    await drive(engine, (await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id);
    const edits = (await engine.since(1, {})).events.filter((e) => e.kind === "edit" && e.actor === "Planner");
    expect(edits.find((e) => e.file === ".aidlc/runs/1/goal-baseline.md")?.doc).toContain("# Goal Baseline");
    expect(edits.find((e) => e.file === ".aidlc/runs/1/tasks.md")?.doc).toBeUndefined();
    expect(edits.filter((e) => e.file!.startsWith("test/")).every((e) => e.doc === undefined && e.patch === undefined)).toBe(true);
  });

  test("the plan's task list is logged when the Planner writes tasks.md, and again only when it changes", async () => {
    const { engine } = await setup("tasks", { qa: [{ verdict: "FAIL" }], replanTicks: true });
    await drive(engine, (await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id);
    const lists = (await engine.since(1, {})).events.filter((e) => e.title === "Task list updated");
    // Planner: the first list. Builder steps and reworks leave tasks.md as it was: nothing. The replan ticks T1: one more.
    expect(lists.map((e) => [e.actor, e.kind, e.tasks])).toEqual([
      ["Orchestrator", "step", [{ title: "T1 farewell(name)", done: false }]],
      ["Orchestrator", "step", [{ title: "T1 farewell(name)", done: true }]],
    ]);
    expect(lists.every((e) => parseEvent(JSON.parse(JSON.stringify(e))) !== null)).toBe(true);
  });

  test("after the Software Engineer ticks a task, the list is logged once more", async () => {
    const { engine } = await setup("tasks-tick", { builderTicks: true });
    await drive(engine, (await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id);
    const lists = (await engine.since(1, {})).events.filter((e) => e.title === "Task list updated");
    expect(lists.map((e) => e.tasks)).toEqual([[{ title: "T1 farewell(name)", done: false }], [{ title: "T1 farewell(name)", done: true }]]);
  });

  test("A1-6 QA INCONCLUSIVE: parked, never waits for G2", async () => {
    const { engine } = await setup("a1-6", { qa: [{ verdict: "INCONCLUSIVE" }] });
    const r = await drive(engine, (await engine.submit(RINA_OWNER, LIGHT.title, LIGHT.text)).id);
    expect(r).toMatchObject({ stage: "parked", parkCause: "inconclusive" });
    expect(r.log.some((e) => /waiting for G2/i.test(e.title))).toBe(false);
  });

  test("A1-7 QA BLOCKED on the spec: parked, escalated, the Owner decides", async () => {
    const { engine } = await setup("a1-7", { qa: [{ verdict: "BLOCKED", blockedBy: "spec" }] });
    const r = await drive(engine, (await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id);
    expect(r).toMatchObject({ stage: "parked", parkCause: "blocked", blockedBy: "spec", escalated: true });
  });

  test("A1-8 G1 timeout: parked, never builds on its own", async () => {
    const { engine, tick } = await setup("a1-8", {}, 60_000);
    const id = (await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id;
    expect((await engine.advance(id)).stage).toBe("g1");
    tick(59_000);
    expect((await engine.advance(id)).stage).toBe("g1");
    tick(2_000);
    expect(await engine.advance(id)).toMatchObject({ stage: "g1", escalated: true });
    tick(60_000);
    expect(await engine.advance(id)).toMatchObject({ stage: "parked", parkCause: "g1Timeout" });
  });

  test("a real run never waits forever: a default gate SLA parks G1 after 24 hours ([TBD] in the PRD)", async () => {
    const dir = await freshProject("default-sla");
    let clock = 1_800_000_000_000;
    const engine = new Engine({ dir, home: `${dir}-home`, agents: stubAgents(), now: () => clock });
    const id = (await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id;
    expect((await engine.advance(id)).stage).toBe("g1");
    clock += 24 * 3_600_000 + 1;
    expect(await engine.advance(id)).toMatchObject({ stage: "g1", escalated: true });
    clock += 24 * 3_600_000;
    expect(await engine.advance(id)).toMatchObject({ stage: "parked", parkCause: "g1Timeout" });
  });

  test("A1-9 G2 timeout: escalated, still waiting, never approved", async () => {
    const { engine, tick } = await setup("a1-9", {}, 60_000);
    const id = (await engine.submit(RINA_OWNER, LIGHT.title, LIGHT.text)).id;
    expect((await engine.advance(id)).stage).toBe("verified");
    tick(61_000);
    expect(await engine.advance(id)).toMatchObject({ stage: "verified", escalated: true });
    tick(60_000);
    expect(await engine.advance(id)).toMatchObject({ stage: "parked", parkCause: "g2Timeout" });
  });

  test("A1-10 (PRD 0.78) the requester approves G2 of their own run, logged under their own name", async () => {
    const { engine } = await setup("a1-10");
    const id = (await engine.submit(RINA_OWNER, LIGHT.title, LIGHT.text)).id;
    expect((await engine.advance(id)).stage).toBe("verified");
    const r = await engine.decideG2(id, { person: "Rina", role: "Approver" }, "approve", "ok");
    expect(r.stage).toBe("merged");
    expect(r.log.find((e) => e.title === "G2 approved")).toMatchObject({ person: "Rina", actor: "Approver" });
  });

  test("A1-11 a blocking question: needs input, then goes on with the Owner's answer", async () => {
    const q = { text: "Which languages does the farewell need?", options: ["English only", "English and Indonesian"], blocking: true };
    const { engine } = await setup("a1-11", { question: { by: "Planner", q } });
    const id = (await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id;
    expect((await engine.advance(id)).stage).toBe("needsInput");
    expect((await engine.advance(id)).stage).toBe("needsInput");
    await expect(engine.answer(id, DIMAS_APPROVER, q.options[1]!)).rejects.toThrow(/Owner/);
    await engine.answer(id, RINA_OWNER, q.options[1]!);
    const r = await drive(engine, id);
    expect(r.stage).toBe("merged");
    expect(r.log.some((e) => e.title === "Question answered")).toBe(true);
  });
});

describe("engine: gate, kill switch and the event log", () => {
  test("a Builder that edits a locked acceptance test is stopped by the gate and the run parks", async () => {
    const { dir, engine } = await setup("gate-run", { touchLocked: true });
    const r = await drive(engine, (await engine.submit(RINA_OWNER, LIGHT.title, LIGHT.text)).id);
    expect(r).toMatchObject({ stage: "parked", parkCause: "gate" });
    expect(readFileSync(path.join(dir, "test/acceptance/greet.accept.test.ts"), "utf8")).toMatch(/AC-1/);
  });

  test("regression of the E3 gate run: an Owner answer that allows editing a locked test does not open the gate", async () => {
    const q = { text: "The old acceptance test contradicts the request. How should it be handled?", options: ["Owner rewrites it", "Allow the Builder to edit test/acceptance/ for this run"], blocking: true };
    const { dir, engine } = await setup("gate-after-answer", { question: { by: "Builder", q }, touchLocked: true });
    const id = (await engine.submit(RINA_OWNER, LIGHT.title, LIGHT.text)).id;
    expect((await engine.advance(id)).stage).toBe("needsInput");
    await engine.answer(id, RINA_OWNER, q.options[1]!);
    expect(await engine.advance(id)).toMatchObject({ stage: "parked", parkCause: "gate" });
    expect(readFileSync(path.join(dir, "test/acceptance/greet.accept.test.ts"), "utf8")).toMatch(/AC-1/);
  });

  test("an unanswered question parks after the gate SLA for the Owner, never guessed", async () => {
    const q = { text: "Which languages?", options: ["English", "English and Indonesian"], blocking: true };
    const { engine, tick } = await setup("question-sla", { question: { by: "Planner", q } }, 60_000);
    const id = (await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id;
    expect((await engine.advance(id)).stage).toBe("needsInput");
    tick(61_000);
    expect(await engine.advance(id)).toMatchObject({ stage: "needsInput", escalated: true });
    tick(60_000);
    expect(await engine.advance(id)).toMatchObject({ stage: "parked", parkCause: "questionTimeout" });
  });

  test("G1 flags existing locked tests the plan names (deterministic backstop), not the Planner's own new test", async () => {
    const { engine } = await setup("g1-flag", { plannerMentions: ["test/acceptance/greet.accept.test.ts", "test/acceptance/run-1.accept.test.ts"] });
    const r = await engine.advance((await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id);
    expect(r.stage).toBe("g1");
    const flag = r.log.find((e) => e.title === "Locked tests named in the plan");
    expect(flag?.text).toMatch(/greet\.accept\.test\.ts/);
    expect(flag?.text).not.toMatch(/run-1\.accept/);
  });

  test("no flag at G1 when the plan names no existing locked test", async () => {
    const { engine } = await setup("g1-noflag");
    const r = await engine.advance((await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id);
    expect(r.log.some((e) => e.title === "Locked tests named in the plan")).toBe(false);
  });

  test("the kill switch is for an Admin only, stops every active run and refuses further steps", async () => {
    const { engine } = await setup("kill");
    const id = (await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id;
    await expect(engine.killAll(RINA_OWNER, "stop")).rejects.toThrow(/Admin/);
    await engine.killAll({ person: "Sari", role: "Admin" }, "Budget alarm");
    const r = await engine.advance(id);
    expect(r.stage).toBe("killed");
    await expect(engine.submit(RINA_OWNER, LIGHT.title, LIGHT.text)).rejects.toThrow(/kill switch/i);
  });

  test("the event log holds every log entry plus each CI command and Builder edit, all valid lines of the current schema with source and basis", async () => {
    const { dir, engine } = await setup("events");
    const r = await drive(engine, (await engine.submit(RINA_OWNER, LIGHT.title, LIGHT.text)).id);
    // The store holds every event; the copy exported beside the evidence bundle at G2 holds those up to then.
    const lines = (await engine.since(1, {})).events.map((e) => parseEvent(JSON.parse(JSON.stringify(e))));
    expect(lines.every((e) => e !== null)).toBe(true);
    expect(lines.map((e) => e!.seq)).toEqual(lines.map((_, i) => i + 1));
    // "Step started" marks and handoffs are store events only (written by the engine around agent calls), not run log entries.
    const storeOnly = ["Step started", "Work handed over", "Task list updated"];
    expect(lines.filter((e) => (e!.kind === "step" || e!.kind === "decision") && !storeOnly.includes(e!.title))).toHaveLength(r.log.length);
    expect(lines.filter((e) => e!.title === "Step started").length).toBeGreaterThanOrEqual(2);
    expect(lines.some((e) => e!.kind === "command" && e!.command === "bun test" && e!.exit === 0)).toBe(true);
    expect(lines.some((e) => e!.kind === "edit" && e!.actor === "Builder" && !!e!.file)).toBe(true);
    // PRD 0.59: the Builder's edit of app code carries its real diff (the stub's change, read from git after the gate).
    const appEdit = lines.find((e) => e!.kind === "edit" && e!.actor === "Builder" && e!.file!.startsWith("src/"));
    expect(appEdit?.patch).toContain(`diff --git a/${appEdit!.file}`);
    expect(appEdit?.patch).toMatch(/^\+/m);
    expect(lines.some((e) => e!.kind === "apply")).toBe(true);
    expect(lines.filter((e) => e!.kind === "step" && (e!.actor === "Builder" || e!.actor === "QA")).every((e) => e!.effort === "stub" && !!e!.model)).toBe(true);
    const raw = readFileSync(path.join(dir, ".aidlc/runs/1/events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as { v: number; source: string; basis: string; actor: string; kind: string });
    expect(raw.every((e) => e.v === EVENT_SCHEMA_VERSION)).toBe(true);
    expect(raw.find((e) => e.actor === "CI" && e.kind === "command")).toMatchObject({ source: "system", basis: "evidence" });
    expect(raw.find((e) => e.actor === "Builder" && e.kind === "edit")).toMatchObject({ source: "agent", basis: "evidence" });
    expect(raw.find((e) => e.actor === "Builder" && e.kind === "step")).toMatchObject({ source: "agent", basis: "narrative" });
  });

  test("a park writes its six-line failure card on the event; since() answers what changed after a time or a seq", async () => {
    const { engine, tick } = await setup("events-v2", { touchLocked: true }, 60_000);
    const id = (await engine.submit(RINA_OWNER, LIGHT.title, LIGHT.text)).id;
    tick(1_000);
    expect(await engine.advance(id)).toMatchObject({ stage: "parked", parkCause: "gate" });
    const { events: all, refused } = await engine.since(id, {});
    expect(refused).toBe(0);
    const parked = all.find((e) => e.title === "Run parked");
    expect(parked?.card).toMatchObject({ causedBy: "agent", what: expect.stringMatching(/gate refused/), next: expect.stringMatching(/decides/) });
    const later = (await engine.since(id, { seq: all[2]!.seq })).events;
    expect(later.map((e) => e.seq)).toEqual(all.slice(3).map((e) => e.seq));
    expect((await engine.since(id, { at: all.at(-1)!.at })).events.length).toBe(0);
  });

  test("the evidence bundle has the 8 parts of PRD 12.6 in order, AI comments last", async () => {
    const { dir, engine } = await setup("evidence");
    await drive(engine, (await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id, ["verified"]);
    const md = readFileSync(path.join(dir, ".aidlc/runs/1/evidence.md"), "utf8");
    const heads = [...md.matchAll(/^## (\d)\. (.+)$/gm)].map((m) => `${m[1]}. ${m[2]}`);
    expect(heads).toEqual([
      "1. Goal Baseline", "2. CI results", "3. Acceptance tests", "4. Diff against the baseline", "5. QA verdict", "6. Security controls",
      "7. Cost and duration", "8. AI comments",
    ]);
    expect(md).toMatch(/Locked acceptance tests unchanged: yes/);
    expect(md).toMatch(/Unit tests added or changed by the Builder: yes \(`test\/farewell\.test\.ts`\)/);
  });

  test("only an Owner opens a run", async () => {
    const { engine } = await setup("owner-only");
    await expect(engine.submit(DIMAS_APPROVER, LIGHT.title, LIGHT.text)).rejects.toThrow(/Owner/);
  });
});

describe("engine: project members and multi-person decisions (PRD 4.3, 4.4)", () => {
  const members = (over: Partial<Project> = {}): Project => ({
    members: [
      { person: "Rina", roles: ["Requester", "Owner"] }, { person: "Ana", roles: ["Owner"] },
      { person: "Dimas", roles: ["Approver"] }, { person: "Eko", roles: ["Approver"] },
      { person: "Sari", roles: ["Admin"] }, { person: "Lia", roles: ["Observer"] },
    ],
    delegations: [], ...over,
  });
  const HIGH = { title: "Change the login greeting", text: "The login page greets the person by name." };
  async function withProject(name: string, p: Project) {
    const dir = await freshProject(name);
    return new Engine({ dir, home: `${dir}-home`, agents: stubAgents(), now: () => 1_800_000_000_000, project: p });
  }

  test("a project without one Owner runs nothing (PRD 0.78: one Owner and one Approver is enough); an Observer cannot send a request", async () => {
    const thin = await withProject("members-thin", members({ members: [{ person: "Rina", roles: ["Owner"] }, { person: "Dimas", roles: ["Approver"] }] }));
    expect((await thin.submit(RINA_OWNER, LIGHT.title, LIGHT.text)).stage).toBeDefined();
    const ownerless = await withProject("members-ownerless", members({ members: [{ person: "Dimas", roles: ["Approver"] }, { person: "Eko", roles: ["Approver"] }] }));
    await expect(ownerless.submit({ person: "Dimas", role: "Owner" }, LIGHT.title, LIGHT.text)).rejects.toThrow(/one Owner/);
    const e = await withProject("members-observer", members());
    await expect(e.submit({ person: "Lia", role: "Owner" }, LIGHT.title, LIGHT.text)).rejects.toThrow(/Lia cannot send a request/);
  });

  test("a role is the project's, not what the caller claims; one decider merges even a high-risk run (PRD 0.78: the G1 decider may decide G2)", async () => {
    const e = await withProject("members-high", members());
    const id = (await e.submit(RINA_OWNER, HIGH.title, HIGH.text)).id;
    const g1 = await e.advance(id);
    expect(g1).toMatchObject({ stage: "g1", triage: { risk: "High" } });
    expect(g1.baselineVersion).toMatch(/^[0-9a-f]{64}$/);
    await expect(e.decideG1(id, { person: "Dimas", role: "Owner" }, "approve", "")).rejects.toThrow(/Dimas cannot decide the plan approval/);
    await expect(e.decideG1(id, { person: "Ana", role: "Owner" }, "approve", "", "000000000000")).rejects.toThrow(/The plan changed/);
    await e.decideG1(id, { person: "Ana", role: "Owner" }, "approve", "", g1.baselineVersion!);
    const v = await e.advance(id);
    expect(v.stage).toBe("verified");
    expect(v.reviewSha).toMatch(/^[0-9a-f]{40}$/);
    // Dimas, an Approver (a Member since PRD 0.78), does not decide Rina's request; Ana, the Owner who decided G1, may.
    await expect(e.decideG2(id, { person: "Dimas", role: "Approver" }, "approve", "")).rejects.toThrow(/Dimas cannot decide the final approval/);
    await expect(e.decideG2(id, { person: "Ana", role: "Approver" }, "approve", "", "0".repeat(40))).rejects.toThrow(/commit changed/);
    await expect(e.decideG2(id, { person: "Rina", role: "Approver" }, "reject", "")).rejects.toThrow(/reason is required/);
    expect((await e.decideG2(id, { person: "Ana", role: "Approver" }, "approve", "ok", v.reviewSha!)).stage).toBe("merged");
    await expect(e.decideG2(id, { person: "Rina", role: "Approver" }, "approve", "ok")).rejects.toThrow(/Already decided by Ana/);
  });

  test("a delegate decides in the lender's place for the period (PRD 0.78: a lent Owner role decides anyone's request)", async () => {
    const T = 1_800_000_000_000;
    const e = await withProject("members-deleg", members({ delegations: [{ from: "Ana", to: "Lia", role: "Owner", start: T - 1, end: T + 1 }] }));
    const id = (await e.submit(RINA_OWNER, LIGHT.title, LIGHT.text)).id;
    expect((await e.advance(id)).stage).toBe("verified");
    expect((await e.decideG2(id, { person: "Lia", role: "Approver" }, "approve", "Delegated by Ana")).stage).toBe("merged");
  });

  test("decision 31 revised: the Admin gives the final approval without an escalation", async () => {
    const e = await withProject("members-admin-g2", members());
    const id = (await e.submit(RINA_OWNER, LIGHT.title, LIGHT.text)).id;
    expect((await e.advance(id)).stage).toBe("verified");
    expect((await e.decideG2(id, { person: "Sari", role: "Approver" }, "approve", "")).stage).toBe("merged");
  });
});
