import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { POLICY, type RunState, type Viewer } from "@starterkit/shared/aidlc/run";
import { ENGINE_ROLES, type AgentInput, type QaOut } from "../src/agents";
import { Engine } from "../src/engine";
import { git } from "../src/git";
import { taskPrompt } from "../src/prompts";
import { rootCauseOf } from "../src/root-cause";
import { planScreens } from "../src/screens";
import { stubAgents, type StubScript } from "../src/stub";
import { freshProject, stopServers } from "./helpers";

/** PRD 19.1 Q-1, Q-2 and Q-4 through the engine: what each agent is asked, what it may write, and that nobody is asked. */
setDefaultTimeout(120_000);
afterAll(stopServers, 120_000);
const RINA: Viewer = { person: "Rina", role: "Owner" };
const FULL = { title: "Add a farewell message", text: "Users get a farewell message with their name when they leave." };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
const PATHS = { builderPaths: ["src/", "test/"], lockedPaths: ["test/acceptance/"] };
const CAUSE = "# Why it keeps failing\n\n**Cause:** The name is read before it is set.\nAnother way: Set the name first.\n\nsrc/farewell.ts line 1.\n";
type Answer = Partial<QaOut> & { verdict: QaOut["verdict"] };
const no = (verdict: QaOut["verdict"], more: Partial<QaOut> = {}): Answer => ({ verdict, findings: [{ criterion: "AC-1", met: false, evidence: "No test shows the name." }], ...more });

interface Setup { qa?: Answer[]; script?: StubScript; ci?: string[][]; build?: (i: AgentInput) => void; cause?: (i: AgentInput) => void }
async function setup(name: string, o: Setup = {}) {
  const dir = await freshProject(name), stub = stubAgents(o.script), qa = [...(o.qa ?? [])];
  if (o.ci) {
    const f = path.join(dir, ".aidlc/project.json");
    writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, "utf8")), ci: o.ci }, null, 2));
    await git(dir, "add", "-A"); await git(dir, "commit", "-q", "-m", "checks");
  }
  const calls: string[] = [], asked: Record<string, { i: AgentInput; prompt: string }[]> = {};
  const note = (who: string, role: "builder" | "qa" | "architect", i: AgentInput) => { calls.push(who); (asked[who] ??= []).push({ i: { ...i }, prompt: taskPrompt(role, i, PATHS) }); };
  const engine = new Engine({
    dir, home: `${dir}-home`, roles: ENGINE_ROLES, policy: { ...POLICY, noLimits: true },
    agents: {
      ...stub,
      architect: async (i) => {
        if (i.run.stage === "planning") return stub.architect!(i);
        note("cause", "architect", i);
        (o.cause ?? ((x) => writeFileSync(path.join(x.dir, x.runDir, "root-cause.md"), CAUSE)))(i);
        return { meter: { cost: 0, ms: 1 } };
      },
      builder: async (i) => { note("builder", "builder", i); const out = await stub.builder(i); o.build?.(i); return out; },
      qa: async (i) => { note("qa", "qa", i); const a = qa.shift(); return a ? { meter: { cost: 0, ms: 1 }, findings: [], ...a } : stub.qa(i); },
    },
  });
  const go = async (q: { title: string; text: string }): Promise<RunState> => {
    let r = await engine.advance((await engine.submit(RINA, q.title, q.text)).id);
    if (r.stage === "g1") { await engine.decideG1(r.id, RINA, "approve", ""); r = await engine.advance(r.id); }
    return r;
  };
  return { dir, engine, go, calls, asked };
}
const byPerson = (r: RunState) => r.log.filter((e) => e.person).map((e) => e.title);

