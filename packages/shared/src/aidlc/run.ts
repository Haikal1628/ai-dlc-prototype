import type { AgentSettings } from "./model";
import { ACTOR_NAMES } from "./names";
/**
 * AI-DLC run state machine (PRD v0.6 §4-§7), shared by the web simulation and the local agent engine.
 * Pure TypeScript: no React, no Next, no Bun, no I/O, no clock. Every transition takes the outcome of a step (a CI
 * result, a QA verdict, a person's decision) and the time it happened, and returns the run after it. Who produced the
 * outcome (a simulated scenario or a real agent) is the caller's business; the rules, limits and log stay the same.
 *
 * Paths: light = Builder, CI, QA, G2. Full = Planner, G1, then the same. Limits per run come from a Policy (CI 2,
 * rework 2, replan 1); past them the run is parked and a person decides. Nothing ever approves itself (fail closed).
 */

import type { Health, Readiness, ReleaseBlock } from "./deploy";
import type { BoundPlanSummary, PlanField, PlanSummary } from "./plan-summary";
import type { BoundPlanCheck, PlanCheck } from "./plan-check";
import type { Evidence, QaCriterion } from "./evidence";
import type { Finding } from "./findings";
import type { ProductFrom, ProductPiece, ProductRun } from "./product";
import type { SecurityFixes } from "./security-check";
import { STAGES, type Stage } from "./stages";
import type { BuildWith } from "./build-with";
import type { Untried } from "./untried";
export { STAGES, type Stage };
export * from "./run-steps";
export type Role = "Owner" | "Approver" | "Admin";
/** The three core roles (PRD §4.5): System Analyst (Planner), Software Engineer (Builder), QA Engineer (QA). */
export type CoreAgent = "Planner" | "Builder" | "QA";
/**
 * The five conditional roles (PRD §4.5, decision 26, [EKSPERIMEN]): Business Analyst, Solution Architect, UI/UX Designer,
 * QA Automation Engineer and Security Engineer. Called only when the Orchestrator's deterministic trigger holds.
 */
export type ConditionalAgent = "BusinessAnalyst" | "Architect" | "Designer" | "TestAutomation" | "Security";
export type Agent = CoreAgent | ConditionalAgent;
export type System = "Orchestrator" | "CI";
export type Actor = Role | Agent | System;
export type Path = "light" | "full";
export type Risk = "High" | "Medium" | "Low";
export type Verdict = "PASS" | "FAIL" | "INCONCLUSIVE" | "BLOCKED";
export const VERDICTS: readonly Verdict[] = ["PASS", "FAIL", "INCONCLUSIVE", "BLOCKED"];
/**
 * `gate`: the deterministic gate refused an agent's change (paths, locked tests, diff size, an agent commit). `stopped`: a
 * person stopped this one request (`stopRun`).
 */
export type ParkCause = "ciLimit" | "qaLimit" | "reworkRequestLimit" | "inconclusive" | "blocked" | "g1Timeout" | "gate" | "questionTimeout" | "g2Timeout" | "budget" | "changed" | "mergeConflict" | "stepCostLimit" | "stopped" | SystemStop | DeployStop;
/** Why the worker cannot move a run on (design ruling on WB 5, no silent skips): parked for the project Admin. */
export type SystemStop = "repoMissing" | "liveOff" | "killSwitch" | "projectNotLive" | "stepFailed";
/**
 * A deploy step that cannot go on (kontrak G3 sections 4 and 8): the deploy is not ready (a setting or a deploy key
 * missing), the test server failed its health check, or a rollback did not finish. Like a system stop it waits on the
 * project Admin and is the system's; resume runs the deploy step again (`decideParked`).
 */
export type DeployStop = "deployNotReady" | "stagingUnhealthy" | "rollbackFailed";
export const DEPLOY_STOPS: readonly ParkCause[] = ["deployNotReady", "stagingUnhealthy", "rollbackFailed"];
export const PARK_CAUSES: readonly ParkCause[] = ["ciLimit", "qaLimit", "reworkRequestLimit", "inconclusive", "blocked", "g1Timeout", "gate", "questionTimeout", "g2Timeout", "budget", "changed", "mergeConflict", "stepCostLimit", "stopped", "repoMissing", "liveOff", "killSwitch", "projectNotLive", "stepFailed", "deployNotReady", "stagingUnhealthy", "rollbackFailed"];
/**
 * A decision's git effect the worker still has to apply (design ruling on WB 4, Option A): create the run branch for a run
 * made outside the engine, lock the acceptance tests after G1 (on the approved Goal Baseline sha256), merge after G2 (on the
 * approved commit), and restart the run branch from the latest main after a merge conflict (PRD 0.17 section 7: the
 * run's own files kept, the change built again). Until it is applied the run says so, and no other decision is taken.
 */
export type Effect = { kind: "start" } | { kind: "rebase" } | { kind: "lock"; version: string | null; by: string } | { kind: "merge"; sha: string | null; by: string; /** Approved knowing that nobody has tried the app (`RunState.untried`). */ untried?: true } | DeployEffect;
/**
 * The deploy steps the worker runs through the engine (kontrak G3 section 3). `staging`: `ready` false, the readiness
 * check comes first (`deployReadiness`); true, the test server starts and its health is checked (`stagingChecked`).
 * `release`: production and its health check (`productionChecked`). `rollback`: the previous version put back, asked by
 * a person or, `by` null, by the Orchestrator after an unhealthy release. `stopStaging`: the run's own test server stopped
 * (a cancelled release, or a kill while it ran).
 */
/**
 * The deploy's steps, each the Orchestrator's own work. `sha` is the merge commit the test server runs and the release puts
 * in production: never main as it is later, so a run merged meanwhile is never released untested (kontrak G3 section 3).
 */
export type DeployEffect = { kind: "staging"; ready: boolean; sha: string | null } | { kind: "release"; by: string; sha: string | null } | { kind: "rollback"; by: string | null } | { kind: "stopStaging"; by: string };
export const isDeployEffect = (e: Effect | null | undefined): e is DeployEffect => !!e && (e.kind === "staging" || e.kind === "release" || e.kind === "rollback" || e.kind === "stopStaging");
/** What a BLOCKED verdict waits on. Spec, scope and a locked-test change are business calls (Owner); access and technical ones are the Approver's. */
export type BlockedBy = "spec" | "scope" | "lockedTest" | "access" | "technical";
export const BLOCKED_BY: readonly BlockedBy[] = ["spec", "scope", "lockedTest", "access", "technical"];
const OWNER_BLOCKS: readonly BlockedBy[] = ["spec", "scope", "lockedTest"];

export const ROLES: readonly Role[] = ["Owner", "Approver", "Admin"];
export const CORE_AGENTS: readonly CoreAgent[] = ["Planner", "Builder", "QA"];
export const CONDITIONAL_AGENTS: readonly ConditionalAgent[] = ["BusinessAnalyst", "Architect", "Designer", "TestAutomation", "Security"];
/** Every agent, in the order of PRD §4.5.1. */
export const AGENTS: readonly Agent[] = ["BusinessAnalyst", "Planner", "Architect", "Designer", "TestAutomation", "Builder", "Security", "QA"];
export const ACTORS: readonly Actor[] = [...ROLES, ...AGENTS, "Orchestrator", "CI"];
export const isPersonActor = (a: Actor): a is Role => (ROLES as readonly string[]).includes(a);
export const isAgentActor = (a: Actor): a is Agent => (AGENTS as readonly string[]).includes(a);

/**
 * `lightMaxFiles` and `lightMaxLines`: the light path's size limit, checked on the Builder's diff (PRD §5.2 layer 2) [TBD, calibrate with E5.6].
 * `soloDeveloper`: an accepted no-op since PRD 0.78 removed separation of duties for every project; still parsed so an
 * old `.aidlc/project.json` loads.
 * `noLimits`: no loop ever parks the run (Alvien, 29 Dec 2026): red checks, send-backs and a person's rework go on until the
 * work passes or a person stops it. `rework` then only says after how many send-backs of one plan the full path gets a new
 * one. Every real run works this way; without it (an old record, a simulated flow) the numbers are limits that park.
 */
export interface Policy { version: string; ci: number; rework: number; replan: number; gateTimeoutMs: number; lightMaxFiles: number; lightMaxLines: number; soloDeveloper?: boolean; noLimits?: boolean }
/**
 * How often one request goes back for its look alone (owner, 30 Dec 2026: 5). A look can always be better, so past it a
 * person sees what is still open and decides at G2. What does not work is never counted here and has no limit.
 */
export const LOOK_ROUNDS = 5;
/** QA's finding on the look of the parts a change built (prompts.ts). "Screen check" is about broken screens: no look. */
export const LOOK_CHECK = "Design check";
/** QA's finding on how the code is laid out (PRD 19.4 S-5): the same bounded rounds as the look, since the work itself passed. */
export const STRUCTURE_CHECK = "Structure check";
/** QA's one finding when its call gave no answer that can be read (the Claude adapter): it says nothing about the change. */
export const QA_NO_ANSWER = "QA output";
/**
 * How the agents get past a standstill in QA by themselves (PRD 19.1 Q-1 and Q-2), and where that ends. Evidence asked `asks`
 * times for one criterion and still not enough counts as one failure of it. After `fails` failures of one criterion the Solution
 * Architect looks for the root cause and the Software Engineer tries another way; from then on one more failure asks for the next
 * way. When it still fails after `ways` of them, a person decides.
 */
export const STANDSTILL = { asks: 2, fails: 3, ways: 2 } as const;
/** One acceptance criterion QA did not find met, since a person last directed the run. `key`: which one it is, however QA words it. */
export interface OpenCriterion { key: string; name: string; asked: number; failed: number; ways: number }
/** Another way the Software Engineer was asked to try, for which criteria: the cause the Solution Architect found, and that way. */
export interface OtherWay { for: string[]; cause?: string; way?: string }
/** Run limits (PRD §7). gateTimeoutMs is the gate SLA; the real SLA is [TBD] (§6), so callers decide when it applies. */
export const POLICY: Policy = { version: "sim-policy-2", ci: 2, rework: 2, replan: 1, gateTimeoutMs: 20_000, lightMaxFiles: 3, lightMaxLines: 100 };

