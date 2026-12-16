import type { Agent, BlockedBy, Meter, Question, RunState, Verdict } from "@starterkit/shared/aidlc/run";
import type { CiRun } from "./ci";

/**
 * One function per agent role (PRD §4.2). Each works in the target project's working copy (`dir`): the Planner writes
 * its artifacts and acceptance tests, the Builder edits code, QA only reads. None of them commits: the Orchestrator
 * gates and applies the change. An agent that cannot go on without a person returns a blocking question instead.
 */
export interface AgentInput {
  run: RunState;
  /** The target project's working copy, on the run branch. */
  dir: string;
  /** The run's artifact folder, relative to `dir` (`.aidlc/runs/<id>/`). */
  runDir: string;
  /** 1 for the first attempt of this role in this run, then 2, 3 … */
  attempt: number;
  /** QA's findings from the last FAIL, for a rework. */
  findings: string[];
  /** The last CI round of this run, for a Builder retry and for QA's evidence. */
  ci: CiRun | null;
  /** The most this call may spend, in USD, when a cap applies (`capped`): a real runner lowers its own limit to it. */
  maxUsd?: number;
}
export interface Finding { criterion: string; met: boolean; evidence: string }
export interface PlannerOut { meter: Meter; effort?: string; question?: Question; defaults?: string[] }
export interface BuilderOut { meter: Meter; effort?: string; question?: Question }
export interface QaOut { meter: Meter; effort?: string; verdict: Verdict; blockedBy?: BlockedBy; findings: Finding[]; note?: string }
export interface Agents {
  /** Model and effort per role, recorded on every run (TR-12). */
  models: Record<Agent, string>;
  planner(i: AgentInput): Promise<PlannerOut>;
  builder(i: AgentInput): Promise<BuilderOut>;
  qa(i: AgentInput): Promise<QaOut>;
}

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
  return { models: agents.models, planner: guard((i) => agents.planner(i)), builder: guard((i) => agents.builder(i)), qa: guard((i) => agents.qa(i)) };
}