describe("Q-1: missing evidence", () => {
  test("QA cannot tell, the Software Engineer completes it, QA passes it; nobody decided anything in between", async () => {
    const t = await setup("ss-evidence", { qa: [no("INCONCLUSIVE"), no("BLOCKED", { blockedBy: "technical" })] });
    const r = await t.go(FULL);
    expect(r.stage).toBe("verified");
    expect(t.calls).toEqual(["builder", "qa", "builder", "qa", "builder", "qa"]);
    expect(byPerson(r)).toEqual(["Request sent", "G1 approved"]);
    const second = t.asked.builder![1]!;
    expect(second.i.findings).toEqual(["AC-1: No test shows the name."]);
    expect(second.prompt).toContain("QA could not judge this: complete the evidence");
    expect(second.prompt).not.toContain("use another way");
    expect(t.asked.qa![1]!.prompt).toContain("Not met in earlier rounds");
    expect(t.asked.builder![0]!.prompt).not.toContain("complete the evidence");
  });
  test("a state it adds for QA lies in a file of its own: it may correct it later, and the plan's states stay the plan's", async () => {
    const own = { screens: [{ name: "Empty", steps: [], see: ["Hello"] }] }, mine = (see: string) => JSON.stringify({ screens: [{ name: "With a name", steps: [], see: [see] }] });
    const start = async (name: string, build: (i: AgentInput) => void) => {
      const t = await setup(name, { qa: [no("INCONCLUSIVE"), no("INCONCLUSIVE")], build });
      const agents = (t.engine as unknown as { o: { agents: ReturnType<typeof stubAgents> } }).o.agents, planner = agents.planner;
      agents.planner = async (i) => { const out = await planner(i); writeFileSync(path.join(i.dir, i.runDir, "screens.json"), JSON.stringify(own)); return out; };
      return { t, r: await t.go(FULL) };
    };
    const a = await start("ss-adds", (i) => { if (i.attempt > 1) writeFileSync(path.join(i.dir, i.runDir, "evidence-screens.json"), mine(i.attempt === 2 ? "Goodby" : "Goodbye")); });
    expect(a.r.stage).toBe("verified");
    const at = (f: string) => git(a.t.dir, "show", `${a.r.reviewSha}:.aidlc/runs/${a.r.id}/${f}`);
    expect(JSON.parse((await at("screens.json")).out)).toEqual(own);
    expect((await at("evidence-screens.json")).out).toContain('"Goodbye"');
    const b = await start("ss-changes", (i) => { if (i.attempt > 1) writeFileSync(path.join(i.dir, i.runDir, "screens.json"), mine("x")); });
    expect(b.r).toMatchObject({ stage: "parked", parkCause: "gate" });
  });
  test("both files are played, the plan's first, and QA is told which are whose", async () => {
    const dir = await freshProject("ss-both"), put = (f: string, x: unknown) => { mkdirSync(path.join(dir, ".aidlc/runs/1"), { recursive: true }); writeFileSync(path.join(dir, ".aidlc/runs/1", f), typeof x === "string" ? x : JSON.stringify(x)); };
    const one = (name: string) => ({ name, steps: [], see: ["x"] });
    put("screens.json", [one("A")]); put("evidence-screens.json", [one("B"), one("C")]);
    await git(dir, "add", "-A"); await git(dir, "commit", "-q", "-m", "x");
    const both = await planScreens(dir, ".aidlc/runs/1/");
    expect(both.screens.map((s) => s.name)).toEqual(["A", "B", "C"]);
    expect(both.problems).toEqual(["Not in the plan, added by the Software Engineer as evidence: screen 2 to 3."]);
    put("evidence-screens.json", "{"); await git(dir, "commit", "-aqm", "y");
    expect(await planScreens(dir, ".aidlc/runs/1/")).toMatchObject({ screens: [{ name: "A" }], problems: ["evidence-screens.json could not be read as JSON, so no screen was tried."] });
  });
});