/** `version`: what a person decided on (Goal Baseline version or commit, NFR-04). `directed`: a person's direction that shapes the code (out of the G2 pool). */
export interface LogEv { actor: Actor; person?: string; title: string; text: string; at: number; cost?: number; ms?: number; version?: string; directed?: boolean; viaEscalation?: boolean; card?: FailureCard; review?: Review; setAside?: SetAside; roster?: RosterEntry[]; security?: SecurityCount; findings?: Finding[]; evidence?: Evidence; criteria?: QaCriterion[]; notChecked?: string[]; whatToTry?: string; health?: Health; readiness?: Readiness; releaseBlock?: ReleaseBlock; area?: Area; clash?: Clash[]; preview?: RunPreview; fields?: PlanField[]; model?: string }
/** Another active run of the project and the files it shares with this run's plan (kontrak-agent-0.79 section 4). */
export interface Clash { run: number; files: string[] }
/**
 * Why an agent is or is not on a run (PRD §4.5.3 point 2), as a code the web words: `fullPath`, `lightPath`, `everyRun`,
 * `uiTasks` and `noUiTasks` (tasks.md read after the System Analyst), `awaitsTasks` (not read yet), `highRiskPath` and
 * `noHighRiskPath` (the diff read after green CI), `newFinding` (the scanners see a new weakness in it), `securityFix` (the request fixes a security report's findings), `awaitsDiff` (no green CI yet), `highRisk` (triage's own word), `off` (the role is not enabled for runs).
 */
export type RosterReason = "fullPath" | "lightPath" | "everyRun" | "uiTasks" | "noUiTasks" | "awaitsTasks" | "highRiskPath" | "newFinding" | "securityFix" | "noHighRiskPath" | "awaitsDiff" | "highRisk" | "off" | "productPlan" | "documentsOnly";
export const ROSTER_REASONS: readonly RosterReason[] = ["fullPath", "lightPath", "everyRun", "uiTasks", "noUiTasks", "awaitsTasks", "highRiskPath", "newFinding", "securityFix", "noHighRiskPath", "awaitsDiff", "highRisk", "off", "productPlan", "documentsOnly"];
export interface RosterEntry { agent: Agent; assigned: boolean; reason: RosterReason }
/** Security Engineer findings by level (PRD §4.5.1). Medium and up send the work back to the Software Engineer. */
export type Severity = "Low" | "Medium" | "High" | "Critical";
export const SEVERITIES: readonly Severity[] = ["Low", "Medium", "High", "Critical"];
export interface SecurityCount { counts: Record<Severity, number>; returned: boolean }
/** What a reroute set aside: each changed file with its line count and the sha256 of the patch, never the diff itself. */
export interface SetAside { files: { path: string; lines: number }[]; sha256: string }
/**
 * A human review of the change after QA judged it (PRD §11.1, design rulings on E5.6 F4): the label, whether the reviewer
 * declared it blind (QA's verdict not read first), and the seq of the verdict event it judged. "acGap": a defect the
 * acceptance criteria did not cover (the Planner's miss); "qaMissed": a defect the criteria covered and QA passed anyway.
 */
/** "retracted" withdraws the reviewer's earlier review of the same verdict: that verdict drops out of the metrics; the log keeps both. */
export type ReviewLabel = "confirmed" | "acGap" | "qaMissed" | "retracted";
export const REVIEW_LABELS: readonly ReviewLabel[] = ["confirmed", "acGap", "qaMissed", "retracted"];
export const REVIEW_TEXT: Record<ReviewLabel, string> = { confirmed: "Confirmed: no defect found", acGap: "Defect: acceptance criteria gap", qaMissed: "Defect: QA missed", retracted: "Retracted: the earlier review of this verdict is withdrawn" };
export interface Review { label: ReviewLabel; blind: boolean; verdictSeq: number }
export interface Triage { path: Path; risk: Risk; rule: string }
/**
 * One part of an app (engine contract 0.79 section 3.5; a "part" in the web, PRD 0.85): a name and the folders a run for it
 * may write. A project with no areas has one, the whole app.
 */
export interface Area { id: string; name: string; paths: string[] }
/**
 * An agent's question to a person. `suggested` (pesanan C2, PRD 12.13 item 3): the option the agent suggests, by its index
 * in `options`, with `suggestedWhy` in one sentence; a person still presses the answer. `changesScope`: the answer would
 * change what is built or a locked test, so it never carries a suggestion (`askQuestion` drops it).
 */
export interface Question { text: string; options: string[]; blocking: boolean; answer?: string; suggested?: number; suggestedWhy?: string; changesScope?: boolean }
/** A question as it is stored: its suggestion only when it names one of its options with a reason, and not on a scope question. */
export function withSuggestion(q: Question): Question {
  const { suggested, suggestedWhy, changesScope: _scope, ...rest } = q;
  const why = typeof suggestedWhy === "string" ? suggestedWhy.trim() : "";
  // One plain line (no control, line-separator or text-direction character), and only among options that differ.
  const ok = q.changesScope !== true && Number.isInteger(suggested) && suggested! >= 0 && suggested! < q.options.length && why.length > 0 && why.length <= 300
    && !/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/.test(why) && new Set(q.options).size === q.options.length;
  return { ...rest, options: [...q.options], ...(ok ? { suggested, suggestedWhy: why } : {}) };
}
export interface Viewer { person: string; role: Role }
/** Cost (USD) and duration (ms) of one agent step, as measured or simulated. */
export interface Meter { cost: number; ms: number }

export interface RunState {
  id: number;
  title: string;
  text: string;
  requester: string;
  created: number;
  stage: Stage;
  /** When the current stage began (ms). */
  at: number;
  triage: Triage | null;
  ci: number;
  reworks: number;
  /** The rounds for the look alone (`LOOK_ROUNDS`) since a person last gave them; absent: none. */
  looks?: number;
  /** Of `reworks`, all that were for the look alone: they never use up a plan's send-backs. */
  lookReworks?: number;
  /** What QA did not find met, by criterion, and the other ways tried for it (`STANDSTILL`); absent: nothing. */
  open?: OpenCriterion[];
  ways?: OtherWay[];
  /** The criteria whose evidence the Software Engineer is completing: QA could not judge them, nothing was shown broken. */
  proving?: string[];
  /** QA's last call gave no answer that can be read: it judges the same change once more. */
  unread?: true;
  replans: number;
  /** The planning step under way is a replan: it goes straight to the Builder, the agreed baseline is unchanged. */
  replanning: boolean;
  /** Attempts across every resume, for the log and the Cost tab (TR-05, TR-06): limits reset, totals never do. */
  totals: { ci: number; reworks: number; replans: number };
  verdict: Verdict | null;
  parkCause: ParkCause | null;
  /** Parked by "killSwitch" because this project alone was stopped: its Product Owner may resume it too. Absent: the Admin only. */
  projectStop?: true;
  /** Who stopped this request last (`stopRun`). Its sender may let their own stop go on; anyone else's waits for a Product Owner or an Admin. */
  stoppedBy?: string;
  blockedBy: BlockedBy | null;
  escalated: boolean;
  question: Question | null;
  /** Where a run waiting for input goes back to once answered. */
  resume: Stage | null;
  /** The stage a parked, rejected or killed run stopped at. */
  from: Stage | null;
  closed: boolean;
  /** A closed run: the effect that was still to be applied, so reopening it (`reopenRun`) makes it due again. Absent: closed before this was kept. */
  closedWith?: Effect | null;
  /** When a closed run was last opened again (`reopenRun`): while it equals `at`, this pause began with that, not with a stop or a missed time. */
  reopenedAt?: number;
  /** Model and effort per agent role (TR-12). */
  models: Models;
  /** The model and effort chosen per agent when the request was sent (PRD 19.7 M-3): fixed from then on. Absent: as always. */
  agentSettings?: AgentSettings;
  /** What a new app is built with: chosen with the request, or answered to the System Analyst's question. Absent: nobody chose. */
  buildWith?: BuildWith;
  /** A person took that back without naming another: the request's own words no longer choose, and they are asked. */
  buildOpen?: true;
  /** What the plan on the table takes because nobody chose; the choice once a person approves that plan. */
  buildDefault?: BuildWith;
  policyVersion: string;
  /** The Goal Baseline version G1 decides on; null until the Orchestrator binds one (PRD §4.4 "Terikat versi"). */
  baselineVersion: string | null;
  /** The commit G2 decides on; a decision on another commit is refused (commitChanged). */
  reviewSha: string | null;
  /** A step was interrupted with its cost unknown: the run's cost is a lower bound, never shown as exact. */
  costLowerBound: boolean;
  /** A decision's git effect not applied yet; absent on runs stored before it existed (read as none). */
  applying?: Effect | null;
  /**
   * The conditional roles this run may call (PRD §4.5, decision 26). Absent or empty: the three core roles only, as every
   * run before event schema v3. Fixed when the run opens.
   */
  roles?: ConditionalAgent[];
  /** The run's agent list (PRD §4.5.3 point 2): written at triage, rewritten when a trigger changes it. Absent: core roles. */
  roster?: RosterEntry[] | null;
  /** The agent whose turn it is inside a working stage; absent or not of this stage: the stage's core agent (`turnOf`). */
  turn?: Agent | null;
  /**
   * A new app that works with Figma (PRD Figma section, rancangan-figma.md step 6): the UI/UX Designer works before G1, and
   * the plan and its design are approved together. Fixed when the request is sent. Absent: it works after G1.
   */
  designFirst?: true;
  /** How many designs were made ready before G1: the drawing G1 waits for is this one's, never an earlier round's. */
  designRound?: number;
  /** It writes the product's plan (documents only), approved once and merged without code, checks or deploy. Absent: an ordinary request. */
  product?: ProductRun;
  /** Made from a security report ("Fix selected", PRD 19.9): the findings it fixes. Fixed when the request is sent, but for `gone`. */
  fixes?: SecurityFixes;
  /** The area the request names (contract 0.79 section 3.2), by its id. Absent: the whole app. */
  areaId?: string;
  /** That area as `main` held it when the run started (`areaResolved`): the run keeps these folders to its end. */
  area?: Area;
  /**
   * The other areas the plan put before G1 also changes (PRD 1.10, Q53), set each time a plan is ready. Approving that plan
   * lets the run write there too, and it then works as the whole app: it waits for the runs at work in the other areas.
   */
  alsoAreas?: Area[];
  /** Other areas the plan before G1 only names, by name: no task changes them, so the run may not write there (`planOnlyNames`). */
  namedAreas?: string[];
  /**
   * Sync before merge (PRD section 7, pesanan B1): main moved after G2 was approved, so the branch was brought onto main at
   * `sha` and the checks run again. `by`: who approved G2. `overlap`: the run's files that main changed meanwhile; none means
   * the approval stands once the checks pass again. Absent or null: no sync under way.
   */
  synced?: { sha: string; by: string; overlap: string[]; untried?: true } | null;
  /** Nobody has built or tried this version, and what was missing for it: from the last automatic checks. Absent: it was tried, or is no such app. */
  untried?: Untried;
  /**
   * A person had the checks run again on a version nobody had tried (`checkAgain`): where the run stood, and what it goes back to when the
   * tools are still missing. Gone once the version changes: then it is a round like any other.
   */
  again?: { stage: "verified" | "merged"; sha: string | null; verdict: Verdict | null };
  /**
   * The run's own test server while it waits at G2 (kontrak-agent-0.79 section 5, pesanan B4): where to open it and
   * whether it answered its health check. Null or absent: none (no `deploy.preview`, not at G2, or stopped).
   */
  preview?: RunPreview | null;
  /** The plan in short form for the plan approval card (pesanan C1), bound to the plan version it was read with. */
  planSummary?: BoundPlanSummary | null;
  /** The plan check's suggestion for the plan approval (PRD 12.13 item 4), bound to the plan version it read. */
  planCheck?: BoundPlanCheck | null;
  /** What people wrote with their decisions, whole, where the log's sentence cuts it: the agents that act on it read this. */
  notes?: DecisionNote[];
  log: LogEv[];
}
/** A run's test server as the G2 card shows it: its health address (on 127.0.0.1) and whether it answered. */
/** `account`: the sign-in name from main's settings (PRD 1.10), never from the run's branch. */
export interface RunPreview { url: string; healthy: boolean; account?: string }

