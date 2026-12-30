import type { QaCriterion } from "@starterkit/shared/aidlc/evidence";
import type { PlanCheck } from "@starterkit/shared/aidlc/plan-check";
import type { BlockedBy, ConditionalAgent, Meter, Models, Question, RunState, Severity, Verdict } from "@starterkit/shared/aidlc/run";
import type { ChangeFound } from "./security-change";
import type { CiRun } from "./ci";
import type { PortsFolder } from "./ports";
import type { ProductResult } from "./product";
import type { ProductInput } from "./product-step";

/**
 * One function per agent role (PRD §4.2, §4.5). Each works in the target project's working copy (`dir`): the Planner writes
 * its artifacts and acceptance tests, the Builder edits code, QA only reads; of the three conditional roles (six agents since
 * PRD 1.06) the Solution Architect and the UI/UX Designer each write their own file, the Security Engineer only answers. None of them commits: the Orchestrator gates and applies the change. An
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
  /** The same count without the attempts that were cut off or lost: a try after one of those is no retry. `attempt` when not given. */
  tries?: number;
  /** The files of this role's last change are back in `dir`: the gate refused it for its size or for a file outside the area. */
  restored?: boolean;
  /** Findings from the last FAIL of QA or the Security Engineer, for a rework. */
  findings: string[];
  /** The last CI round of this run, for a Builder retry and for QA's evidence. */
  ci: CiRun | null;
  /** The run's change against main (without its own documents in .aidlc/runs/), for the QA and the Security Engineer; cut at a fixed length. */
  diff?: string;
  /**
   * For QA, and for the Software Engineer on a rework: the screenshots of the last browser check; for the UI/UX Designer: of
   * the page as it is before the change (absolute paths, outside the project). When the project has a page to open.
   */
  screens?: string[];
  /** For the Software Engineer and QA: the pictures of the design approved with the plan, by the name each is given (a new app in Figma). */
  design?: DesignFile[];
  /** For QA: where the Software Engineer says its change does not do what the plan or design.md says, and why. */
  departures?: string[];
  /** For the Security Engineer: what the scanners see in the change (`security-change.ts`), when they ran. */
  security?: ChangeFound;
  /** Where this computer keeps each project's two ports, for the deploy guide (`deploy-guide.ts`); without it no guide. */
  ports?: PortsFolder;
  /**
   * Each thing the agent does while this call runs, as a screen block (pesanan A5). Set by the engine when it has a
   * listener: what is passed here is censored before it leaves the engine. An adapter that cannot show its work ignores it.
   */
  onActivity?: (line: string) => void;
  /** Aborted when a person stops the work: the call ends at once and throws, whatever it had so far. */
  signal?: AbortSignal;
}
/** One picture of an approved design: `name` as the agent sees it ("cart-loading-dark.png"), `file` its absolute path. */
export interface DesignFile { name: string; file: string }
export type Finding = QaCriterion;
/** What one call cost. `lost`: it ended without saying (cut off at its time limit, or it crashed); `cost` is 0 then. */
export interface CallMeter extends Meter { lost?: true }
export interface PlannerOut { meter: CallMeter; effort?: string; question?: Question; defaults?: string[] }
/** `departures`: each place the change does not do what the plan or design.md says, and why; empty when it follows both. */
export interface BuilderOut { meter: CallMeter; effort?: string; question?: Question; departures?: string[] }
/** `notChecked`: what QA says it did not check; empty when nothing was left out, absent when it did not tell. */
export interface QaOut { meter: CallMeter; effort?: string; verdict: Verdict; blockedBy?: BlockedBy; findings: Finding[]; notChecked?: string[]; whatToTry?: string; note?: string }
/** One step of a role that writes a file: the Solution Architect or the UI/UX Designer. */
export interface WorkOut { meter: CallMeter; effort?: string; question?: Question }
/** The plan check (PRD 12.13 item 4): `check` null when the answer was not usable. */
export interface PlanCheckOut { meter: CallMeter; effort?: string; check: PlanCheck | null }
export interface SecurityFinding { level: Severity; title: string; file?: string; advice: string }
export interface SecurityOut { meter: CallMeter; effort?: string; findings: SecurityFinding[] }
export interface Agents {
  /** Model and effort per role, recorded on every run (TR-12). */
  models: Models;
  planner(i: AgentInput): Promise<PlannerOut>;
  builder(i: AgentInput): Promise<BuilderOut>;
  qa(i: AgentInput): Promise<QaOut>;
  /** The conditional roles (PRD §4.5, decision 26); a role an engine lacks can never be enabled for its runs. */
  architect?(i: AgentInput): Promise<WorkOut>;
  designer?(i: AgentInput): Promise<WorkOut>;
  security?(i: AgentInput): Promise<SecurityOut>;
  /** The product phase (PRD 19.2): the same six agents, writing the product's plan instead of a change. Absent: no such run. */
  product?(i: ProductInput): Promise<ProductResult>;
  /** Compares the request with the plan before its approval; not one of the six agents, it only reads. Absent: no check. */
  planCheck?(i: AgentInput): Promise<PlanCheckOut>;
}
/** An agent call that ended without an answer the run can use. The adapter throws it with what the call cost, which counts all the same. */
export class CallFailed extends Error {
  constructor(message: string, readonly meter: CallMeter) {
    super(message);
    this.name = "CallFailed";
  }
}
/**
 * An agent call that reached its own dollar limit (PRD 0.98 section 7, pesanan A4): the adapter throws it with what the
 * call cost, and the engine parks the run with the cause `stepCostLimit` and that cost on the step's event.
 */
export class StepCostLimit extends CallFailed {
  constructor(meter: CallMeter, readonly limitUsd: number) {
    super(`This step reached its cost limit of $${limitUsd.toFixed(2)}.`, meter);
    this.name = "StepCostLimit";
  }
}

/**
 * The method of each conditional role on `Agents`. Six agents since PRD 1.06 (pesanan A6): the Business Analyst's work is
 * the System Analyst's and the QA Automation Engineer is gone, so no engine can play them and no new run may name them.
 * Their ids stay in the shared contract, so an old run's log still reads.
 */
export const ROLE_FN = { Architect: "architect", Designer: "designer", Security: "security" } as const satisfies Partial<Record<ConditionalAgent, keyof Agents>>;
/** The conditional roles an engine can be given: `--roles all`. */
export const ENGINE_ROLES = Object.keys(ROLE_FN) as (keyof typeof ROLE_FN)[];
/** The conditional roles these agents can play. */
export const rolesOf = (a: Agents): ConditionalAgent[] => ENGINE_ROLES.filter((r) => typeof a[ROLE_FN[r]] === "function");
