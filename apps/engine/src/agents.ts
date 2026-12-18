import type { BlockedBy, ConditionalAgent, Meter, Models, Question, RunState, Severity, Verdict } from "@starterkit/shared/aidlc/run";
import type { CiRun } from "./ci";

/**
 * One function per agent role (PRD §4.2, §4.5). Each works in the target project's working copy (`dir`): the Planner writes
 * its artifacts and acceptance tests, the Builder edits code, QA only reads; the five conditional roles each write their
 * own file (the Security Engineer only answers). None of them commits: the Orchestrator gates and applies the change. An
 * agent that cannot go on without a person returns a blocking question instead.
 */
export interface AgentInput {
  run: RunState;
  /** The target project's working copy, on the run branch. */
  dir: string;
  /** The run's artifact folder, relative to `dir` (`.aidlc/runs/<id>/`). */
  runDir: string;
  /** 1 for the first attempt of this role in this run, then 2, 3 … */
  attempt: number;
  /** Findings from the last FAIL of QA or the Security Engineer, for a rework. */
  findings: string[];
  /** The last CI round of this run, for a Builder retry and for QA's evidence. */
  ci: CiRun | null;
  /** The run's change against main (code only, no .aidlc/), for the Security Engineer; cut at a fixed length. */
  diff?: string;
  /** The most this call may spend, in USD, when a cap applies (`capped`): a real runner lowers its own limit to it. */
  maxUsd?: number;
  /** For QA: the screenshots of the last browser check (absolute paths, outside the project), when the project has one. */
  screens?: string[];
  /** For QA: where the Software Engineer says its change does not do what the plan or design.md says, and why. */
  departures?: string[];
}
export interface Finding { criterion: string; met: boolean; evidence: string }
export interface PlannerOut { meter: Meter; effort?: string; question?: Question; defaults?: string[] }
/** `departures`: each place the change does not do what the plan or design.md says, and why; empty when it follows both. */
export interface BuilderOut { meter: Meter; effort?: string; question?: Question; departures?: string[] }
export interface QaOut { meter: Meter; effort?: string; verdict: Verdict; blockedBy?: BlockedBy; findings: Finding[]; note?: string }
/** One step of a role that writes a file: the Business Analyst, Solution Architect, UI/UX Designer, QA Automation Engineer. */
export interface WorkOut { meter: Meter; effort?: string; question?: Question }
export interface SecurityFinding { level: Severity; title: string; file?: string; advice: string }
export interface SecurityOut { meter: Meter; effort?: string; findings: SecurityFinding[] }
export interface Agents {
  /** Model and effort per role, recorded on every run (TR-12). */
  models: Models;
  planner(i: AgentInput): Promise<PlannerOut>;
  builder(i: AgentInput): Promise<BuilderOut>;
  qa(i: AgentInput): Promise<QaOut>;
  /** The conditional roles (PRD §4.5, decision 26); a role an engine lacks can never be enabled for its runs. */
  businessAnalyst?(i: AgentInput): Promise<WorkOut>;
  architect?(i: AgentInput): Promise<WorkOut>;
  designer?(i: AgentInput): Promise<WorkOut>;
  testAutomation?(i: AgentInput): Promise<WorkOut>;
  security?(i: AgentInput): Promise<SecurityOut>;
}
/** The method of each conditional role on `Agents`. */
export const ROLE_FN = { BusinessAnalyst: "businessAnalyst", Architect: "architect", Designer: "designer", TestAutomation: "testAutomation", Security: "security" } as const satisfies Record<ConditionalAgent, keyof Agents>;
/** The conditional roles these agents can play. */
export const rolesOf = (a: Agents): ConditionalAgent[] => (Object.keys(ROLE_FN) as ConditionalAgent[]).filter((r) => typeof a[ROLE_FN[r]] === "function");

/**
 * Thrown by an agent runner that refuses a call because a spend cap would be crossed (design ruling on E5.6 F2). The engine
 * parks the run as the system's budget stop, for the Admin; any other error from an agent stays a gate failure.
 */
export class BudgetStop extends Error {
  override name = "BudgetStop";
}

/** The CLI's own cap is an estimate that can pass a little: a call is allowed this much less than what is left (E5.6). */
export const BUDGET_MARGIN_USD = 0.15;
/** Under this much left (after the margin) no call is made. */
export const BUDGET_MIN_USD = 0.1;

/**
 * Spend caps before every agent call (DEC-066, design ruling on WB 5), the guarded-CLI rule: `budget` says what is left
 * under the tightest cap and the text that names it; less the margin under the minimum is a BudgetStop (the run parks as
 * the system's budget stop, no call made), else the call gets the rest as its `maxUsd`.
 */
export function capped(agents: Agents, budget: (i: AgentInput) => Promise<{ usd: number; stop: string }>): Agents {
  const guard = <T>(call: (i: AgentInput) => Promise<T>) => async (i: AgentInput): Promise<T> => {
    const b = await budget(i);
    const left = b.usd - BUDGET_MARGIN_USD;
    if (left < BUDGET_MIN_USD) throw new BudgetStop(b.stop);
    // Whole cents, rounded down; the epsilon keeps 0.6 - 0.15 at 0.45, not 0.44.
    return call({ ...i, maxUsd: Math.floor(Math.min(i.maxUsd ?? Infinity, left) * 100 + 1e-9) / 100 });
  };
  const out: Agents = { models: agents.models, planner: guard((i) => agents.planner(i)), builder: guard((i) => agents.builder(i)), qa: guard((i) => agents.qa(i)) };
  // The budget covers every agent of the run together (PRD §4.5.2, decision 20).
  if (agents.businessAnalyst) out.businessAnalyst = guard((i) => agents.businessAnalyst!(i));
  if (agents.architect) out.architect = guard((i) => agents.architect!(i));
  if (agents.designer) out.designer = guard((i) => agents.designer!(i));
  if (agents.testAutomation) out.testAutomation = guard((i) => agents.testAutomation!(i));
  if (agents.security) out.security = guard((i) => agents.security!(i));
  return out;
}