/** Model per role: always the core three, a conditional role's only when an engine has it. */
export type Models = Record<CoreAgent, string> & Partial<Record<ConditionalAgent, string>>;
export const NOT_RECORDED: Models = { Planner: "not recorded", Builder: "not recorded", QA: "not recorded" };

/** The area id of a request for the whole app (contract 0.79 section 3.2; the web's `WHOLE_APP`). */
export const WHOLE_APP_AREA = "app";
/** A new run at intake, opened by its requester (an Owner). `roles`: the conditional roles it may call (none by default). */
export function newRun(i: { id: number; title: string; text: string; requester: string; at: number; models?: Models; policy?: Policy; roles?: readonly ConditionalAgent[]; area?: string; designFirst?: boolean; product?: ProductFrom; fixes?: SecurityFixes; agentSettings?: AgentSettings; buildWith?: BuildWith }): RunState {
  return {
    ...(i.fixes ? { fixes: i.fixes } : {}),
    ...(i.product ? { product: { from: i.product, answers: [] } } : {}),
    ...(i.area && i.area !== WHOLE_APP_AREA ? { areaId: i.area } : {}),
    ...(i.designFirst ? { designFirst: true as const } : {}),
    ...(i.agentSettings && Object.keys(i.agentSettings).length ? { agentSettings: i.agentSettings } : {}),
    ...(i.buildWith ? { buildWith: i.buildWith } : {}),
    ...(i.roles?.length ? { roles: CONDITIONAL_AGENTS.filter((a) => i.roles!.includes(a)) } : {}),
    id: i.id, title: i.title.trim(), text: i.text.trim(), requester: i.requester, created: i.at, stage: "intake", at: i.at, triage: null,
    ci: 0, reworks: 0, replans: 0, replanning: false, totals: { ci: 0, reworks: 0, replans: 0 }, verdict: null, parkCause: null, blockedBy: null,
    escalated: false, question: null, resume: null, from: null, closed: false, models: { ...(i.models ?? NOT_RECORDED) },
    policyVersion: (i.policy ?? POLICY).version, baselineVersion: null, reviewSha: null, costLowerBound: false, applying: null,
    log: [{ actor: "Owner", person: i.requester, title: "Request sent", text: "Title and description sent to the Orchestrator.", at: i.at }],
  };
}

// ---------------------------------------------------------------- triage (PRD §5.2); layer 1, from the request, is triage.ts

/**
 * Layer 2 (PRD §5.2): after the Builder, from its diff. High-risk paths are a per-project list; this is the default:
 * auth, payments, migrations, .github/, dependency manifests and lockfiles, and the project's AI-DLC settings (their deploy
 * commands run on the server: kontrak G3 section 9). An entry ending in "/" is a folder anywhere in the path; an entry with
 * a "/" inside is that exact path from the repository root; any other entry is a folder name or a file name (with or without
 * its extension).
 */
/** Dependency lockfiles by file name: high-risk by default, and never counted towards the light path's size limit (PRD 5.2). */
export const LOCKFILES: readonly string[] = ["bun.lock", "bun.lockb", "package-lock.json", "yarn.lock", "pnpm-lock.yaml"];
export const DEFAULT_HIGH_RISK_PATHS: readonly string[] = ["auth", "payments", "migrations", ".github/", "package.json", ...LOCKFILES, ".aidlc/project.json"];
export function touchesHighRisk(file: string, list: readonly string[]): string | null {
  const f = file.replace(/\\/g, "/"), parts = f.split("/"), name = parts.at(-1) ?? "";
  for (const e of list) {
    if (e.endsWith("/") ? f.startsWith(e) || f.includes(`/${e}`) : e.includes("/") ? f === e : parts.slice(0, -1).includes(e) || name === e || name.replace(/\.[^.]+$/, "") === e) return e;
  }
  return null;
}
/**
 * PRD 5.2 layer 2 (Alvien, 19 Dec 2026): a change of more than 400 lines is never the light path. Counted on the whole diff,
 * generated files included, and no project setting raises it (a project's own `lightMaxLines` only works below it).
 */
export const LIGHT_MAX_LINES_EVER = 400;
/**
 * Why a light run must move to the full path after the Builder, or null when it stays light.
 * `files` and `lines`: the whole diff. `shared`: the changed files under the project's shared folders (contract 0.79
 * section 3.3): shared code is a full-path change. `generated`: the files of the diff the project marks as generated, and
 * their lines; they do not count towards the light path's file and line limits (PRD 5.2), but a high-risk path among them
 * still moves the run, and they count towards the 400-line ceiling.
 */
export function rerouteReason(r: RunState, files: readonly string[], lines: number, highRiskPaths: readonly string[], p: Policy = POLICY, shared: readonly string[] = [], generated: { files: readonly string[]; lines: number } = { files: [], lines: 0 }): string | null {
  if (r.triage?.path !== "light") return null;
  for (const f of files) {
    const hit = touchesHighRisk(f, highRiskPaths);
    if (hit) return `The diff touches the high-risk path ${hit} (${f}).`;
  }
  if (shared.length) return `The diff touches shared code (${shared[0]}).`;
  if (lines > LIGHT_MAX_LINES_EVER) return `The diff changes ${lines} lines: a change is never the light path past ${LIGHT_MAX_LINES_EVER}.`;
  const gen = new Set(generated.files);
  const written = files.filter((f) => !gen.has(f)).length, writtenLines = Math.max(0, lines - generated.lines);
  if (written > p.lightMaxFiles) return `The diff changes ${written} files, past the light-path limit of ${p.lightMaxFiles}.`;
  if (writtenLines > p.lightMaxLines) return `The diff changes ${writtenLines} lines, past the light-path limit of ${p.lightMaxLines}.`;
  return null;
}

// ---------------------------------------------------------------- the six agents (PRD §4.5, 1.06)

export const enabled = (r: RunState, a: ConditionalAgent) => !!r.roles?.includes(a);
/** Whether `a` is on this run. Without a list (a run of the three core roles) the core roles by path, never a conditional one. */
export function assigned(r: RunState, a: Agent): boolean {
  const e = r.roster?.find((x) => x.agent === a);
  if (e) return e.assigned;
  if (a === "Planner") return r.triage?.path !== "light";
  return a === "Builder" || a === "QA";
}
/**
 * The list the Orchestrator writes at triage and on a move to the full path (deterministic, never an AI's choice). The UI/UX
 * Designer waits for tasks.md; the Security Engineer is on every High-risk run (PRD 5.2) and waits for the diff after green
 * CI on any other: `rosterUpdate` sets them.
 */
