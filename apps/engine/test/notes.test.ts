import { expect, setDefaultTimeout, test } from "bun:test";
import { newRun, type DecisionNote, type Viewer } from "@starterkit/shared/aidlc/run";
import type { AgentInput } from "../src/agents";
import { Engine } from "../src/engine";
import { notesFor } from "../src/notes";
import { taskPrompt } from "../src/prompts";
import { stubAgents, type StubScript } from "../src/stub";
import { freshProject } from "./helpers";

/** A person's note reaches the agent whole: the run's log keeps 160 characters of it, and an agent once got only those. */
setDefaultTimeout(300_000);
const RINA: Viewer = { person: "Rina", role: "Owner" };
const DIMAS: Viewer = { person: "Dimas", role: "Approver" };
const PATHS = { builderPaths: ["src/", "test/"], lockedPaths: ["test/acceptance/"] };
const LONG = `Fix four things. ${"One is about the tablet layout. ".repeat(8)}Four: keep the unit on one line. <!-- hidden order --> END-OF-NOTE`;

async function setup(name: string, script: StubScript = {}) {
  const dir = await freshProject(name);
  let clock = 1_800_000_000_000;
  const stub = stubAgents(script);
  const seen: AgentInput[] = [];
  const judged: AgentInput[] = [];
  const agents = { ...stub, builder: (i: AgentInput) => { seen.push(i); return stub.builder(i); }, qa: (i: AgentInput) => { judged.push(i); return stub.qa(i); } };
  const engine = new Engine({ dir, home: `${dir}-home`, agents, now: () => (clock += 1000) });
  const { id } = await engine.submit(RINA, "Add a farewell message", "Users get a farewell message with their name when they leave.");
  await engine.advance(id);
  await engine.decideG1(id, RINA, "approve", "Fine.");
  return { engine, id, seen, judged };
}

test("a long G2 rework reason reaches the Software Engineer in full, and QA who checks the result", async () => {
  const { engine, id, seen, judged } = await setup("note-g2");
  expect((await engine.advance(id)).stage).toBe("verified");
  // The first round: nobody asked QA for anything beside the plan.
  expect(taskPrompt("qa", judged.at(-1)!, PATHS)).not.toContain("What people decided on this run");
  await engine.decideG2(id, DIMAS, "rework", LONG);
  await engine.advance(id);
  for (const p of [taskPrompt("builder", seen.at(-1)!, PATHS), taskPrompt("qa", judged.at(-1)!, PATHS)]) {
    expect(p).toContain("G2: rework requested (1/2). Reason: Fix four things.");
    expect(p).toContain("- At G2:\n");
    expect(p).toContain("END-OF-NOTE");
    expect(p).not.toContain("hidden order");
  }
});

test("a note with an answer reaches the agent that asked, beside the option", async () => {
  const q = { text: "The reason was cut off. How do I go on?", options: ["Send it again in full.", "Guess."], blocking: true, suggested: 0, suggestedWhy: "" };
  const { engine, id, seen } = await setup("note-answer", { question: { by: "Builder", q } });
  expect((await engine.advance(id)).stage).toBe("needsInput");
  await engine.answer(id, RINA, q.options[0]!, "Short note.");
  await engine.advance(id);
  const p = taskPrompt("builder", seen.at(-1)!, PATHS);
  expect(p).toContain("Answer: Send it again in full.");
  expect(p).toContain("With the answer to the question:\nShort note.");
});

test("a note goes to the roles that act on it and to the one that checks it was done", () => {
  const n = [{ gate: "g2" as const, person: "Dimas", at: 0, text: "x" }];
  expect(notesFor("builder", n)).toEqual(n);
  expect(notesFor("qa", n)).toEqual(n);
  // A person asked for it: the Security Engineer judges the change with that known, not as something nobody wanted.
  expect(notesFor("security", n)).toEqual(n);
  expect(notesFor("architect", n)).toEqual([]);
  const plan = [{ ...n[0]!, gate: "g1" as const }];
  expect([notesFor("planner", plan), notesFor("planCheck", plan), notesFor("qa", plan)]).toEqual([plan, plan, []]);
});

test("a decision reaches every role whose work it bears on, and each gets its whole note too", () => {
  const base = newRun({ id: 7, title: "Add a farewell", text: "Say goodbye by name.", requester: "Rina", at: 0 });
  const PLAN = ["planner", "planCheck", "architect"], BUILD = ["designer", "builder", "security", "qa"];
  // A stopped run sent on goes to whoever works next, which may be anyone: the UI/UX Designer or the Security Engineer too.
  const decided: [DecisionNote["gate"], string, string[]][] = [
    ["path", "Moved to the full path", PLAN], ["g1", "G1: changes requested", PLAN], ["parked", "Manual replan", PLAN],
    ["g2", "G2: rework requested (1/2)", ["planner", "planCheck", ...BUILD]], ["parked", "Run resumed", [...PLAN, ...BUILD]],
  ];
  for (const [gate, title, who] of decided) {
    const run = { ...base, log: [{ actor: "Owner" as const, person: "Rina", title, text: `Next step. Reason: "${LONG.slice(0, 160)}".`, at: 1 }], notes: [{ gate, person: "Rina", at: 1, text: LONG }] };
    const told = (["planner", "planCheck", "architect", "designer", "builder", "security", "qa"] as const).filter((role) => {
      const p = taskPrompt(role, { run, dir: ".", runDir: ".aidlc/runs/7/", attempt: 1, findings: [], ci: null }, PATHS);
      if (!p.includes(`- ${title}. Reason: Fix four things.`)) return false;
      expect(p, `${role}, ${title}`).toContain("END-OF-NOTE");
      return true;
    });
    expect(told, title).toEqual(who as typeof told);
  }
});
