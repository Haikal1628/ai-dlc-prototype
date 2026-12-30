import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { EVENT_SCHEMA_VERSION, type RunEvent } from "@starterkit/shared/aidlc/events";
import { parseTitle } from "@starterkit/shared/aidlc/event-titles";
import type { ConditionalAgent, RunState, Viewer } from "@starterkit/shared/aidlc/run";
import { Engine } from "../src/engine";
import { git } from "../src/git";
import { ENGINE_ROLES, type AgentInput } from "../src/agents";
import { rolesOpt } from "../src/cli";
import { stubAgents, type StubScript } from "../src/stub";
import { freshProject } from "./helpers";

/** The agents of PRD section 4.5 (eight in 0.36, six since 1.06: pesanan A6), through the real engine, git, CI and gate, with stub agents (no model, no cost). */
setDefaultTimeout(90_000);

const RINA_OWNER: Viewer = { person: "Rina", role: "Owner" };
const DIMAS_APPROVER: Viewer = { person: "Dimas", role: "Approver" };
const FULL = { title: "Add a farewell message", text: "Users get a farewell message with their name when they leave." };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };

async function setup(name: string, script: StubScript = {}, o: { roles?: readonly ConditionalAgent[]; highRiskPaths?: string[] } = {}) {
  const dir = await freshProject(name);
  let clock = 1_800_000_000_000;
  const engine = new Engine({ dir, home: `${dir}-home`, agents: stubAgents(script), now: () => (clock += 1000), roles: o.roles ?? ENGINE_ROLES, ...(o.highRiskPaths ? { highRiskPaths: o.highRiskPaths } : {}) });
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

describe("engine: a new app designed before its plan is approved (rancangan-figma.md step 6)", () => {
  test("the design lies on the run branch at G1, is not made again after it, and its pictures reach who builds and who checks", async () => {
    const dir = await freshProject("design-first"), stub = stubAgents({ ui: true }), given: Record<string, unknown> = {};
    let clock = 1_800_000_000_000, first: boolean | undefined;
    const agents = {
      ...stub,
      designer: (i: AgentInput) => { first = i.run.designFirst; return stub.designer!(i); },
      builder: (i: AgentInput) => { given.builder = i.design; return stub.builder(i); },
      qa: (i: AgentInput) => { given.qa = i.design; return stub.qa(i); },
    };
    const design = [{ name: "home-data-light.png", file: "C:/pictures/1.png" }];
    const e = new Engine({ dir, home: `${dir}-home`, agents, now: () => (clock += 1000), roles: ["Designer"], approvedDesign: async () => design });
    const id = (await e.submit(RINA_OWNER, FULL.title, FULL.text, { designFirst: true })).id;
    const at = await e.advance(id);
    expect([at.stage, at.designRound, first]).toEqual(["g1", 1, true]);
    expect(at.baselineVersion).toMatch(/^[0-9a-f]{64}$/);
    expect((await git(dir, "show", `aidlc/run-${id}:.aidlc/runs/${id}/design.md`)).out).toContain("# Design");
    expect((await drive(e, id)).stage).toBe("merged");
    expect(started(await events(e, id))).toEqual(["Planner", "Designer", "Builder", "QA"]);
    expect(given).toEqual({ builder: design, qa: design });
  });
});

describe("engine: the six agents (PRD 4.5, 1.06)", () => {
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
    const engine = new Engine({ dir, home: `${dir}-home`, agents, now: () => (clock += 1000), roles: ENGINE_ROLES });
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

  test("full path with every role: System Analyst, Architect, G1, Designer, Builder, CI, Security, QA, merged; no Business Analyst or QA Automation step", async () => {
    const { dir, engine } = await setup("eight-full", { ui: true }, { highRiskPaths: ["farewell"] });
    const r = await drive(engine, (await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id);
    expect(r.stage).toBe("merged");
    const evs = await events(engine, r.id);
    expect(started(evs)).toEqual(["Planner", "Architect", "Designer", "Builder", "Security", "QA"]);
    for (const f of ["architecture-review.md", "design.md", "security-review.md"]) expect(existsSync(path.join(dir, ".aidlc/runs/1", f))).toBe(true);
    // No requirements.md, and the only locked test of the run is the System Analyst's, written before G1.
    expect(existsSync(path.join(dir, ".aidlc/runs/1/requirements.md"))).toBe(false);
    expect((await git(dir, "ls-tree", "-r", "--name-only", "main", "--", "test/acceptance")).out.trim().split(/\r?\n/).filter((f) => f.includes("run-1."))).toEqual(["test/acceptance/run-1.accept.test.ts"]);
    // Event schema v3: every event, the agent list with its reasons, handoffs with versions, Security's counts.
    expect(evs.every((x) => x.v === EVENT_SCHEMA_VERSION && EVENT_SCHEMA_VERSION === 4)).toBe(true);
    const lists = evs.filter((x) => x.roster);
    expect(lists[0]!.roster!.map((x) => `${x.agent}:${x.assigned}:${x.reason}`)).toEqual([
      "Planner:true:fullPath", "Architect:true:fullPath", "Designer:false:awaitsTasks",
      "Builder:true:everyRun", "Security:false:awaitsDiff", "QA:true:everyRun",
    ]);
    const last = lists.at(-1)!.roster!;
    expect(last.find((x) => x.agent === "Designer")).toEqual({ agent: "Designer", assigned: true, reason: "uiTasks" });
    expect(last.find((x) => x.agent === "Security")).toEqual({ agent: "Security", assigned: true, reason: "highRiskPath" });
    const hand = evs.filter((x) => x.handoff).map((x) => `${x.handoff!.from}>${x.handoff!.to}`);
    expect(hand).toEqual(["Planner>Architect", "Architect>Designer", "Designer>Builder", "Builder>Security", "Security>QA"]);
    const first = evs.find((x) => x.handoff)!.handoff!;
    expect(first.artifacts).toContainEqual({ path: ".aidlc/runs/1/goal-baseline.md", version: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(evs.find((x) => x.security)?.security).toEqual({ counts: { Low: 0, Medium: 0, High: 0, Critical: 0 }, returned: false });
    // Every agent's own events carry its model (TR-12): cost per agent and "See the work" per role read from them.
    expect(evs.filter((x) => x.actor === "Designer" && x.kind === "step").every((x) => x.model === "stub (no model)")).toBe(true);
    // The tests are locked once, at G1: nothing is locked a second time after it.
    expect(evs.some((x) => x.title === "Automated tests locked")).toBe(false);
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
    expect(started(evs)).toEqual(["Planner", "Architect", "Builder", "QA"]);
    const last = evs.filter((x) => x.roster).at(-1)!.roster!;
    expect(last.find((x) => x.agent === "Designer")?.reason).toBe("noUiTasks");
    expect(last.find((x) => x.agent === "Security")?.reason).toBe("noHighRiskPath");
  });

  test("light path: only the Software Engineer and QA, no conditional role assigned", async () => {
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

  test("without roles the run keeps the three core roles, and its one agent list says the other three are off (PRD 4.5.3)", async () => {
    const { engine } = await setup("eight-none", {}, { roles: [] });
    const r = await drive(engine, (await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id);
    expect(r.stage).toBe("merged");
    const evs = await events(engine, r.id);
    expect(started(evs)).toEqual(["Planner", "Builder", "QA"]);
    expect(evs.some((x) => x.security)).toBe(false);
    const lists = evs.filter((x) => x.roster);
    expect(lists).toHaveLength(1);
    expect(lists[0]!.roster!.filter((e) => !e.assigned).map((e) => [e.agent, e.reason])).toEqual([["Architect", "off"], ["Designer", "off"], ["Security", "off"]]);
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

  test("the gate stops a Planner that writes another role's file", async () => {
    const { engine } = await setup("eight-forge", { plannerForges: true }, { roles: ["Security"] });
    const r = await drive(engine, (await engine.submit(RINA_OWNER, FULL.title, FULL.text)).id);
    expect([r.stage, r.parkCause]).toEqual(["parked", "gate"]);
    expect(r.log.find((e) => e.title === "Gate failed")?.text).toMatch(/security-review\.md/);
  });

  test("an engine refuses a role its agents cannot play", async () => {
    const dir = await freshProject("eight-refuse");
    const { architect: _a, ...rest } = stubAgents();
    expect(() => new Engine({ dir, home: `${dir}-home`, agents: rest, roles: ["Architect"] })).toThrow(/cannot play Architect/);
    // The two roles retired by PRD 1.06: no engine plays them, so no new run can be given one, and --roles does not take them.
    for (const gone of ["BusinessAnalyst", "TestAutomation"] as const) {
      expect(() => new Engine({ dir, home: `${dir}-home`, agents: stubAgents(), roles: [gone] })).toThrow(new RegExp(`cannot play ${gone}`));
      expect(() => rolesOpt(gone)).toThrow(/Not a role/);
    }
    expect(rolesOpt("all")).toEqual(["Architect", "Designer", "Security"]);
    expect(readFileSync(path.join(dir, ".aidlc/project.json"), "utf8")).toMatch(/lockedPaths/);
  });
});