export function baseRoster(r: RunState, path: Path): RosterEntry[] {
  const full = path === "full";
  const byPath = (a: ConditionalAgent): RosterEntry => ({ agent: a, assigned: enabled(r, a) && full, reason: !enabled(r, a) ? "off" : full ? "fullPath" : "lightPath" });
  // Six agents since PRD 1.06 (4.5.3 point 2): the two retired roles are listed only on a run that was given one, an old one.
  const retired = (a: ConditionalAgent): RosterEntry[] => (enabled(r, a) ? [byPath(a)] : []);
  return [
    ...retired("BusinessAnalyst"),
    { agent: "Planner", assigned: full, reason: full ? "fullPath" : "lightPath" },
    byPath("Architect"),
    { agent: "Designer", assigned: false, reason: !enabled(r, "Designer") ? "off" : full ? "awaitsTasks" : "lightPath" },
    ...retired("TestAutomation"),
    { agent: "Builder", assigned: true, reason: "everyRun" },
    security(r, r.roster?.find((x) => x.agent === "Security")),
    { agent: "QA", assigned: true, reason: "everyRun" },
  ];
}
function security(r: RunState, was?: RosterEntry): RosterEntry {
  if (!enabled(r, "Security")) return was ?? { agent: "Security", assigned: false, reason: "off" };
  if (r.triage?.risk === "High" && !was?.assigned) return { agent: "Security", assigned: true, reason: "highRisk" };
  return was ?? { agent: "Security", assigned: false, reason: "awaitsDiff" };
}
/** What the log says of each reason; a screen reads it back (apps/web stored-text.ts). */
export const ROSTER_REASON_TEXT: Record<RosterReason, string> = {
  fullPath: "full path", lightPath: "light path", everyRun: "every run", uiTasks: "tasks.md has a screen task", noUiTasks: "no screen task in tasks.md",
  awaitsTasks: "decided after the System Analyst", highRiskPath: "the diff touches a high-risk path", newFinding: "the scanners see a new weakness in the diff", securityFix: "the request fixes findings of a security check", noHighRiskPath: "no high-risk path in the diff",
  awaitsDiff: "decided after green CI", highRisk: "the request is high risk", off: "role not enabled",
  productPlan: "writes the product's plan", documentsOnly: "documents only, no code",
};
const rosterText = (list: readonly RosterEntry[]) => {
  const named = (e: RosterEntry) => `${ACTOR_NAMES[e.agent].en} (${ROSTER_REASON_TEXT[e.reason]})`;
  return `Assigned: ${list.filter((e) => e.assigned).map(named).join(", ")}. Not assigned: ${list.filter((e) => !e.assigned).map(named).join(", ") || "none"}.`;
};
/**
 * Writes the list as an Orchestrator event when it changed, on every run: with no conditional agent on it says which are off
 * (PRD 4.5.3 point 2). Compared by its fields, never as text: a run read back from the database has its keys in another order.
 */
export function rostered<R extends RunState>(r: R, list: RosterEntry[], at: number, title: string): R {
  const same = r.roster?.length === list.length && list.every((e, i) => { const was = r.roster![i]!; return was.agent === e.agent && was.assigned === e.assigned && was.reason === e.reason; });
  if (same) return r;
  return add({ ...r, roster: list }, ev("Orchestrator", title, rosterText(list), at, { roster: list }));
}
/**
 * A trigger read by the Orchestrator after a step: tasks.md after the System Analyst (`Designer`: a screen task) or the diff
 * after green CI (`Security`: a high-risk path, or `because`; a High-risk request keeps it either way: its files may be called anything).
 * Rewrites the list, with its event, only when it changes.
 */
export function rosterUpdate<R extends RunState>(r: R, agent: "Designer" | "Security", yes: boolean, at: number, because: "highRiskPath" | "newFinding" | "securityFix" = "highRiskPath"): R {
  if (!r.roster || !enabled(r, agent)) return r;
  if (agent === "Designer" && r.triage?.path !== "full") return r;
  const high = agent === "Security" && r.triage?.risk === "High";
  const reason: RosterReason = agent === "Designer" ? (yes ? "uiTasks" : "noUiTasks") : yes ? because : high ? "highRisk" : "noHighRiskPath";
  return rostered(r, r.roster.map((e) => (e.agent === agent ? { agent, assigned: yes || high, reason } : e)), at, "Agents for this run changed");
}
/**
 * The UI/UX Designer's trigger (PRD §4.5.1): a task line of tasks.md (a "-", "*" or numbered item) that names a screen part.
 * Plain word matching, deterministic, [EKSPERIMEN]: it may call the Designer for a task without screens, never skip one
 * that names a screen, page, form, button or style.
 */
const SCREEN_WORDS = /\b(ui|ux|screens?|layar|pages?|halaman|views?|tampilan|buttons?|tombol|forms?|formulir|modals?|dialogs?|layouts?|components?|komponen|css|styles?|menus?|navbar|sidebar|tables?|tabel|icons?|ikon|landing|hero|header|footer)\b/i;
export function hasScreenTask(tasks: string): boolean {
  return tasks.split(/\r?\n/).some((l) => /^\s*(?:[-*]|\d+[.)])\s/.test(l) && SCREEN_WORDS.test(l));
}
/**
 * Who works inside each working stage, in order (PRD §4.5.2): Business Analyst, System Analyst, Solution Architect before G1;
 * UI/UX Designer and QA Automation Engineer after G1, then the Software Engineer; the Security Engineer before QA. The Solution
 * Architect comes back while the change is built only to find why the same criterion keeps failing (`STANDSTILL`). In a new
 * app that works with Figma the UI/UX Designer is the last before G1 instead (`designsFirst`).
 */
const TURNS: Partial<Record<Stage, readonly Agent[]>> = {
  planning: ["BusinessAnalyst", "Planner", "Architect", "Designer"], building: ["Architect", "Designer", "TestAutomation", "Builder"], qa: ["Security", "QA"],
};
const CORE_TURN: Partial<Record<Stage, CoreAgent>> = { planning: "Planner", building: "Builder", qa: "QA" };
/** The agent whose turn it is in a working stage, or null outside one. */
export function turnOf(r: RunState): Agent | null {
  if (r.product && r.stage === "planning") return pieceAgent(r.product.doing?.piece ?? "prd");
  const list = TURNS[r.stage];
  if (!list) return null;
  return r.turn && list.includes(r.turn) ? r.turn : CORE_TURN[r.stage]!;
}
/** Whether the Solution Architect is at work on why the same criterion keeps failing. */
export const findsCause = (r: RunState): boolean => r.stage === "building" && turnOf(r) === "Architect";
/** The first agent on the run from `list`, or null. */
export const firstOn = (r: RunState, list: readonly Agent[]): Agent | null => list.find((a) => assigned(r, a)) ?? null;
/** Whether this run's screens are designed before G1: a new app's, with a UI/UX Designer on it. */
export const designsFirst = (r: RunState): boolean => r.designFirst === true && assigned(r, "Designer");
export const withTurn = <R extends RunState>(r: R, turn: Agent | null): R => (turn ? { ...r, turn } : r);

// ---------------------------------------------------------------- who decides

/** The role whose turn it is, or null while agents work or after the run ended. */
export function waitingOn(r: RunState): Role | null {
  if (r.stage === "g1" || r.stage === "needsInput") return "Owner";
  if (r.stage === "verified") return "Approver";
  if (r.stage === "g3") return "Owner";
  if (r.stage === "parked") {
    if (r.parkCause === "killSwitch" && r.projectStop) return "Owner";
    if (r.parkCause === "budget" || (r.parkCause && (SYSTEM_STOPS.includes(r.parkCause) || DEPLOY_STOPS.includes(r.parkCause)))) return "Admin";
    if (r.parkCause === "changed") return r.from === "verified" ? "Approver" : "Owner";
    if (r.parkCause === "mergeConflict") return r.product ? "Owner" : "Approver";
    const business = r.parkCause === "stopped" || r.parkCause === "g1Timeout" || r.parkCause === "questionTimeout" || (r.parkCause === "blocked" && r.blockedBy != null && OWNER_BLOCKS.includes(r.blockedBy));
    return business ? "Owner" : "Approver";
  }
  return null;
}
/** `g3`: release, hold or cancel at the test server (kontrak G3 section 2). `rollback`: put the previous version back, once live. */
export type Decision = "g1" | "g2" | "answer" | "parked" | "g3" | "rollback";
export const DECISIONS: readonly Decision[] = ["g1", "g2", "answer", "parked", "g3", "rollback"];
const GATE_STAGE: Record<Decision, Stage> = { g1: "g1", g2: "verified", answer: "needsInput", parked: "parked", g3: "g3", rollback: "live" };
const NOT_AT: Record<Decision, string> = {
  g1: "This request is not waiting for plan approval.",
  g2: "This request is not waiting for final approval.",
  answer: "This request has no open question.",
  parked: "This request is not paused.",
  g3: "This request is not waiting for release approval.",
  rollback: "This request is not live, so there is nothing to roll back.",
};
const DECIDED: Record<Decision, RegExp> = { g1: /^G1 /, g2: /^G2 /, answer: /^Question answered$/, parked: /^(Run resumed|Manual replan|Parked run closed)$/, g3: /^G3 (released|cancelled)$/, rollback: /^Roll back asked$/ };
/** A decision taken while an earlier one's git effect is pending: refused, whatever the decision (design ruling on WB 4b). */
export const APPLYING_PROBLEM = "A decision on this request is being applied. Wait for it to finish.";
const hhmm = (at: number) => `${new Date(at).toISOString().slice(11, 16)} UTC`;

/** Everything a person may decide on a run, the project's own acts included (members.ts `viewerFor`). */
export type Act = Decision | "kill" | "request" | "stop";
/**
 * Why a person may not decide, as a code and the parameters its words need (design ruling on W1): the web words it in
 * the viewer's language, `blockText` gives the English sentence the API and the engine keep. A person in a parameter is
 * the name the run's log shows; the viewer codes (notMember, cannotRequest, needsRole) describe the caller only.
 */
export type BlockCode =
  | { code: "notAt"; d: Decision }
  | { code: "alreadyDecided"; person: string; at: number }
  | { code: "applying" }
  | { code: "recorded" }
  | { code: "wrongRole"; d: Decision; need: Role; have: Role }
  | { code: "requestedRun" } | { code: "decidedG1" } | { code: "directedCode" }
  | { code: "reasonRequired"; act?: "cancel" | "rollback" }
  | { code: "untriedUnread" }
  | { code: "baselineChanged"; version: string }
  | { code: "commitChanged"; sha: string }
  | { code: "notMember" } | { code: "cannotRequest" }
  | { code: "needsRole"; act: Act; role: Role; escalated: boolean }
  // A rollback on a run whose release is no longer the one in production (kontrak G3 section 3): the API reads the
  // project's releases, which this module cannot see, and names the run that is live now.
  | { code: "notLatestRelease"; run: number }
  // A release refused by the project (kontrak G3 section 3), both read by the API: the kill switch is on, or another
  // run's release or rollback is still changing production.
  | { code: "killSwitchOn" } | { code: "productionBusy"; run: number } | { code: "newerLive"; run: number };
