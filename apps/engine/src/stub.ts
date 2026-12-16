import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { BlockedBy, Question, Verdict } from "@starterkit/shared/aidlc/run";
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
    models: { Planner: "stub (no model)", Builder: "stub (no model)", QA: "stub (no model)" },
    async planner(i) {
      const q = asking(s, "Planner", i);
      if (q) return { meter: ZERO, effort: EFFORT, question: q };
      if (i.run.replanning) {
        write(i.dir, { [`${i.runDir}plan.md`]: `# Plan (replan ${i.run.replans})\n\nSmaller steps after QA's findings.\n` });
        return { meter: ZERO, effort: EFFORT };
      }
      write(i.dir, {
        [`${i.runDir}goal-baseline.md`]: `# Goal Baseline\n\n**Outcome:** ${i.run.title}.\n\n**Acceptance criteria:** AC-1 farewell names the person.\n\n**Non-goals:** other languages.\n`,
        [`${i.runDir}spec.md`]: `# Spec delta\n\n- Add \`farewell(name)\`.\n`,
        [`${i.runDir}plan.md`]: "# Plan\n\n1. Add the function.\n2. Add its test.\n",
        [`${i.runDir}tasks.md`]: "# Tasks\n\n- [ ] T1 farewell(name)\n",
        [`test/acceptance/run-${i.run.id}.accept.test.ts`]: `import { expect, test } from "bun:test";\nimport { farewell } from "../../src/farewell";\n\ntest("AC-1: the farewell names the person", () => {\n  expect(farewell("Budi")).toContain("Budi");\n});\n`,
      });
      return { meter: ZERO, effort: EFFORT, defaults: ["\"Should the farewell be logged?\" Default from the Goal Baseline: no.", ...(s.plannerMentions ?? []).map((p) => `${p} is updated as part of the change.`)] };
    },
    async builder(i) {
      const q = asking(s, "Builder", i);
      if (q) return { meter: ZERO, effort: EFFORT, question: q };
      write(i.dir, { ...(s.good ?? GOOD), ...(pick(s.builds, i.attempt) ?? {}) });
      if (s.touchLocked) write(i.dir, { "test/acceptance/greet.accept.test.ts": "// weakened by the Builder\n" });
      return { meter: ZERO, effort: EFFORT };
    },
    async qa(i) {
      const v = pick(s.qa, i.attempt) ?? { verdict: "PASS" as Verdict };
      return { meter: ZERO, effort: EFFORT, verdict: v.verdict, ...(v.blockedBy ? { blockedBy: v.blockedBy } : {}), findings: [{ criterion: "AC-1", met: v.verdict === "PASS", evidence: "Stub verdict from the test script." }] };
    },
  };
}
