import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { EVENT_SCHEMA_VERSION, type RunEvent } from "@starterkit/shared/aidlc/events";
import { parseTitle } from "@starterkit/shared/aidlc/event-titles";
import { CONDITIONAL_AGENTS, type ConditionalAgent, type RunState, type Viewer } from "@starterkit/shared/aidlc/run";
import { Engine } from "../src/engine";
import { git } from "../src/git";
import type { AgentInput } from "../src/agents";
import { stubAgents, type StubScript } from "../src/stub";
import { freshProject } from "./helpers";

/** The eight agents of PRD 0.36 section 4.5, through the real engine, git, CI and gate, with stub agents (no model, no cost). */
setDefaultTimeout(90_000);

const RINA_OWNER: Viewer = { person: "Rina", role: "Owner" };
const DIMAS_APPROVER: Viewer = { person: "Dimas", role: "Approver" };
const FULL = { title: "Add a farewell message", text: "Users get a farewell message with their name when they leave." };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };

async function setup(name: string, script: StubScript = {}, o: { roles?: readonly ConditionalAgent[]; highRiskPaths?: string[] } = {}) {
  const dir = await freshProject(name);
  let clock = 1_800_000_000_000;
  const engine = new Engine({ dir, home: `${dir}-home`, agents: stubAgents(script), now: () => (clock += 1000), roles: o.roles ?? CONDITIONAL_AGENTS, ...(o.highRiskPaths ? { highRiskPaths: o.highRiskPaths } : {}) });
  return { dir, engine };
}
async function drive(e: Engine, id: number): Promise<RunState> {
  let r = await e.advance(id);
  for (let i = 0; i < 20 && !["merged", "parked", "rejected", "killed", "needsInput"].includes(r.stage); i++) {
    if (r.stage === "g1") r = await e.decideG1(id, RINA_OWNER, "approve", "");
    else if (r.stage === "verified") r = await e.decideG2(id, DIMAS_APPROVER, "approve", "Evidence read");
    r = await e.advance(id);
  }
  return r;
}
const events = async (e: Engine, id: number): Promise<RunEvent[]> => (await e.since(id, {})).events;
/** The agents in the order their steps started. */
const started = (evs: RunEvent[]) => evs.filter((x) => x.title === "Step started").map((x) => x.text.split(",")[0]);