export const BLOCK_CODES = [
  "notAt", "alreadyDecided", "applying", "recorded", "wrongRole", "requestedRun", "decidedG1", "directedCode", "reasonRequired", "untriedUnread",
  "baselineChanged", "commitChanged", "notMember", "cannotRequest", "needsRole", "notLatestRelease",
  "killSwitchOn", "productionBusy", "newerLive",
] as const satisfies readonly BlockCode["code"][];
const ACT_NAME: Record<Act, string> = { g1: "the plan approval", g2: "the final approval", answer: "this question", parked: "this paused request", kill: "the kill switch", stop: "whether this request stops", request: "a request", g3: "the release approval", rollback: "a rollback" };
/** The English sentence of a block code; `person` names the subject of a viewer code. */
export function blockText(b: BlockCode, person = "This person"): string {
  switch (b.code) {
    case "notAt": return NOT_AT[b.d];
    case "alreadyDecided": return `Already decided by ${b.person}, at ${hhmm(b.at)}.`;
    case "applying": return APPLYING_PROBLEM;
    case "recorded": return "A recorded request is read-only.";
    case "wrongRole":
      return b.d === "g1" ? `Plan approval is decided by an Owner. You are viewing as ${b.have}.`
        : b.d === "answer" ? `Questions are answered by the requester, an Owner or an Admin. You are viewing as ${b.have}.`
          : b.d === "g2" ? `Final approval is decided by an Approver. You are viewing as ${b.have}.`
            : b.d === "g3" ? `Release approval is decided by the requester, an Owner or an Admin. You are viewing as ${b.have}.`
              : b.d === "rollback" ? `A rollback is asked by the requester, an Owner or an Admin. You are viewing as ${b.have}.`
                : `This paused request is decided by an ${b.need}. You are viewing as ${b.have}.`;
    case "requestedRun": return "You sent this request, so its final approval must come from another Approver (separation of duties).";
    case "decidedG1": return "You approved the plan of this request, so its final approval must come from someone else (separation of duties).";
    case "directedCode": return "You directed the code on this request, so its final approval must come from someone else (separation of duties).";
    case "reasonRequired": return b.act === "cancel" ? "A reason is required to cancel the release." : b.act === "rollback" ? "A reason is required to roll back." : "A reason is required to reject.";
    case "untriedUnread": return "Nobody has built or tried this app. Confirm that you know this, then approve.";
    case "baselineChanged": return `The plan changed (now ${b.version}). Read the new version, then decide.`;
    case "commitChanged": return `The commit changed (now ${b.sha}). Read the new evidence, then decide.`;
    case "notMember": return `${person} is not a member of this project.`;
    case "cannotRequest": return `${person} cannot send a request: it needs a Requester, an Owner or an Admin.`;
    // PRD 0.78 and 1.09: G1, G2, G3, a rollback, an answer and a stop belong to the requester, a Product Owner or an Admin,
    // whatever seat the log names (kontrak G3 section 2, as kontrak-agent-0.79 section 1 reads it; PRD 7.3).
    case "needsRole": return b.act === "g1" || b.act === "g2" || b.act === "g3" || b.act === "rollback" || b.act === "answer" || b.act === "stop"
      ? `${person} cannot decide ${ACT_NAME[b.act]}: it is decided by the requester, a Product Owner or an Admin.`
      : `${person} cannot decide ${ACT_NAME[b.act]}: it needs an ${b.role}${b.escalated ? " or, once escalated, the project Admin" : ""}.`;
    case "notLatestRelease": return `Only the latest release can be rolled back: request ${b.run} is live now.`;
    case "killSwitchOn": return "The kill switch is on: nothing is released until the project Admin turns it off.";
    case "productionBusy": return `Production is being changed by request ${b.run}: release once it has finished.`;
    case "newerLive": return `Request ${b.run} brought a newer version, which is live or being released. It holds this change too, so this one can't be released while that one is.`;
  }
}
const text = (b: BlockCode | null) => (b ? blockText(b) : null);

/** Why this viewer may not take this decision now, as a code, or null when they may (FR-UI-02, FR-UI-03, §4.3, §4.4). */
export function blockCode(v: Viewer, r: RunState, d: Decision, _p: Policy = POLICY): BlockCode | null {
  if (r.stage !== GATE_STAGE[d]) {
    const last = [...r.log].reverse().find((e) => e.person && DECIDED[d].test(e.title));
    return last ? { code: "alreadyDecided", person: last.person!, at: last.at } : { code: "notAt", d };
  }
  // An approved merge not applied yet: G2 is decided; it is not decided again while the worker merges.
  if ((d === "g2" || (d === "g1" && r.product)) && r.applying?.kind === "merge") return { code: "applying" };
  // PRD 0.78: the requester decides G1 and G2 of their own request whatever their role; the seat Owner (G1) or
  // Approver (G2), a Product Owner and an Admin decide anyone's. Who holds a seat is members.ts viewerCode's rule.
  const own = v.person === r.requester;
  if (d === "g1" && v.role !== "Owner" && v.role !== "Admin" && !own) return { code: "wrongRole", d, need: "Owner", have: v.role };
  // The AI's question (PRD 7.3): the person who sent the request, a Product Owner or an Admin answers.
  if (d === "answer" && v.role !== "Owner" && v.role !== "Admin" && !own) return { code: "wrongRole", d, need: "Owner", have: v.role };
  if (d === "parked") {
    const by = waitingOn(r)!;
    // A run stopped with its project, or on its own: its Product Owner or the Admin (Alvien, 23 Dec 2026). One that waited
    // past its time went to the Admin too, and its failure card says so.
    return v.role === by || (v.role === "Admin" && (r.parkCause === "killSwitch" || r.parkCause === "stopped" || r.escalated)) ? null : { code: "wrongRole", d, need: by, have: v.role };
  }
  if (d === "g2" && !own && v.role !== "Approver" && v.role !== "Owner" && v.role !== "Admin") return { code: "wrongRole", d, need: "Approver", have: v.role };
  if (d === "g3" || d === "rollback") {
    // A deploy step under way (a cancel stopping the test server, a rollback): nothing else is decided until it ends.
    if (r.applying) return { code: "applying" };
    // The requester, a Product Owner or an Admin, no escalation needed (kontrak G3 section 2, read by PRD 0.78 and 1.09).
    if (own || v.role === "Owner" || v.role === "Admin") return null;
    return { code: "wrongRole", d, need: "Owner", have: v.role };
  }
  return null;
}
/**
 * Separation of duties is gone (PRD 0.78, kontrak-agent-0.79.md §1): always null, with no switch to turn it back on.
 * Kept so older callers still build; `requestedRun`, `decidedG1` and `directedCode` are no longer produced, and stay in
 * BlockCode only so an old answer still reads.
 */
export function separationCode(_v: Viewer, _r: RunState, _p: Policy = POLICY): BlockCode | null {
  return null;
}
/** blockCode plus the rules of the choice itself: a rejection needs a reason, a decision must be on the current version. */
/** `untriedRead`: the person said they know that nobody has tried the app; an approval of such a version needs it. */
export function decisionCode(v: Viewer, r: RunState, d: Decision, choice: string, reason: string, version?: string, p: Policy = POLICY, untriedRead = false): BlockCode | null {
  const b = blockCode(v, r, d, p);
  if (b) return b;
  if (choice === "reject" && !why(reason)) return { code: "reasonRequired" };
  if ((choice === "cancel" || choice === "rollback") && !why(reason)) return { code: "reasonRequired", act: choice };
  if (d === "g1" && version != null && r.baselineVersion != null && version !== r.baselineVersion) return { code: "baselineChanged", version: r.baselineVersion };
  if (d === "g2" && version != null && r.reviewSha != null && version !== r.reviewSha) return { code: "commitChanged", sha: r.reviewSha.slice(0, 7) };
  if (d === "g2" && choice === "approve" && r.untried && !untriedRead) return { code: "untriedUnread" };
  return null;
}
/** The English sentences of the three rules above (the API's error message, the engine, the simulation). */
export const blockReason = (v: Viewer, r: RunState, d: Decision, p: Policy = POLICY): string | null => text(blockCode(v, r, d, p));
export const separationProblem = (v: Viewer, r: RunState, p: Policy = POLICY): string | null => text(separationCode(v, r, p));
export const decisionProblem = (v: Viewer, r: RunState, d: Decision, choice: string, reason: string, version?: string, p: Policy = POLICY, untriedRead = false): string | null =>
  text(decisionCode(v, r, d, choice, reason, version, p, untriedRead));
/** Binds G1 to the Goal Baseline version the Orchestrator measured. */
export function withBaseline<R extends RunState>(r: R, version: string): R { return { ...r, baselineVersion: version }; }
/** The plan's short form read beside the bound plan (pesanan C1); null when there is none that passes its schema. */
export function withPlanSummary<R extends RunState>(r: R, p: PlanSummary | null): R {
  return { ...r, planSummary: p && r.baselineVersion ? { ...p, version: r.baselineVersion } : null };
}
/**
 * The plan check came back (PRD 12.13 item 4): kept with the plan version it read, its cost on the log. `result` null: no
 * usable answer, said once; the approval goes on without a suggestion. A run no longer at its plan approval is unchanged.
 */
