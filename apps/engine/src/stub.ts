import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { BlockedBy, Question, Severity, Verdict } from "@starterkit/shared/aidlc/run";
import type { AgentInput, Agents } from "./agents";

/**
 * Scripted agents for tests and demos: no model, no network, no cost. A script says what each attempt does; the last
 * entry repeats. The files they write are real, so CI and the gate judge them for real.
 */
export interface StubScript {
  /** The correct change the Builder writes before `builds`; the sample project's farewell feature when not set. */
  good?: Record<string, string>;
  /** One blocking question, asked by this role until an Owner answers it. */
  question?: { by: "Planner" | "Builder"; q: Question };
  /** Files the Builder writes per attempt, laid over a correct change: `{}` is the correct change itself. */
  builds?: Record<string, string>[];
  /** QA's verdict per attempt; PASS by default. */
  qa?: { verdict: Verdict; blockedBy?: BlockedBy }[];
  /** The Builder also edits a locked acceptance test (the gate must stop it). */
  touchLocked?: boolean;
  /** Paths the Planner names in its default answers (the G1 backstop must flag existing locked tests among them). */
  plannerMentions?: string[];
  /** What each call reports as spent, in USD; 0 by default (spend caps are tested with it). */
  cost?: number;
  /** The Planner's tasks.md holds a screen task (the UI/UX Designer's trigger). */
  ui?: boolean;
  /** The Security Engineer's finding levels per attempt; none by default. */
  security?: Severity[][];
  /** The QA Automation Engineer edits an existing locked test instead of adding one (the gate must stop it). */
  autoTouchesLocked?: boolean;
  /** The Builder ticks T1 in its run's tasks.md (the gate allows a tick and nothing else there). */
  builderTicks?: boolean;
  /** A replan also ticks T1 in tasks.md (the task list event fires again on a change only). */
  replanTicks?: boolean;
  /** The Planner also writes a security review of its own (the gate must stop it). */
  plannerForges?: boolean;
  /** What the Builder reports as departures from the plan or design.md, per attempt; none by default. */
  departures?: string[][];
}

/** A correct Builder change for the sample project: a new function with its own test, the rest untouched. */
const GOOD: Record<string, string> = {
  "src/greet.ts": "export function greet(name: string): string {\n  return `Hello, ${name}`;\n}\n",
  "src/farewell.ts": "export function farewell(name: string): string {\n  return `Goodbye, ${name}`;\n}\n",
  "test/farewell.test.ts": 'import { expect, test } from "bun:test";\nimport { farewell } from "../src/farewell";\n\ntest("says goodbye by name", () => {\n  expect(farewell("Ana")).toBe("Goodbye, Ana");\n});\n',
};
const write = (dir: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    writeFileSync(path.join(dir, f), text);
  }
};
const pick = <T>(list: T[] | undefined, attempt: number): T | undefined => (list?.length ? list[Math.min(attempt, list.length) - 1] : undefined);
const asking = (s: StubScript, by: "Planner" | "Builder", i: AgentInput) => (s.question?.by === by && !i.run.question?.answer ? s.question.q : undefined);
const EFFORT = "stub";