describe("engine: the eight agents (PRD 4.5)", () => {
  test("where the Software Engineer leaves the plan or the design, QA reads it and G2's evidence shows it, with the Designer's own suggestions", async () => {
    const dir = await freshProject("eight-departures");
    let clock = 1_800_000_000_000;
    const stub = stubAgents({ ui: true, departures: [["Kept the theme legend visible: the plan hides it, the Designer's radiogroup was not built"]] });
    let seenByQa: string[] | undefined;
    const agents = {
      ...stub,
      // The Designer writes its alternative under the fixed heading, as its prompt asks.
      designer: async (i: AgentInput) => {
        const out = await stub.designer!(i);
        appendFileSync(path.join(dir, i.runDir, "design.md"), "\n## Differs from the plan\n\nA radiogroup instead of the hidden legend: one heading less.\n\n### Why\n\nScreen readers read it once.\n");
        return out;
      },
      qa: (i: AgentInput) => { seenByQa = i.departures; return stub.qa(i); },
    };
    const engine = new Engine({ dir, home: `${dir}-home`, agents, now: () => (clock += 1000), roles: CONDITIONAL_AGENTS });
    const r = await drive(engine, (await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id);
    expect(r.stage).toBe("merged");
    expect(seenByQa).toEqual(["Kept the theme legend visible: the plan hides it, the Designer's radiogroup was not built"]);
    const kept = (await git(dir, "show", "main:.aidlc/runs/1/departures.md")).out;
    expect(kept).toContain("- Kept the theme legend visible");
    const evidence = (await git(dir, "show", "main:.aidlc/runs/1/evidence.md")).out;
    expect(evidence).toMatch(/Departures from the plan or design\.md[^\n]*\n- Kept the theme legend visible/);
    // The Designer's section, its own sub-heading included, sits with the AI comments, read after the evidence.
    const notes = evidence.slice(evidence.indexOf("## 8. AI comments"));
    expect(notes).toContain("UI/UX Designer's suggestions that differ from the approved plan");
    expect(notes).toContain("A radiogroup instead of the hidden legend");
    expect(notes).toContain("Screen readers read it once.");
    // The Builder hands its account to QA with the code.
    const hand = (await events(engine, r.id)).find((x) => x.handoff?.from === "Builder")!.handoff!;
    expect(hand.artifacts.map((a) => a.path)).toContain(".aidlc/runs/1/departures.md");
  });

  test("a Software Engineer that reports no departure says so in the evidence, and QA gets no such block", async () => {
    const dir = await freshProject("eight-no-departures");
    const stub = stubAgents();
    let seenByQa: string[] | undefined = ["unset"];
    const engine = new Engine({ dir, home: `${dir}-home`, agents: { ...stub, qa: (i: AgentInput) => { seenByQa = i.departures; return stub.qa(i); } }, now: () => 1_800_000_000_000 });
    const r = await drive(engine, (await engine.submit(RINA_OWNER, LIGHT.title, LIGHT.text)).id);
    expect(r.stage).toBe("merged");
    expect(seenByQa).toBeUndefined();
    const evidence = (await git(dir, "show", "main:.aidlc/runs/1/evidence.md")).out;
    expect(evidence).toMatch(/Departures from the plan or design\.md[^\n]*\n- none reported/);
    expect(evidence).not.toContain("UI/UX Designer's suggestions");
  });

  test("the log reads in time order: an agent's result is stamped when it finished, after the step's own lines", async () => {
    const { engine } = await setup("eight-time-order", { ui: true }, { highRiskPaths: ["farewell"] });
    const r = await drive(engine, (await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id);
    expect(r.stage).toBe("merged");
    const evs = (await events(engine, r.id)).sort((a, b) => a.seq - b.seq);
    const back = evs.filter((x, i) => i > 0 && x.at < evs[i - 1]!.at).map((x) => `${x.seq} ${x.actor}: ${x.title}`);
    expect(back).toEqual([]);
    // Each result comes after the step that made it began, not at the same moment.
    const at = (title: string) => evs.find((x) => x.title === title)!.at;
    const begun = evs.filter((x) => x.title === "Step started" && x.text.startsWith("Designer,"))[0]!.at;
    expect(at("Screen design ready")).toBeGreaterThan(begun);
    expect(at("CI green")).toBeGreaterThan(evs.find((x) => x.title.startsWith("Ran "))!.at);
  });

  test("full path with every role: BA, System Analyst, Architect, G1, Designer, QA Automation, Builder, CI, Security, QA, merged", async () => {
    const { dir, engine } = await setup("eight-full", { ui: true }, { highRiskPaths: ["farewell"] });
    const r = await drive(engine, (await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id);
    expect(r.stage).toBe("merged");
    const evs = await events(engine, r.id);
    expect(started(evs)).toEqual(["BusinessAnalyst", "Planner", "Architect", "Designer", "TestAutomation", "Builder", "Security", "QA"]);
    for (const f of ["requirements.md", "architecture-review.md", "design.md", "security-review.md"]) expect(existsSync(path.join(dir, ".aidlc/runs/1", f))).toBe(true);
    expect((await git(dir, "show", "main:test/acceptance/run-1.auto.test.ts")).out).toMatch(/AC-1/);
    // Event schema v3: every event, the agent list with its reasons, handoffs with versions, Security's counts.
    expect(evs.every((x) => x.v === EVENT_SCHEMA_VERSION && EVENT_SCHEMA_VERSION === 4)).toBe(true);
    const lists = evs.filter((x) => x.roster);
    expect(lists[0]!.roster!.map((x) => `${x.agent}:${x.assigned}:${x.reason}`)).toEqual([
      "BusinessAnalyst:true:fullPath", "Planner:true:fullPath", "Architect:true:fullPath", "Designer:false:awaitsTasks",
      "TestAutomation:true:fullPath", "Builder:true:everyRun", "Security:false:awaitsDiff", "QA:true:everyRun",
    ]);
    const last = lists.at(-1)!.roster!;
    expect(last.find((x) => x.agent === "Designer")).toEqual({ agent: "Designer", assigned: true, reason: "uiTasks" });
    expect(last.find((x) => x.agent === "Security")).toEqual({ agent: "Security", assigned: true, reason: "highRiskPath" });
    const hand = evs.filter((x) => x.handoff).map((x) => `${x.handoff!.from}>${x.handoff!.to}`);
    expect(hand).toEqual(["BusinessAnalyst>Planner", "Planner>Architect", "Architect>Designer", "Designer>TestAutomation", "TestAutomation>Builder", "Builder>Security", "Security>QA"]);
    const first = evs.find((x) => x.handoff)!.handoff!;
    expect(first.artifacts).toEqual([{ path: ".aidlc/runs/1/requirements.md", version: expect.stringMatching(/^[0-9a-f]{64}$/) }]);
    expect(evs.find((x) => x.security)?.security).toEqual({ counts: { Low: 0, Medium: 0, High: 0, Critical: 0 }, returned: false });
    // Every agent's own events carry its model (TR-12): cost per agent and "See the work" per role read from them.
    expect(evs.filter((x) => x.actor === "Designer" && x.kind === "step").every((x) => x.model === "stub (no model)")).toBe(true);
    expect(evs.some((x) => x.title === "Automated tests locked")).toBe(true);
    // Every title has an entry in the shared table, so the web can word it in the viewer's language.
    expect([...new Set(evs.map((x) => x.title))].filter((t) => !parseTitle(t))).toEqual([]);
    const evidence = (await git(dir, "show", "main:.aidlc/runs/1/evidence.md")).out;
    expect(evidence).toMatch(/Security Engineer review: no finding/);
    expect(evidence).toMatch(/Locked acceptance tests unchanged: yes/);
    expect(evidence).toMatch(/Solution Architect's review/);
  });

  test("no screen task and no high-risk path: the UI/UX Designer and the Security Engineer are not called", async () => {
    const { engine } = await setup("eight-quiet");
    const r = await drive(engine, (await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id);
    expect(r.stage).toBe("merged");
    const evs = await events(engine, r.id);
    expect(started(evs)).toEqual(["BusinessAnalyst", "Planner", "Architect", "TestAutomation", "Builder", "QA"]);
    const last = evs.filter((x) => x.roster).at(-1)!.roster!;
    expect(last.find((x) => x.agent === "Designer")?.reason).toBe("noUiTasks");
    expect(last.find((x) => x.agent === "Security")?.reason).toBe("noHighRiskPath");
  });

  test("light path: only the Software Engineer and QA, the five conditional roles not assigned", async () => {
    const { engine } = await setup("eight-light");
    const r = await drive(engine, (await engine.submit(RINA_OWNER, LIGHT.title, LIGHT.text)).id);
    expect(r.stage).toBe("merged");
    const evs = await events(engine, r.id);
    expect(started(evs)).toEqual(["Builder", "QA"]);
    expect(evs.find((x) => x.roster)!.roster!.filter((x) => x.assigned).map((x) => x.agent)).toEqual(["Builder", "QA"]);
  });

  test("Security Medium sends the work back as a rework; a clean second review goes on to QA", async () => {
    const { engine } = await setup("eight-sec", { security: [["Medium", "Low"], ["Low"]] }, { roles: ["Security"], highRiskPaths: ["farewell"] });
    const r = await drive(engine, (await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id);
    expect(r.stage).toBe("merged");
    expect(r.totals.reworks).toBe(1);
    const evs = await events(engine, r.id);
    expect(started(evs)).toEqual(["Planner", "Builder", "Security", "Builder", "Security", "QA"]);
    expect(evs.filter((x) => x.security).map((x) => x.security!.returned)).toEqual([true, false]);
    // PRD 0.62: each review's findings ride on its event in words, so See the work shows them.
    expect(evs.filter((x) => x.security).map((x) => x.findings?.map((f) => f.level))).toEqual([["Medium", "Low"], ["Low"]]);
    expect(evs.find((x) => x.security)!.findings![0]!.title.length).toBeGreaterThan(0);
    expect([...new Set(evs.map((x) => x.title))].filter((t) => !parseTitle(t))).toEqual([]);
    expect(evs.some((x) => x.handoff?.from === "Security" && x.handoff.to === "Builder" && x.handoff.artifacts[0]?.path === ".aidlc/runs/1/security-review.md")).toBe(true);
  });

  test("the gate stops a QA Automation Engineer that rewrites an existing locked test", async () => {
    const { engine } = await setup("eight-gate", { autoTouchesLocked: true }, { roles: ["TestAutomation"] });
    const r = await drive(engine, (await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id);
    expect(r.stage).toBe("parked");
    expect(r.parkCause).toBe("gate");
    expect(r.log.find((e) => e.title === "Gate failed")?.text).toMatch(/QA Automation Engineer changed a locked acceptance test/);
  });

  test("without roles the run keeps the three core roles and writes no agent list", async () => {
    const { engine } = await setup("eight-none", {}, { roles: [] });
    const r = await drive(engine, (await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id);
    expect(r.stage).toBe("merged");
    const evs = await events(engine, r.id);
    expect(started(evs)).toEqual(["Planner", "Builder", "QA"]);
    expect(evs.some((x) => x.roster || x.security)).toBe(false);
  });

  test("the Security Engineer and the QA Engineer get the run's code diff in their input, without the run folder", async () => {
    const dir = await freshProject("eight-diff");
    const agents = stubAgents(), seen: string[] = [], review = agents.security!, judge = agents.qa;
    agents.security = async (i) => { seen.push(i.diff ?? ""); return review(i); };
    agents.qa = async (i) => { seen.push(i.diff ?? ""); return judge(i); };
    const engine = new Engine({ dir, home: `${dir}-home`, agents, roles: ["Security"], highRiskPaths: ["farewell"] });
    const r = await drive(engine, (await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id);
    expect(r.stage).toBe("merged");
    expect(seen).toHaveLength(2);
    for (const d of seen) {
      expect(d).toMatch(/src\/farewell\.ts/);
      expect(d).not.toMatch(/\.aidlc\//);
    }
  });

  test("a QA Automation Engineer with nothing to add writes no file, and the run goes on to G2", async () => {
    const dir = await freshProject("eight-nothing");
    const agents = stubAgents();
    agents.testAutomation = async () => ({ meter: { cost: 0, ms: 0 } });
    const engine = new Engine({ dir, home: `${dir}-home`, agents, roles: ["TestAutomation"] });
    const r = await drive(engine, (await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id);
    expect(r.stage).toBe("merged");
    expect(started(await events(engine, r.id))).toEqual(["Planner", "TestAutomation", "Builder", "QA"]);
  });

  test("the gate stops a Planner that writes another role's file", async () => {
    const { engine } = await setup("eight-forge", { plannerForges: true }, { roles: ["Security"] });
    const r = await drive(engine, (await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id);
    expect([r.stage, r.parkCause]).toEqual(["parked", "gate"]);
    expect(r.log.find((e) => e.title === "Gate failed")?.text).toMatch(/security-review\.md/);
  });

  test("an engine refuses a role its agents cannot play", async () => {
    const dir = await freshProject("eight-refuse");
    const { businessAnalyst: _ba, ...three } = stubAgents();
    expect(() => new Engine({ dir, home: `${dir}-home`, agents: three, roles: ["BusinessAnalyst"] })).toThrow(/cannot play BusinessAnalyst/);
    expect(readFileSync(path.join(dir, ".aidlc/project.json"), "utf8")).toMatch(/lockedPaths/);
  });
});