export function planChecked<R extends RunState>(r: R, result: PlanCheck | null, at: number, m: Meter | null): R {
  if (r.stage !== "g1" || !r.baselineVersion) return r;
  const title = !result ? "Plan check gave no suggestion" : result.recommend === "approve" ? "Plan check: approve suggested" : "Plan check: change suggested";
  const text = result ? result.reasons.join(" ") : "The plan approval goes on without a suggestion.";
  // No meter: it ended without saying what it cost (`callFailed` said so just before).
  return { ...add(r, ev("Orchestrator", title, m ? `${text} Cost ${usd(m.cost)}.` : text, at, { ...m, version: r.baselineVersion })), planCheck: { version: r.baselineVersion, result } };
}
/**
 * A person or the clock changed the run while the plan check was at work: its answer is about a run that moved on, so it is
 * dropped, but what it cost stays with the run. Null: it was cut off before it could say.
 */
export function planCheckDropped<R extends RunState>(r: R, at: number, m: Meter | null): R {
  if (!m) return add({ ...r, costLowerBound: true }, ev("Orchestrator", "Step interrupted, cost unknown", `The plan check was cut off because the run changed meanwhile. ${COST_UNKNOWN}`, at));
  return m.cost > 0 ? add(r, ev("Orchestrator", "Plan check gave no suggestion", `The run changed before the plan check was done, so its answer is not used. Cost ${usd(m.cost)}.`, at, { cost: m.cost, ms: m.ms })) : r;
}
/** Binds G2 to a commit: the one G2 approval (owner's ruling, 2026-12-17) is given on it and merges it. */
/**
 * The G2 facts (PRD §12.13 item 2) on the run's last "Verified PR" entry, before it is logged: the engine measures them at
 * verify (`evidenceOf`). A run that is not verified is returned unchanged.
 */
export function withEvidence<R extends RunState>(r: R, evidence: Evidence): R {
  const i = r.log.findLastIndex((e) => e.title === "Verified PR: waiting for G2");
  if (r.stage !== "verified" || i < 0) return r;
  return { ...r, log: r.log.map((e, n) => (n === i ? { ...e, evidence } : e)) };
}
/** The agents' models where the run has none recorded (a run the app created before an engine took it); recorded ones stay. */
export function withModels<R extends RunState>(r: R, models: Partial<Models>): R {
  const fill = Object.entries(models).filter(([k, v]) => v && (r.models[k as keyof Models] ?? NOT_RECORDED.Planner) === NOT_RECORDED.Planner);
  return fill.length ? { ...r, models: { ...r.models, ...Object.fromEntries(fill) } } : r;
}
export function withReviewSha<R extends RunState>(r: R, sha: string): R {
  return r.reviewSha === sha ? r : { ...r, reviewSha: sha };
}

// ---------------------------------------------------------------- reading a run

/** `max` null: no limit. */
export interface Limit { used: number; max: number | null }
export function limits(r: RunState, p: Policy = POLICY): { ci: Limit; rework: Limit; replan: Limit } {
  const max = (n: number) => (p.noLimits ? null : n);
  return {
    ci: { used: r.ci, max: max(p.ci) },
    rework: { used: r.reworks, max: max(p.rework) },
    replan: { used: r.replans, max: r.triage?.path === "light" ? 0 : max(p.replan) },
  };
}
/** "1/2", or "1" with no limit. */
export const usedOf = (l: Limit): string => (l.max === null ? `${l.used}` : `${l.used}/${l.max}`);
export const runCost = (r: RunState) => r.log.reduce((n, e) => n + (e.cost ?? 0), 0);
/** The run's cost as text: "at least" when a step was interrupted with its cost unknown. */
export const runCostText = (r: RunState) => `${r.costLowerBound ? "at least " : ""}$${runCost(r).toFixed(2)}`;

export type StatusKind = "working" | "waiting" | "parked" | "done" | "rejected";
/** The status of a conditional role's turn; the core roles keep the labels below. */
const TURN_LABEL: Partial<Record<Agent, string>> = {
  BusinessAnalyst: "Business Analyst is writing the business requirements",
  Architect: "Solution Architect is reviewing the plan",
  Designer: "UI/UX Designer is designing the screens",
  TestAutomation: "QA Automation Engineer is writing the automated tests",
  Security: "Security Engineer is reviewing the change",
};
/** What applying a decision's effect does, in words (the status label and the L1 line, `status.ts`). */
export const APPLYING: Record<Exclude<Effect["kind"], DeployEffect["kind"]>, string> = { start: "creating the run branch", rebase: "restarting the run branch from main", lock: "locking the acceptance tests", merge: "adding the change to the app" };
/** A deploy step is the Orchestrator's own work, not a decision being applied: it says what it does. */
function deployLabel(e: DeployEffect): string {
  switch (e.kind) {
    case "staging": return e.ready ? "Starting the test server" : "Checking the deploy before the test server starts";
    case "release": return "Releasing to production";
    case "rollback": return "Rolling production back";
    case "stopStaging": return "Stopping the test server";
  }
}
const PIECE_LABEL: Record<ProductPiece, string> = {
  prd: "System Analyst is writing the product PRD", prdCode: "System Analyst is writing the product PRD from the code", references: "UI/UX Designer is finding references",
  read: "UI/UX Designer is looking at the references", design: "UI/UX Designer is designing the product", style: "UI/UX Designer is writing down the app's look",
  look: "QA Engineer is judging the design", fix: "UI/UX Designer is improving the design", guide: "Solution Architect is writing the technical guide",
};
export function status(r: RunState): { kind: StatusKind; label: string } {
  if (isDeployEffect(r.applying)) return { kind: "working", label: deployLabel(r.applying) };
  // Parked before it was applied: it waits for a person like any other parked run.
  if (r.applying && r.stage !== "parked") return { kind: "working", label: `Applying the decision: ${APPLYING[r.applying.kind]}` };
  const turn = findsCause(r) ? "Solution Architect is looking for the root cause" : r.turn && turnOf(r) === r.turn ? TURN_LABEL[r.turn] : undefined;
  if (turn) return { kind: "working", label: turn };
  if (r.product && r.stage === "planning") return { kind: "working", label: PIECE_LABEL[r.product.doing?.piece ?? "prd"] };
  switch (r.stage) {
    case "intake": case "triage": return { kind: "working", label: "Orchestrator is triaging" };
    case "planning": return { kind: "working", label: r.replanning ? "System Analyst is replanning" : "System Analyst is writing the plan" };
    case "building": return { kind: "working", label: r.reworks || r.ci ? "Software Engineer is fixing the code" : "Software Engineer is writing code" };
    case "ci": return { kind: "working", label: "CI is running" };
    case "qa": return { kind: "working", label: "QA Engineer is checking the work" };
    case "g1": return { kind: "waiting", label: "Waiting for the requester, a Product Owner or an Admin (plan approval)" };
    case "needsInput": return { kind: "waiting", label: "Waiting for an answer from the requester, a Product Owner or an Admin" };
    case "verified": return { kind: "waiting", label: r.escalated ? "Waiting for an Admin (final approval), escalated" : "Waiting for an Admin (final approval)" };
    case "parked": return { kind: "parked", label: "Parked" };
    case "merged": return { kind: "done", label: "Merged" };
    case "staging": return { kind: "working", label: "Starting the test server" };
    case "g3": return { kind: "waiting", label: "Waiting for the requester, a Product Owner or an Admin (release approval)" };
    case "releasing": return { kind: "working", label: "Releasing to production" };
    case "live": return { kind: "done", label: "Live" };
    // Production is back on the previous version: the release did not stay, so the run reads as stopped, not done.
    case "rolledBack": return { kind: "rejected", label: "Rolled back" };
    case "rejected": return { kind: "rejected", label: r.closed ? "Closed" : "Rejected" };
    case "killed": return { kind: "rejected", label: "Stopped by kill switch" };
  }
}

export type StepKey = "request" | "triage" | "planning" | "g1" | "building" | "ci" | "qa" | "verified" | "g2" | "merge" | "staging" | "g3" | "live";
export type StepState = "done" | "current" | "todo" | "skipped" | "stopped";
export interface Step { key: StepKey; label: string; actor: Actor; state: StepState; count?: string }
const STEP_DEFS: readonly [StepKey, string, Actor][] = [
  ["request", "Request", "Owner"], ["triage", "Triage", "Orchestrator"], ["planning", ACTOR_NAMES.Planner.en, "Planner"], ["g1", "G1", "Owner"],
  ["building", ACTOR_NAMES.Builder.en, "Builder"], ["ci", "CI", "CI"], ["qa", ACTOR_NAMES.QA.en, "QA"], ["verified", "Verified PR", "Orchestrator"],
  ["g2", "G2", "Approver"], ["merge", "Merge", "Orchestrator"],
];
const PRODUCT_STEPS: readonly StepKey[] = ["request", "triage", "planning", "g1", "merge"];
/** Test server, G3 and Live (kontrak G3 section 1), shown only for a run that went into the deploy. */
const DEPLOY_STEP_DEFS: readonly [StepKey, string, Actor][] = [["staging", "Test server", "Orchestrator"], ["g3", "G3", "Owner"], ["live", "Live", "Orchestrator"]];
const STEP_AT: Partial<Record<Stage, number>> = { intake: 1, triage: 1, planning: 2, g1: 3, building: 4, ci: 5, qa: 6, verified: 8, merged: 10, staging: 10, g3: 11, releasing: 12, live: 13, rolledBack: 12 };
export const DEPLOY_STAGES: readonly Stage[] = ["staging", "g3", "releasing", "live", "rolledBack"];
/** The run went into the deploy: it is in a deploy stage, stopped in one, or its log has the readiness check (a cancelled release). */
export const inDeploy = (r: RunState): boolean =>
  DEPLOY_STAGES.includes(r.stage) || (r.from != null && DEPLOY_STAGES.includes(r.from)) || r.log.some((e) => e.title === "Deploy readiness checked");
/**
 * The stage a run's work stands at, for the stepper and the plain steps alike: a parked, rejected or killed run where it
 * stopped (`from`), and a run waiting on a question, or stopped while one was open, at the stage that asked it (`resume`).
 */