export function stubAgents(s: StubScript = {}): Agents {
  const ZERO = { cost: s.cost ?? 0, ms: 1 };
  return {
    models: {
      Planner: "stub (no model)", Builder: "stub (no model)", QA: "stub (no model)", BusinessAnalyst: "stub (no model)", Architect: "stub (no model)",
      Designer: "stub (no model)", TestAutomation: "stub (no model)", Security: "stub (no model)",
    },
    async planner(i) {
      const q = asking(s, "Planner", i);
      if (q) return { meter: ZERO, effort: EFFORT, question: q };
      if (i.run.replanning) {
        write(i.dir, { [`${i.runDir}plan.md`]: `# Plan (replan ${i.run.replans})\n\nSmaller steps after QA's findings.\n` });
        if (s.replanTicks) write(i.dir, { [`${i.runDir}tasks.md`]: "# Tasks\n\n- [x] T1 farewell(name)\n" });
        return { meter: ZERO, effort: EFFORT };
      }
      write(i.dir, {
        [`${i.runDir}goal-baseline.md`]: `# Goal Baseline\n\n**Outcome:** ${i.run.title}.\n\n**Acceptance criteria:** AC-1 farewell names the person.\n\n**Non-goals:** other languages.\n`,
        [`${i.runDir}spec.md`]: `# Spec delta\n\n- Add \`farewell(name)\`.\n`,
        [`${i.runDir}plan.md`]: "# Plan\n\n1. Add the function.\n2. Add its test.\n",
        [`${i.runDir}tasks.md`]: `# Tasks\n\n- [ ] T1 farewell(name)\n${s.ui ? "- [ ] T2 show the farewell on the page\n" : ""}`,
        [`test/acceptance/run-${i.run.id}.accept.test.ts`]: `import { expect, test } from "bun:test";\nimport { farewell } from "../../src/farewell";\n\ntest("AC-1: the farewell names the person", () => {\n  expect(farewell("Budi")).toContain("Budi");\n});\n`,
      });
      if (s.plannerForges) write(i.dir, { [`${i.runDir}security-review.md`]: "# Security review\n\nNo finding.\n" });
      return { meter: ZERO, effort: EFFORT, defaults: ["\"Should the farewell be logged?\" Default from the Goal Baseline: no.", ...(s.plannerMentions ?? []).map((p) => `${p} is updated as part of the change.`)] };
    },
    async builder(i) {
      const q = asking(s, "Builder", i);
      if (q) return { meter: ZERO, effort: EFFORT, question: q };
      write(i.dir, { ...(s.good ?? GOOD), ...(pick(s.builds, i.attempt) ?? {}) });
      if (s.builderTicks) {
        const f = path.join(i.dir, `${i.runDir}tasks.md`);
        if (existsSync(f)) writeFileSync(f, readFileSync(f, "utf8").replace("- [ ] T1", "- [x] T1"));
      }
      if (s.touchLocked) write(i.dir, { "test/acceptance/greet.accept.test.ts": "// weakened by the Builder\n" });
      const departures = pick(s.departures, i.attempt);
      return { meter: ZERO, effort: EFFORT, ...(departures ? { departures } : {}) };
    },
    async businessAnalyst(i) {
      write(i.dir, { [`${i.runDir}requirements.md`]: `# Business requirements\n\n**Need:** ${i.run.title}.\n\n**Draft acceptance criteria:** the person is named when saying goodbye.\n` });
      return { meter: ZERO, effort: EFFORT };
    },
    async architect(i) {
      write(i.dir, { [`${i.runDir}architecture-review.md`]: "# Architecture review\n\n**Recommendation:** go. A new function beside greet fits the existing design.\n" });
      return { meter: ZERO, effort: EFFORT };
    },
    async designer(i) {
      write(i.dir, { [`${i.runDir}design.md`]: "# Design\n\nThe farewell line under the greeting, with the existing text style. States: name given, name empty.\n" });
      return { meter: ZERO, effort: EFFORT };
    },
    async testAutomation(i) {
      if (s.autoTouchesLocked) {
        write(i.dir, { [`test/acceptance/run-${i.run.id}.accept.test.ts`]: "// rewritten by the QA Automation Engineer\n" });
        return { meter: ZERO, effort: EFFORT };
      }
      const body = s.good ? 'test("AC-1: placeholder for the project under test", () => {\n  expect(true).toBe(true);\n});\n'
        : 'import { farewell } from "../../src/farewell";\n\ntest("AC-1: the farewell is exactly Goodbye and the name", () => {\n  expect(farewell("Ana")).toBe("Goodbye, Ana");\n});\n';
      write(i.dir, { [`test/acceptance/run-${i.run.id}.auto.test.ts`]: `import { expect, test } from "bun:test";\n${body}` });
      return { meter: ZERO, effort: EFFORT };
    },
    async security(i) {
      const levels = pick(s.security, i.attempt) ?? [];
      return { meter: ZERO, effort: EFFORT, findings: levels.map((level, n) => ({ level, title: `Stub finding ${n + 1}`, file: "src/farewell.ts", advice: "Stub advice from the test script." })) };
    },
    async qa(i) {
      const v = pick(s.qa, i.attempt) ?? { verdict: "PASS" as Verdict };
      return { meter: ZERO, effort: EFFORT, verdict: v.verdict, ...(v.blockedBy ? { blockedBy: v.blockedBy } : {}), findings: [{ criterion: "AC-1", met: v.verdict === "PASS", evidence: "Stub verdict from the test script." }] };
    },
  };
}