describe("Q-2: the same criterion fails again and again", () => {
  test("three times: the Solution Architect gets the change and the findings, the Software Engineer its cause and other way; then it passes", async () => {
    const t = await setup("ss-cause", { qa: [no("FAIL"), no("FAIL"), no("FAIL")] });
    const r = await t.go(FULL);
    expect(r.stage).toBe("verified");
    expect(t.calls).toEqual(["builder", "qa", "builder", "qa", "builder", "qa", "cause", "builder", "qa"]);
    const cause = t.asked.cause![0]!;
    expect(cause.i.diff).toContain("farewell");
    expect(cause.i.findings).toEqual(["AC-1: No test shows the name."]);
    expect(cause.prompt).toContain("AC-1 (not met 3 times)");
    const last = t.asked.builder!.at(-1)!;
    expect(last.prompt).toContain("use another way");
    expect(last.prompt).toContain("Way: Set the name first.");
    expect(r.log.find((e) => e.title === "Root cause found")?.text).toStartWith('Cause: "The name is read before it is set". Another way: "Set the name first".');
    expect(existsSync(path.join(t.dir, `.aidlc/runs/${r.id}/root-cause.md`))).toBe(true);
    expect(byPerson(r)).toEqual(["Request sent", "G1 approved"]);
  });
  test("the second other way fails the same: a person is asked, with both ways in the reason; the light path has it too", async () => {
    const t = await setup("ss-spent", { qa: Array.from({ length: 5 }, () => no("FAIL")) });
    const r = await t.go(LIGHT);
    expect(r).toMatchObject({ stage: "parked", parkCause: "qaLimit" });
    expect(t.calls.filter((c) => c === "cause")).toHaveLength(2);
    expect(t.asked.cause![1]!.prompt).toContain("1. Cause: The name is read before it is set. Way: Set the name first.");
    expect(r.log.at(-1)!.text).toContain('Way 1: "Set the name first". Way 2: "Set the name first".');
  });
  test("the Solution Architect may write that one file only", async () => {
    const t = await setup("ss-only", { qa: [no("FAIL"), no("FAIL"), no("FAIL")], cause: (i) => writeFileSync(path.join(i.dir, "src/farewell.ts"), "// mine\n") });
    expect(await t.go(LIGHT)).toMatchObject({ stage: "parked", parkCause: "gate" });
  });
  test("an answer not in the form asked still goes on", async () => {
    expect(rootCauseOf("Cause: x")).toBeNull();
    expect(rootCauseOf("- **Cause:** a b.\n- **Another way:** c")).toEqual({ cause: "a b.", way: "c" });
    const t = await setup("ss-words", { qa: [no("FAIL"), no("FAIL"), no("FAIL")], cause: (i) => writeFileSync(path.join(i.dir, i.runDir, "root-cause.md"), "The name is late.\n") });
    const r = await t.go(LIGHT);
    expect(r.stage).toBe("verified");
    expect(t.asked.builder!.at(-1)!.prompt).toContain("root-cause.md holds the cause");
  });
});

describe("Q-4: the Software Engineer's own tests", () => {
  const FAILING = 'import { expect, test } from "bun:test";\ntest("adds up", () => { expect(1 + 1).toBe(3); });\n';
  test("one that fails outside test/acceptance makes CI red in a project that checks nothing itself; QA reads its result", async () => {
    const t = await setup("ss-own-tests", { ci: [["git", "diff", "--check"]], script: { builds: [{ "test/sum.test.ts": FAILING }, { "test/sum.test.ts": FAILING.replace("toBe(3)", "toBe(2)") }] } });
    const r = await t.go(LIGHT);
    expect(r).toMatchObject({ stage: "verified", ci: 1 });
    expect(t.calls).toEqual(["builder", "builder", "qa"]);
    expect(t.asked.builder![1]!.i.ci!.commands.at(-1)).toMatchObject({ exit: 1 });
    const seen = t.asked.qa![0]!.i.ci!.commands.find((c) => c.command.includes("./test/sum.test.ts"));
    expect(seen).toMatchObject({ exit: 0 });
  });
  test("one that failed before this change too is no fault of it; one the change breaks still is", async () => {
    const dir = await freshProject("ss-old-red"), old = "test/old.test.ts", settings = path.join(dir, ".aidlc/project.json");
    writeFileSync(settings, JSON.stringify({ ...JSON.parse(readFileSync(settings, "utf8")), ci: [["git", "diff", "--check"]] }, null, 2));
    writeFileSync(path.join(dir, old), 'import { expect, test } from "bun:test";\nimport { existsSync } from "node:fs";\ntest("was broken", () => { expect(1).toBe(2); });\ntest("still fine", () => { expect(existsSync("src/bad.ts")).toBe(false); });\n');
    await git(dir, "add", "-A"); await git(dir, "commit", "-q", "-m", "old");
    const seen: AgentInput[] = [], stub = stubAgents();
    let tries = 0;
    const engine = new Engine({ dir, home: `${dir}-home`, policy: { ...POLICY, noLimits: true }, agents: { ...stub,
      builder: async (i) => { const f = path.join(i.dir, "src/bad.ts"); if (tries++ === 0) writeFileSync(f, "export {};\n"); else { rmSync(f); writeFileSync(path.join(i.dir, "src/good.ts"), "export {};\n"); } return { meter: { cost: 0, ms: 1 } }; },
      qa: async (i) => { seen.push({ ...i }); return stub.qa(i); } } });
    const r = await engine.advance((await engine.submit(RINA, LIGHT.title, LIGHT.text)).id);
    expect(r).toMatchObject({ stage: "verified", ci: 1 });
    expect(seen[0]!.ci!.commands.at(-1)!.tail).toContain("NOTE Failed before this change too, so no fault of it: test/old.test.ts: was broken.");
    expect((await git(dir, "show", `${r.reviewSha}:src/good.ts`)).out).toContain("export");
  });
});