export function workStage(r: RunState): Stage | null {
  const at = r.stage === "parked" || r.stage === "rejected" || r.stage === "killed" ? r.from : r.stage;
  return at === "needsInput" ? r.resume : at;
}
/** The stepper of §12.5: every step with its state and limit counter; the light path shows Planner and G1 as skipped. */
export function steps(r: RunState, p: Policy = POLICY): Step[] {
  const deploy = inDeploy(r);
  // Rolled back: production stopped at Live. A cancelled release (merged after the readiness check): stopped at G3.
  const cancelled = deploy && r.stage === "merged";
  const stopped = r.stage === "parked" || r.stage === "rejected" || r.stage === "killed" || r.stage === "rolledBack" || cancelled;
  const here = r.stage === "rolledBack" ? "rolledBack" : cancelled ? "g3" : workStage(r);
  // Stopped while live (a rollback that did not finish): at the Live step, not past it.
  const at = stopped && here === "live" ? 12 : (here && STEP_AT[here]) ?? 0;
  const light = r.triage?.path === "light";
  const l = limits(r, p);
  // A product plan is written, approved and put in the project: no code, checks or final approval.
  if (r.product) return STEP_DEFS.flatMap(([key, label, actor], i) => (PRODUCT_STEPS.includes(key) ? [{ key, label, actor, state: i < at ? "done" as const : i === at ? (stopped ? "stopped" as const : "current" as const) : "todo" as const }] : []));
  return [...STEP_DEFS, ...(deploy ? DEPLOY_STEP_DEFS : [])].map(([key, label, actor], i) => {
    let state: StepState = i < at ? "done" : i === at ? (stopped ? "stopped" : "current") : "todo";
    if (cancelled && key === "live") state = "skipped";
    if (light && (key === "planning" || key === "g1")) state = "skipped";
    const count = key === "ci" ? `CI ${usedOf(l.ci)}` : key === "building" ? `Rework ${usedOf(l.rework)}`
      : key === "planning" && !light ? `Replan ${usedOf(l.replan)}` : undefined;
    return count ? { key, label, actor, state, count } : { key, label, actor, state };
  });
}

// ---------------------------------------------------------------- transitions: outcomes of agent and system steps

export const ev = (actor: Actor, title: string, text: string, at: number, extra: Partial<LogEv> = {}): LogEv => ({ actor, title, text, at, ...extra });
const GATES: readonly Stage[] = ["g1", "needsInput", "verified"];
/** Entering a stage; a gate starts unescalated, and G2 starts with no approvals. */
/** Waits that keep the agent whose turn it was: the run goes back to the same agent after an answer or a resume. */
const HOLDS: readonly Stage[] = ["needsInput", "parked"];
/** The re-check after a sync (CI, QA, the Verified PR): leaving it any other way (rework, replan, park, end) drops the sync. */
const RECHECK: readonly Stage[] = ["ci", "qa", "verified"];
/** Here the version is made anew: what was said of the one before no longer holds. */
const REMADE: readonly Stage[] = ["planning", "building", "ci"];
export const enter = <R extends RunState>(r: R, stage: Stage, at: number, ...log: LogEv[]): R => ({
  ...r, stage, at, log: [...r.log, ...priced(r, log)], ...(GATES.includes(stage) && r.stage !== stage ? { escalated: false } : {}),
  // A G2 approval stands only for code checked with the latest main and not changed since (PRD section 7).
  ...(r.synced && !RECHECK.includes(stage) ? { synced: null } : {}),
  ...(r.again && !RECHECK.includes(stage) ? { again: undefined } : {}),
  ...(r.untried && REMADE.includes(stage) ? { untried: undefined } : {}),
  ...(r.turn && stage !== r.stage && !HOLDS.includes(stage) && !HOLDS.includes(r.stage) ? { turn: null } : {}),
});
export const add = <R extends RunState>(r: R, ...log: LogEv[]): R => ({ ...r, log: [...r.log, ...priced(r, log)] });
/**
 * An agent's event that carries a cost names the model that spent it (pesanan C4 b, PRD 12.11): the run's model for that
 * agent, when one is recorded. Every event goes through here, so no step can leave it out.
 */
function priced(r: RunState, log: readonly LogEv[]): LogEv[] {
  return log.map((e) => {
    if (e.cost === undefined || e.model !== undefined || !(AGENTS as readonly string[]).includes(e.actor)) return e;
    const m = r.models[e.actor as Agent];
    return m && m !== NOT_RECORDED.Planner ? { ...e, model: m } : e;
  });
}
export function park<R extends RunState>(r: R, cause: ParkCause, at: number, why: string, escalated = r.escalated, p: Policy = POLICY): R {
  const parked = { ...r, parkCause: cause, from: r.stage, escalated };
  return enter(parked, "parked", at, ev("Orchestrator", "Run parked", `${why} A person decides what happens next.`, at, { card: failureCard({ ...parked, stage: "parked" }, why, p) ?? undefined }));
}

/**
 * The failure card of PRD §12.0, written on every park: what failed, the cause, who caused it (an agent, the system, an
 * outside service, or a person who did not decide in time), the impact, attempts and the limit left, and the next step
 * with who decides. Built from the run's own counters, so it never claims more than the log shows.
 */
export interface FailureCard { what: string; cause: string; causedBy: CausedBy; impact: string; attempts: string; next: string }
export type CausedBy = "agent" | "system" | "external" | "person";
export const CAUSED_BY: readonly CausedBy[] = ["agent", "system", "external", "person"];
const WHAT: Record<ParkCause, string> = {
  ciLimit: "The project's tests kept failing in CI.",
  qaLimit: "QA did not pass the change within the limits.",
  reworkRequestLimit: "The Approver asked for more reworks than the limit allows.",
  inconclusive: "QA could not be confirmed: not enough evidence to decide. A person decides.",
  blocked: "QA cannot go on without a person.",
  g1Timeout: "Nobody approved the plan in time.",
  questionTimeout: "Nobody answered the Software Engineer's question in time.",
  g2Timeout: "Nobody gave the final approval in time.",
  gate: "The gate refused an agent's change.",
  budget: "Budget limit reached.",
  changed: "Changed after the decision.",
  mergeConflict: "This change clashes with another run that is already in the app.",
  stepCostLimit: "This step reached its cost limit.",
  stopped: "A person stopped this request.",
  repoMissing: "Repository not found.",
  liveOff: "Live mode is not available on this server. An Admin can turn on live mode.",
  killSwitch: "The project's kill switch is on.",
  projectNotLive: "This project is not live, so no agent works on it. Send the request again in a live project.",
  stepFailed: "The system could not finish this step.",
  deployNotReady: "The deploy is not ready: a deploy setting or a deploy key is missing.",
  stagingUnhealthy: "The test server did not pass its health check.",
  rollbackFailed: "The rollback did not finish.",
};
const TIMEOUTS: readonly ParkCause[] = ["g1Timeout", "questionTimeout", "g2Timeout"];
function causedBy(r: RunState): CausedBy {
  if (r.parkCause === "stopped" || (r.parkCause && TIMEOUTS.includes(r.parkCause))) return "person";
  if (r.parkCause === "budget" || r.parkCause === "changed" || r.parkCause === "mergeConflict" || SYSTEM_STOPS.includes(r.parkCause!) || DEPLOY_STOPS.includes(r.parkCause!)) return "system";
  if (r.parkCause === "blocked") return r.blockedBy === "access" ? "external" : r.blockedBy === "technical" ? "agent" : "person";
  return "agent";
}
/** The attempts line as numbers, by kind of stop (failure card code). */
export type AttemptsCode =
  | { kind: "ci"; used: number; max: number; total: number }
  | { kind: "qa"; reworks: number; rework: number; replans: number; replan: number }
  | { kind: "reworkRequest"; reworks: number; rework: number }
  | { kind: "gate" | "budget" | "changed" | "mergeConflict" | "stepCost" | "stopped" | "systemStop" | "closeOnly" | "timeout" | "deploy" }
  | { kind: "default"; reworks: number; rework: number; ci: number; ciMax: number }
  | { kind: "noLimits"; reworks: number; ci: number };
/**
 * The failure card as a code (design ruling on W1): the web words it in the viewer's language; `failureCard` gives the
 * English the run log records. The cause sentence is not here: it is what the engine wrote, kept as recorded.
 */
/**
 * The ways on the card's next step names, read from `parkedWays` so it offers what the decision accepts. `goOnFull` and
 * `goOnLight`: a request a person stopped, which goes on with its limits as they were.
 */
