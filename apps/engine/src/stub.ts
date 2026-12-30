import type { Proof } from "@starterkit/shared/aidlc/evidence";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { BlockedBy, Question, Severity, Verdict } from "@starterkit/shared/aidlc/run";
import type { PlanCheck } from "@starterkit/shared/aidlc/plan-check";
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
  qa?: { verdict: Verdict; blockedBy?: BlockedBy; proof?: Proof }[];
  /** The Builder also edits a locked acceptance test (the gate must stop it). */
  touchLocked?: boolean;
  /** Paths the Planner names in its default answers (the G1 backstop must flag existing locked tests among them). */
  plannerMentions?: string[];
  /** What each call reports as spent, in USD; 0 by default (spend caps are tested with it). */
  cost?: number;
  /** plan-summary.json as the Planner writes it (pesanan C1): an object or raw text; absent, a valid one; null, none. */
  planSummary?: unknown;
  /** The plan check's answer; absent: these agents have no plan check; null: one that gives nothing usable. */
  planCheck?: PlanCheck | null;
  /** Files the Planner's plan says it changes, one task each in tasks.md (the early clash warning reads them). */
  plannedFiles?: string[];
  /** Files the Planner's other documents say to leave alone (goal-baseline.md, spec.md and plan.md, never tasks.md). */
  leaveAlone?: string[];
  /** The Planner's tasks.md holds a screen task (the UI/UX Designer's trigger). */
  ui?: boolean;
  /** The Security Engineer's finding levels per attempt; none by default. */
  security?: Severity[][];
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
      Planner: "stub (no model)", Builder: "stub (no model)", QA: "stub (no model)", Architect: "stub (no model)",
      Designer: "stub (no model)", Security: "stub (no model)",
    },
    async planner(i) {
      const q = asking(s, "Planner", i);
      if (q) return { meter: ZERO, effort: EFFORT, question: q };
      if (i.run.replanning) {
        write(i.dir, { [`${i.runDir}plan.md`]: `# Plan (replan ${i.run.replans})\n\nSmaller steps after QA's findings.\n` });
        if (s.replanTicks) write(i.dir, { [`${i.runDir}tasks.md`]: "# Tasks\n\n- [x] T1 farewell(name)\n" });
        return { meter: ZERO, effort: EFFORT };
      }
      const leave = (s.leaveAlone ?? []).map((f) => `\nDo not touch \`${f}\`.\n`).join("");
      write(i.dir, {
        [`${i.runDir}goal-baseline.md`]: `# Goal Baseline\n\n**Outcome:** ${i.run.title}.\n\n**Acceptance criteria:** AC-1 farewell names the person.\n\n**Non-goals:** other languages.\n${leave}`,
        [`${i.runDir}spec.md`]: `# Spec delta\n\n- Add \`farewell(name)\`.\n${leave}`,
        [`${i.runDir}plan.md`]: `# Plan\n\n1. Add the function.\n2. Add its test.\n${leave}`,
        ...(s.planSummary === null ? {} : { [`${i.runDir}plan-summary.json`]: s.planSummary !== undefined ? (typeof s.planSummary === "string" ? s.planSummary : JSON.stringify(s.planSummary))
          : JSON.stringify({ build: `A farewell for ${i.run.title}.`, criteria: ["AC-1 farewell names the person."], notIncluded: ["Other languages."], fields: ["backend"] }) }),
        [`${i.runDir}tasks.md`]: `# Tasks\n\n- [ ] T1 farewell(name)\n${s.ui ? "- [ ] T2 show the farewell on the page\n" : ""}${(s.plannedFiles ?? []).map((f, n) => `- [ ] T${n + 3} change \`${f}\`\n`).join("")}`,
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
    async architect(i) {
      write(i.dir, { [`${i.runDir}architecture-review.md`]: "# Architecture review\n\n**Recommendation:** go. A new function beside greet fits the existing design.\n" });
      return { meter: ZERO, effort: EFFORT };
    },
    async designer(i) {
      write(i.dir, {
        [`${i.runDir}design.md`]: "# Design\n\nThe farewell line under the greeting, with the existing text style. States: name given, name empty.\n",
        [`${i.runDir}sketch.svg`]: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 120"><rect x="8" y="8" width="304" height="104" fill="none" stroke="#000"/><text x="20" y="40">Hello, Rina</text><text x="20" y="70">Goodbye, Rina</text></svg>\n',
      });
      return { meter: ZERO, effort: EFFORT };
    },
    async security(i) {
      const levels = pick(s.security, i.attempt) ?? [];
      return { meter: ZERO, effort: EFFORT, findings: levels.map((level, n) => ({ level, title: `Stub finding ${n + 1}`, file: "src/farewell.ts", advice: "Stub advice from the test script." })) };
    },
    ...(s.planCheck === undefined ? {} : { planCheck: async () => ({ meter: ZERO, effort: EFFORT, check: s.planCheck! }) }),
    async qa(i) {
      const v: NonNullable<StubScript["qa"]>[number] = pick(s.qa, i.attempt) ?? { verdict: "PASS" };
      return { meter: ZERO, effort: EFFORT, verdict: v.verdict, ...(v.blockedBy ? { blockedBy: v.blockedBy } : {}), findings: [{ criterion: "AC-1", met: v.verdict === "PASS", evidence: "Stub verdict from the test script.", ...(v.proof ? { proof: v.proof } : {}) }], notChecked: ["Stub: no browser was opened."], whatToTry: "Stub: open the page and read the farewell line." };
    },
  };
}
