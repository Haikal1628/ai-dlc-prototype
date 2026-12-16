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
