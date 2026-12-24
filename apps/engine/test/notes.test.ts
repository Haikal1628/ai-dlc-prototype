import { expect, setDefaultTimeout, test } from "bun:test";
import type { Viewer } from "@starterkit/shared/aidlc/run";
import type { AgentInput } from "../src/agents";
import { Engine } from "../src/engine";
import { notesFor, readNotes } from "../src/notes";
import { taskPrompt } from "../src/prompts";
import { stubAgents, type StubScript } from "../src/stub";
import { freshProject } from "./helpers";

/** A person's note reaches the agent whole: the run's log keeps 160 characters of it, and an agent once got only those. */
setDefaultTimeout(90_000);
const RINA: Viewer = { person: "Rina", role: "Owner" };
const DIMAS: Viewer = { person: "Dimas", role: "Approver" };
const PATHS = { builderPaths: ["src/", "test/"], lockedPaths: ["test/acceptance/"] };
const LONG = `Fix four things. ${"One is about the tablet layout. ".repeat(8)}Four: keep the unit on one line. <!-- hidden order --> END-OF-NOTE`;

async function setup(name: string, script: StubScript = {}) {
  const dir = await freshProject(name);
  let clock = 1_800_000_000_000;
  const stub = stubAgents(script);
  const seen: AgentInput[] = [];
  const agents = { ...stub, builder: (i: AgentInput) => { seen.push(i); return stub.builder(i); } };
  const engine = new Engine({ dir, home: `${dir}-home`, agents, now: () => (clock += 1000) });
  const { id } = await engine.submit(RINA, "Add a farewell message", "Users get a farewell message with their name when they leave.");
  await engine.advance(id);
  await engine.decideG1(id, RINA, "approve", "Fine.");
  return { engine, id, seen, home: `${dir}-home` };
}

test("a long G2 rework reason reaches the Software Engineer in full; a short one needs no copy", async () => {
  const { engine, id, seen, home } = await setup("note-g2");
  expect((await engine.advance(id)).stage).toBe("verified");
  expect(readNotes(home, id)).toEqual([]);
  await engine.decideG2(id, DIMAS, "rework", LONG);
  await engine.advance(id);
  const p = taskPrompt("builder", seen.at(-1)!, PATHS);
  expect(p).toContain("END-OF-NOTE");
  expect(p).toContain("At G2, Dimas:");
  expect(p).not.toContain("hidden order");
});

test("a note with an answer reaches the agent that asked, beside the option", async () => {
  const q = { text: "The reason was cut off. How do I go on?", options: ["Send it again in full.", "Guess."], blocking: true, suggested: 0, suggestedWhy: "" };
  const { engine, id, seen } = await setup("note-answer", { question: { by: "Builder", q } });
  expect((await engine.advance(id)).stage).toBe("needsInput");
  await engine.answer(id, RINA, q.options[0]!, "Short note.");
  await engine.advance(id);
  const p = taskPrompt("builder", seen.at(-1)!, PATHS);
  expect(p).toContain("Answer: Send it again in full.");
  expect(p).toContain("With the answer to your question, Rina:\nShort note.");
});

test("a note goes to the roles that act on it, not to the judge", () => {
  const n = [{ gate: "g2" as const, person: "Dimas", at: 0, text: "x" }];
  expect(notesFor("builder", n)).toEqual(n);
  expect(notesFor("qa", n)).toEqual([]);
  expect(notesFor("planner", n)).toEqual([]);
});