export type NextOptions = "close" | "deploy" | "full" | "light" | "goOnFull" | "goOnLight";
export interface FailureCode { cause: ParkCause; causedBy: CausedBy; attempts: AttemptsCode; by: Role; escalated: boolean; full: boolean; options: NextOptions }
function attemptsCode(r: RunState, p: Policy): AttemptsCode {
  switch (r.parkCause) {
    case "ciLimit": return { kind: "ci", used: r.ci, max: p.ci, total: r.totals.ci };
    case "qaLimit": return r.ways?.length ? { kind: "noLimits", reworks: r.reworks, ci: r.ci } : { kind: "qa", reworks: r.reworks, rework: p.rework, replans: r.replans, replan: p.replan };
    case "reworkRequestLimit": return { kind: "reworkRequest", reworks: r.reworks, rework: p.rework };
    case "gate": case "budget": case "changed": case "mergeConflict": return { kind: r.parkCause };
    case "stepCostLimit": return { kind: "stepCost" };
    case "stopped": return { kind: "stopped" };
    case "repoMissing": case "liveOff": case "killSwitch": case "stepFailed": return { kind: "systemStop" };
    case "projectNotLive": return { kind: "closeOnly" };
    case "deployNotReady": case "stagingUnhealthy": case "rollbackFailed": return { kind: "deploy" };
    case "g1Timeout": case "questionTimeout": case "g2Timeout": return { kind: "timeout" };
    default: return p.noLimits ? { kind: "noLimits", reworks: r.reworks, ci: r.ci } : { kind: "default", reworks: r.reworks, rework: p.rework, ci: r.ci, ciMax: p.ci };
  }
}
function nextOptions(r: RunState): NextOptions {
  const ways = parkedWays(r);
  if (!ways.includes("resume")) return "close";
  if (r.parkCause === "stopped") return ways.includes("replan") ? "goOnFull" : "goOnLight";
  return r.parkCause && DEPLOY_STOPS.includes(r.parkCause) ? "deploy" : ways.includes("replan") ? "full" : "light";
}
export function failureCode(r: RunState, p: Policy = POLICY): FailureCode | null {
  if (!r.parkCause) return null;
  return { cause: r.parkCause, causedBy: causedBy(r), attempts: attemptsCode(r, p), by: waitingOn(r) ?? "Approver", escalated: r.escalated, full: r.triage?.path === "full", options: nextOptions(r) };
}
function attemptsText(a: AttemptsCode, by: Role): string {
  const left = (used: number, max: number) => (used >= max ? "none left" : `${max - used} left`);
  switch (a.kind) {
    case "ci": return `CI ran ${a.used} of ${a.max} times; ${left(a.used, a.max)}. ${a.total} CI runs on this run in all.`;
    case "qa": return `Reworks ${a.reworks} of ${a.rework}, replans ${a.replans} of ${a.replan}; none left.`;
    case "reworkRequest": return `Reworks ${a.reworks} of ${a.rework}; none left.`;
    case "gate": return "A gate refusal stops the run at once; there is no automatic retry.";
    case "budget": return "A budget stop ends the step before the agent is called; nothing is retried until the budget allows it.";
    case "changed": return "A decision that no longer matches git is never applied on its own; a person decides again.";
    case "mergeConflict": return "A clash is never resolved on its own; main stays as it was until a person decides.";
    case "stepCost": return "A step that reaches its cost limit stops at once; there is no automatic retry.";
    case "stopped": return "Nothing failed, so no limit was used: the run goes on where it stopped.";
    case "systemStop": return `No agent works on this run until the ${by === "Owner" ? "Product Owner" : "project Admin"} resumes it.`;
    case "closeOnly": return "No agent works on this run. It can only be closed.";
    case "timeout": return "Escalated to the project Admin after one SLA, parked after the second.";
    case "deploy": return "A deploy step is never retried on its own; the project Admin runs it again once the cause is fixed.";
    case "default": return `Reworks ${a.reworks} of ${a.rework} (${left(a.reworks, a.rework)}); CI ${a.ci} of ${a.ciMax}.`;
    case "noLimits": return `Reworks ${a.reworks}, failed CI rounds ${a.ci}; no limit on either.`;
  }
}
/** What a stop means for the app: before the merge nothing changed; at a deploy step the change is in main already. */
export type ImpactCode = "notMerged" | "notReleased" | "rollbackUnfinished";
export function impactCode(cause: ParkCause): ImpactCode {
  return cause === "rollbackFailed" ? "rollbackUnfinished" : DEPLOY_STOPS.includes(cause) ? "notReleased" : "notMerged";
}
const IMPACT_TEXT: Record<ImpactCode, string> = {
  notMerged: "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
  notReleased: "The change is in main. Production is not touched, and nothing is released until a person decides.",
  rollbackUnfinished: "Production may still run the new version. Check it now; nothing else happens until a person decides.",
};
const NEXT_OPTIONS: Record<NextOptions, string> = {
  close: "close the run", deploy: "run the deploy step again, or close the run",
  full: "resume with the limits reset, replan, or close the run", light: "resume with the limits reset, or close the run",
  goOnFull: "let it go on where it stopped, replan, or close the run", goOnLight: "let it go on where it stopped, or close the run",
};
export function failureCard(r: RunState, why: string, p: Policy = POLICY): FailureCard | null {
  const c = failureCode(r, p);
  if (!c) return null;
  const gate = c.cause === "gate" ? [...r.log].reverse().find((e) => e.title === "Gate failed")?.text : undefined;
  const who = c.by === "Owner" ? "An Owner" : c.by === "Admin" ? "The project Admin" : "An Approver";
  const options = NEXT_OPTIONS[c.options];
  return {
    what: WHAT[c.cause],
    cause: gate ? `${why} ${gate}` : TIMEOUTS.includes(c.cause) ? `Decision not made in time. ${why}` : why,
    causedBy: c.causedBy,
    impact: IMPACT_TEXT[impactCode(c.cause)],
    attempts: attemptsText(c.attempts, c.by),
    next: `${who} decides${c.escalated ? " (or, once escalated, the project Admin)" : ""}: ${options}.`,
  };
}
// ---- a run that writes the product's plan (PRD 19.2): PRD, references, design, guide; one approval; into main as documents

/** Who does each piece. QA judges inside the design's rounds, so its turn is no stage of its own. */
export const PIECE_AGENT: Record<ProductPiece, Agent> = { prd: "Planner", prdCode: "Planner", references: "Designer", read: "Designer", design: "Designer", style: "Designer", fix: "Designer", look: "QA", guide: "Architect" };
export const pieceAgent = (p: ProductPiece): Agent => PIECE_AGENT[p];
/** The engine's own sentence on a "QA verdict" event when the QA Engineer left no note: a restatement, not QA's words. */
export const QA_VERDICT_TEXT = {
  PASS: "Every acceptance criterion is shown met, with evidence.",
  INCONCLUSIVE: "Not enough evidence to decide. Never counted as PASS.",
  FAIL: "At least one acceptance criterion is not met.",
  /** On a run without limits, where the agents complete what is missing themselves (`STANDSTILL`). */
  TECHNICAL: "QA could not judge the change: something technical is in the way.",
  BLOCKED: (by: BlockedBy) => `QA cannot go on without a person (blocked by: ${by}).`,
} as const;
/** Whether a "QA verdict" event's text (the cost sentence cut) is the engine's own sentence, not the QA Engineer's note. */
export const isQaVerdictText = (text: string) =>
  ([QA_VERDICT_TEXT.PASS, QA_VERDICT_TEXT.INCONCLUSIVE, QA_VERDICT_TEXT.FAIL, QA_VERDICT_TEXT.TECHNICAL] as readonly string[]).includes(text) || /^QA cannot go on without a person \(blocked by: [A-Za-z]+\)\.$/.test(text);
export const SYSTEM_STOPS: readonly ParkCause[] = ["repoMissing", "liveOff", "killSwitch", "projectNotLive", "stepFailed"];

// ---------------------------------------------------------------- transitions: people (null = refused)

/** The log's sentence keeps this much of a reason; a longer one also stays whole on the run (`noted`). */
export const LOG_REASON_MAX = 160;
export const why = (reason: string) => reason.trim().slice(0, LOG_REASON_MAX);
/** `gate` "path": written with the move to the full path. */
export interface DecisionNote { gate: Decision | "path"; person: string; at: number; text: string }
/**
 * The decisions people made on this run that direct the agent of `kind`, oldest first, each with its title and the reason
 * as `said` wrote it ("" when none was given):
 * - `requirements` (Business Analyst): a move to the full path;
 * - `plan` (System Analyst): a G1 change request, a move to the full path, a manual replan, a G2 rework request;
 * - `review` (Solution Architect): a G1 change request, a move to the full path, a manual replan;
 * - `build` (whoever works on or checks the change after G1: UI/UX Designer, Software Engineer, Security Engineer, QA): a G2 rework request;
 * - all but the first: why a person sent a stopped run on, when they said so (it may be the answer the work stopped for).
 * A later decision never hides an earlier one (a rework request, then a replan: the System Analyst gets both). Whatever came
 * before the last G1 approval is left out: the plan the person approved there already answers it.
 */
export type DirectionKind = "requirements" | "plan" | "review" | "build";

export const ENDED: readonly Stage[] = ["merged", "live", "rolledBack", "rejected", "killed"];
export const ENDED_STAGES = ENDED;
/** Nothing more happens on its own: an ended stage with no step pending (a live run being rolled back has not ended). */
export const isEnded = (r: RunState): boolean => ENDED.includes(r.stage) && !r.applying;
/** A person acts on a parked run (FR-UI-09): resume with fresh limits, replan (full path), or close. Totals and the log keep every attempt. */
export type ParkedWay = "replan" | "resume" | "close";
/**
 * The ways on from a parked run, the card's and the decision's alike: replan only on the full path and never for a deploy
 * step (its change is already in main); a project that is not live only closes, since a resume would park again.
 */
export function parkedWays(r: RunState): readonly ParkedWay[] {
  if (r.parkCause === "projectNotLive") return ["close"];
  if (r.product) return ["resume", "close"]; // asking for another plan is the approval's own "change"
  const deploy = (r.parkCause && DEPLOY_STOPS.includes(r.parkCause)) || (r.from != null && DEPLOY_STAGES.includes(r.from));
  return !deploy && r.triage?.path === "full" ? ["replan", "resume", "close"] : ["resume", "close"];
}

// ---------------------------------------------------------------- deploy, G3 and rollback (kontrak G3)

/** The merge commit this run deploys: the version on its last "Merged" event (written only for a run that deploys). */
export const deploySha = (r: RunState): string | null => [...r.log].reverse().find((e) => e.title === "Merged")?.version ?? null;
/** The last word on this run's release: given, turned back before it began, or asked for again. */
export const lastRelease = (r: RunState): LogEv | undefined => r.log.findLast((e) => e.title === "G3 released" || e.title === "Release not started" || e.title === "Release asked again");
/** Why the release a person gave did not start, for the G3 card; null when none was turned back. */
export const releaseHold = (r: RunState): LogEv | null => { const e = lastRelease(r); return r.stage === "g3" && e?.title === "Release not started" ? e : null; };

export const usd = (n: number) => `$${n.toFixed(2)}`;
export const COST_UNKNOWN = "Its cost is unknown, so the run's cost is shown as a lower bound.";
