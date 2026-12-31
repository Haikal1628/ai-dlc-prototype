import { effortOnTry, readAgentSettings, SETTINGS_UNREADABLE, type AgentSettings } from "./model";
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

import { healthText, readinessOk, readinessText, releaseBlockText, validHealth, validReadiness, validReleaseBlock, type Health, type Readiness, type ReleaseBlock } from "./deploy";
import type { BoundPlanSummary, PlanField, PlanSummary } from "./plan-summary";
import type { BoundPlanCheck, PlanCheck } from "./plan-check";
import { EVIDENCE_CRITERIA_MAX, type Evidence, type QaCriterion } from "./evidence";
import { findingList, type Finding } from "./findings";
import type { ProductFrom, ProductPiece, ProductQuestion, ProductProposal, ProductRun } from "./product";
import type { SecurityFixes } from "./security-check";
import { STAGES, type Stage } from "./stages";
import { TRIAGE_RULES } from "./triage-rules";
import { triage } from "./triage";
import { chosenKind, kindAfter, kindAnswered, type BuildWith } from "./build-with";
import { CI_GREEN, CI_UNTRIED, missingText, untriedOf, UNTRIED_KIND, type Untried } from "./untried";
import { mayWriteCode, noProjectFile, topFile } from "./writable";
export { STAGES, type Stage };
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
function settingsAsked(x: AgentSettings | undefined): { agentSettings?: AgentSettings } {
  if (!x || !Object.keys(x).length) return {};
  const agentSettings = readAgentSettings(x);
  if (!agentSettings) throw new Error(SETTINGS_UNREADABLE);
  return { agentSettings };
}
export function newRun(i: { id: number; title: string; text: string; requester: string; at: number; models?: Models; policy?: Policy; roles?: readonly ConditionalAgent[]; area?: string; designFirst?: boolean; product?: ProductFrom; fixes?: SecurityFixes; agentSettings?: AgentSettings; buildWith?: BuildWith }): RunState {
  return {
    ...(i.fixes ? { fixes: i.fixes } : {}),
    ...(i.product ? { product: { from: i.product, answers: [] } } : {}),
    ...(i.area && i.area !== WHOLE_APP_AREA ? { areaId: i.area } : {}),
    ...(i.designFirst ? { designFirst: true as const } : {}),
    ...settingsAsked(i.agentSettings),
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

const enabled = (r: RunState, a: ConditionalAgent) => !!r.roles?.includes(a);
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
function baseRoster(r: RunState, path: Path): RosterEntry[] {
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
function rostered<R extends RunState>(r: R, list: RosterEntry[], at: number, title: string): R {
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
const firstOn = (r: RunState, list: readonly Agent[]): Agent | null => list.find((a) => assigned(r, a)) ?? null;
/** Whether this run's screens are designed before G1: a new app's, with a UI/UX Designer on it. */
export const designsFirst = (r: RunState): boolean => r.designFirst === true && assigned(r, "Designer");
const withTurn = <R extends RunState>(r: R, turn: Agent | null): R => (turn ? { ...r, turn } : r);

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

const ev = (actor: Actor, title: string, text: string, at: number, extra: Partial<LogEv> = {}): LogEv => ({ actor, title, text, at, ...extra });
const GATES: readonly Stage[] = ["g1", "needsInput", "verified"];
/** Entering a stage; a gate starts unescalated, and G2 starts with no approvals. */
/** Waits that keep the agent whose turn it was: the run goes back to the same agent after an answer or a resume. */
const HOLDS: readonly Stage[] = ["needsInput", "parked"];
/** The re-check after a sync (CI, QA, the Verified PR): leaving it any other way (rework, replan, park, end) drops the sync. */
const RECHECK: readonly Stage[] = ["ci", "qa", "verified"];
/** Here the version is made anew: what was said of the one before no longer holds. */
const REMADE: readonly Stage[] = ["planning", "building", "ci"];
const enter = <R extends RunState>(r: R, stage: Stage, at: number, ...log: LogEv[]): R => ({
  ...r, stage, at, log: [...r.log, ...priced(r, log)], ...(GATES.includes(stage) && r.stage !== stage ? { escalated: false } : {}),
  // A G2 approval stands only for code checked with the latest main and not changed since (PRD section 7).
  ...(r.synced && !RECHECK.includes(stage) ? { synced: null } : {}),
  ...(r.again && !RECHECK.includes(stage) ? { again: undefined } : {}),
  ...(r.untried && REMADE.includes(stage) ? { untried: undefined } : {}),
  ...(r.turn && stage !== r.stage && !HOLDS.includes(stage) && !HOLDS.includes(r.stage) ? { turn: null } : {}),
});
const add = <R extends RunState>(r: R, ...log: LogEv[]): R => ({ ...r, log: [...r.log, ...priced(r, log)] });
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
function park<R extends RunState>(r: R, cause: ParkCause, at: number, why: string, escalated = r.escalated, p: Policy = POLICY): R {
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
const usd = (n: number) => `$${n.toFixed(2)}`;
const only = <R extends RunState>(r: R, s: Stage): boolean => r.stage === s;

/** The Orchestrator took the request snapshot. */
export function intakeDone<R extends RunState>(r: R, at: number): R {
  if (!only(r, "intake")) return r;
  return enter(r, "triage", at, ev("Orchestrator", "Request snapshot taken", "Title and description saved as request.md. Triage by the written rubric starts.", at, r.area ? { area: r.area } : {}));
}
/** A product plan is documents only: nothing of it runs. */
const PRODUCT_TRIAGE: Triage = { path: "full", risk: "Low", rule: TRIAGE_RULES.product };
const productRoster = (r: RunState): RosterEntry[] => (["Planner", "Architect", "Designer", "Builder", "Security", "QA"] as const).map((agent) => {
  const on = agent !== "Builder" && agent !== "Security" && !(agent === "QA" && r.product!.from === "code");
  return { agent, assigned: on, reason: on ? "productPlan" : "documentsOnly" };
});
/** Triage by the rubric: the full path goes to the Planner, the light path to the Builder. */
export function triaged<R extends RunState>(r: R, at: number): R {
  if (!only(r, "triage")) return r;
  if (r.product) {
    const doc = enter({ ...r, triage: PRODUCT_TRIAGE }, "planning", at, ev("Orchestrator", "Triage: full path, risk Low", `${PRODUCT_TRIAGE.rule} Next: the product's PRD.`, at));
    return rostered(doc, productRoster(r), at, "Agents for this run");
  }
  const t = triage(r.title, r.text);
  const roles = { ...r, triage: t };
  const ba = t.path === "full" && enabled(roles, "BusinessAnalyst");
  const nr = enter(roles, t.path === "full" ? "planning" : "building", at, ev("Orchestrator", `Triage: ${t.path} path, risk ${t.risk}`,
    `${t.rule} ${t.path === "full" ? "Next: System Analyst, then G1." : "System Analyst and G1 are skipped. Next: Software Engineer."}`, at));
  return withTurn(rostered(nr, baseRoster(nr, t.path), at, "Agents for this run"), ba ? "BusinessAnalyst" : null);
}
/** An agent needs a person: the run waits (needs input) and goes back to the same step once an Owner answers (§5.4). */
export function askQuestion<R extends RunState>(r: R, by: Agent, q: Question, at: number, m?: Meter): R {
  if (!only(r, "planning") && !only(r, "building")) return r;
  const asked = withSuggestion(q);
  // The suggestion goes into the log too (review C2), so the events, not only the record, say what the AI suggested.
  const hint = asked.suggested !== undefined ? ` AI suggests "${asked.options[asked.suggested]}": ${asked.suggestedWhy}` : "";
  return enter({ ...r, question: asked, resume: r.stage }, "needsInput", at,
    ev(by, "Blocking question for the Owner", `"${q.text}" The run waits until an Owner answers.${hint}`, at, m ? { cost: m.cost, ms: m.ms } : {}));
}
/** The Planner finished: the Goal Baseline waits for G1, or after a replan the Builder starts again. */
export function planReady<R extends RunState>(r: R, at: number, m: Meter, defaults: string[] = []): R {
  if (!only(r, "planning")) return r;
  if (r.replanning) {
    return enter({ ...r, replanning: false }, "building", at, ev("Planner", "Replan ready",
      `New plan and tasks after the reworks ran out. Goal Baseline and locked tests unchanged. Cost ${usd(m.cost)}.`, at, { ...m }));
  }
  const done = [
    ev("Planner", "Goal Baseline, spec and acceptance tests ready", `One-page Goal Baseline, spec delta, plan, tasks and acceptance tests. Cost ${usd(m.cost)}.`, at, { ...m }),
    ...defaults.map((d) => ev("Planner", "Non-blocking question answered by default", d, at)),
  ];
  // The Solution Architect reviews the plan before G1 (PRD §4.5.2); a G1 "change" goes through it again.
  if (assigned(r, "Architect")) return add({ ...r, turn: "Architect" }, ...done);
  return planned(r, at, ...done);
}
/** How often a plan goes back by itself for where it puts files, before a person is asked. */
const PLAN_BACKS = 2;
/** The plan puts new files where the project's code structure has no place for them (PRD 19.4 S-3): it is written again before anyone reads it. */
export function planMisplaced<R extends RunState>(r: R, reason: string, at: number, m: Meter, by: "Planner" | "Architect" = "Planner"): R {
  if (!only(r, "planning")) return r;
  const since = r.log.slice(r.log.findLastIndex((e) => e.person || e.title === "Run parked") + 1);
  if (since.filter((e) => e.title === "Plan sent back").length >= PLAN_BACKS) return gateFailed(r, reason, at, m, by);
  return add(r, ev(by, "Change refused", "The agent's change was undone by the gate.", at, { cost: m.cost, ms: m.ms }), ev("Orchestrator", "Plan sent back", reason, at));
}
// ---- a run that writes the product's plan (PRD 19.2): PRD, references, design, guide; one approval; into main as documents

/** Who does each piece. QA judges inside the design's rounds, so its turn is no stage of its own. */
const PIECE_AGENT: Record<ProductPiece, Agent> = { prd: "Planner", prdCode: "Planner", references: "Designer", read: "Designer", design: "Designer", style: "Designer", fix: "Designer", look: "QA", guide: "Architect" };
export const pieceAgent = (p: ProductPiece): Agent => PIECE_AGENT[p];
const PIECE_DONE: Record<ProductPiece, [string, string] | null> = {
  prd: ["Product PRD ready", "What the product is, its first version and the requests that build it."],
  prdCode: ["Product PRD ready", "What the app does now, read from its code: facts with their file, guesses apart."],
  references: null, // said with what was seen on the pictures
  read: ["References looked up", "Pages of similar products were pictured and looked at, to learn from and never to copy."],
  design: ["Product design ready", "The look of the whole product and its most important screens, as pages that open."],
  style: ["Look of the app written down", "The app's colours, type and parts as they are now, so new work matches them."],
  look: ["Product design judged", "Scored from pictures of the pages, on a desktop and a phone."],
  fix: ["Product design improved", "What scored too low was worked on again."],
  guide: ["Technical guide ready", "How the product is built, and which requests may be built at the same time."],
};
/** A piece of the product plan began: shown while it works, not logged. */
export function productDoing<R extends RunState>(r: R, piece: ProductPiece, round: number): R {
  return r.product && only(r, "planning") ? { ...r, product: { ...r.product, doing: { piece, round } } } : r;
}
/** A piece came back: its cost at once on the log, so a worker that dies later hides none of it. `m` null: nobody knows what it cost. */
export function productPiece<R extends RunState>(r: R, piece: ProductPiece, at: number, m: Meter | null): R {
  if (!r.product || !only(r, "planning")) return r;
  const { doing: _, ...product } = r.product, said = PIECE_DONE[piece] ?? ["References looked up", "The internet was searched for similar products."];
  return add({ ...r, product, ...(m ? {} : { costLowerBound: true }) }, ev(PIECE_AGENT[piece], said[0]!, m ? `${said[1]} Cost ${usd(m.cost)}.` : said[1]!, at, m ? { ...m } : {}));
}
/** Blocking questions of the PRD, asked one after another; the work goes on once the last one is answered. */
export function productAsks<R extends RunState>(r: R, questions: readonly ProductQuestion[], at: number): R {
  const [first, ...rest] = questions;
  if (!r.product || !first || !only(r, "planning")) return r;
  return askQuestion({ ...r, product: { ...r.product, asks: rest } }, "Planner", { text: first.text, options: first.options, blocking: true, ...(first.suggested === undefined ? {} : { suggested: first.suggested, suggestedWhy: first.suggestedWhy }) }, at);
}
/** The plan is written: one person approves it whole. `version`: product.json's, which names every document by its sha256. */
export function productReady<R extends RunState>(r: R, result: ProductProposal, version: string, at: number): R {
  if (!r.product || !only(r, "planning")) return r;
  const { doing: _, ...product } = r.product;
  return enter({ ...r, product: { ...product, result }, baselineVersion: version }, "g1", at, ev("Orchestrator", "Waiting for G1", "A person reads the product plan and decides. Nothing is built before that.", at));
}
/** What a person said of a plan they read, for the next version. */
const withWish = <R extends RunState>(r: R, wish: string): R =>
  r.product && wish.trim() ? { ...r, product: { ...r.product, answers: [...r.product.answers, { question: "What should change in the plan?", answer: wish.trim() }] } } : r;

/** The plan is written and reviewed: G1 is asked, or the UI/UX Designer designs it first. */
const planned = <R extends RunState>(r: R, at: number, ...done: LogEv[]): R => (designsFirst(r) ? add({ ...r, turn: "Designer" }, ...done) : enter(r, "g1", at, ...done, WAITING_G1(at)));
const WAITING_G1 = (at: number) => ev("Orchestrator", "Waiting for G1", "An Owner reads the Goal Baseline and decides.", at);
/** The Business Analyst wrote requirements.md (PRD §4.5.1): the System Analyst plans from it next. */
export function requirementsReady<R extends RunState>(r: R, at: number, m: Meter): R {
  if (!only(r, "planning") || turnOf(r) !== "BusinessAnalyst") return r;
  return add({ ...r, turn: "Planner" }, ev("BusinessAnalyst", "Business requirements ready",
    `requirements.md: business needs and draft acceptance criteria, in plain words. Cost ${usd(m.cost)}.`, at, { ...m }));
}
/** The Solution Architect's review is ready: a recommendation for the Owner at G1, an opinion and never evidence. */
export function reviewReady<R extends RunState>(r: R, at: number, m: Meter): R {
  if (!only(r, "planning") || turnOf(r) !== "Architect") return r;
  return planned(r, at, ev("Architect", "Architecture review ready",
    `architecture-review.md: a recommendation for the Product Owner, shown at G1 as an opinion, not as evidence. Cost ${usd(m.cost)}.`, at, { ...m }));
}
/**
 * The UI/UX Designer's design.md is ready: the QA Automation Engineer (when on the run) or the Software Engineer is next.
 * Before G1 the plan is asked now, with its design; its drawing in Figma is made from this commit while it waits.
 */
export function designReady<R extends RunState>(r: R, at: number, m: Meter): R {
  if (turnOf(r) !== "Designer") return r;
  if (r.stage === "planning") {
    return enter({ ...r, designRound: (r.designRound ?? 0) + 1 }, "g1", at, ev("Designer", "Screen design ready",
      `design.md: the app's look, its screens and their states, decided with the plan. Cost ${usd(m.cost)}.`, at, { ...m }), WAITING_G1(at));
  }
  if (!only(r, "building")) return r;
  return add({ ...r, turn: assigned(r, "TestAutomation") ? "TestAutomation" : "Builder" }, ev("Designer", "Screen design ready",
    `design.md: screens and states from the project's existing components. Cost ${usd(m.cost)}.`, at, { ...m }));
}
/** The QA Automation Engineer's tests are ready; the Orchestrator locks them before the Software Engineer starts. */
export function testsReady<R extends RunState>(r: R, at: number, m: Meter): R {
  if (!only(r, "building") || turnOf(r) !== "TestAutomation") return r;
  return add({ ...r, turn: "Builder" }, ev("TestAutomation", "Automated tests ready",
    `Edge and failure cases the acceptance test leaves out, if any, in the test folder only; locked before the Software Engineer starts. Cost ${usd(m.cost)}.`, at, { ...m }));
}
/** The Builder pushed its change: CI runs next. A retry runs at high effort (cascade, §7). */
/**
 * The Software Engineer finished; `fields`: the kinds of work it changed (pesanan C3), on its event for the 3D desk. `effort`: the
 * one it worked at; one an Admin chose is on the event itself, not in the title.
 */
export function buildReady<R extends RunState>(r: R, at: number, m: Meter, fields: readonly PlanField[] = [], effort?: string): R {
  if (!only(r, "building")) return r;
  const high = r.ci > 0 || r.reworks > 0 || r.replans > 0 || !!r.open?.length;
  return enter(r, "ci", at, ev("Builder", high ? (effort && effort !== "high" ? "Fix pushed" : "Fix pushed (effort high)") : effort && effort !== "medium" ? "Code and self-tests pushed" : "Code and self-tests pushed (effort medium)",
    `One branch, one pull request. Locked tests untouched. Cost ${usd(m.cost)}.`, at, { ...m, ...(fields.length ? { fields: [...fields] } : {}) }));
}
const ciRounds = (r: RunState, p: Policy): string => `Failed CI rounds this run: ${p.noLimits ? r.ci : `${r.ci} of ${p.ci}`}.`;
/**
 * CI finished. A failure retries until the CI limit, then parks; with no limits it always retries. `untried`: nothing failed, but the
 * app itself could not be built or tried here. Asked for by a person and still so, the run goes back to where it stood: QA read this
 * very version before, and would only read it again.
 */
export function ciResult<R extends RunState>(r: R, pass: boolean, at: number, ms: number, p: Policy = POLICY, untried?: Untried): R {
  if (!only(r, "ci")) return r;
  if (pass && untried) {
    const u = untriedOf(untried), lacks = `Nobody has built or tried this ${UNTRIED_KIND[u.kind]} app. Not on this computer: ${missingText(u)}.`;
    if (r.again) {
      const { stage, verdict, sha } = r.again;
      return enter({ ...r, untried: u, again: undefined, verdict, reviewSha: sha }, stage, at, ev("CI", "App still not tried", `${lacks} Nothing changed, and no AI worked on it.`, at, { ms }));
    }
    return withTurn(enter({ ...r, untried: u }, "qa", at, ev("CI", CI_UNTRIED, `What can run here passes. ${lacks} ${ciRounds(r, p)}`, at, { ms })), assigned(r, "Security") ? "Security" : null);
  }
  if (pass) return withTurn(enter(r, "qa", at, ev("CI", CI_GREEN, `Lint, build and tests pass. ${ciRounds(r, p)}`, at, { ms })), assigned(r, "Security") ? "Security" : null);
  const n = r.ci + 1;
  const nr = add({ ...r, ci: n, totals: { ...r.totals, ci: r.totals.ci + 1 } }, ev("CI", `CI failed (${usedOf({ used: n, max: p.noLimits ? null : p.ci })})`, "Lint, build or tests failed on the pull request.", at, { ms }));
  if (!p.noLimits && n >= p.ci) return park(nr, "ciLimit", at, `CI failed ${n} times, the CI limit of ${p.ci} is used up.`, nr.escalated, p);
  return enter(nr, "building", at, ev("Orchestrator", effortOnTry(r.agentSettings?.Builder?.effort ?? "medium", 2) === "high" ? "Retry at high effort" : "The Software Engineer tries again", `CI round ${p.noLimits ? n : `${n} of ${p.ci}`} used. The Software Engineer retries.`, at));
}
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
/**
 * QA's verdict. PASS waits for G2; FAIL reworks, then replans (full path), then parks; INCONCLUSIVE and BLOCKED park at once.
 * With no limits the agents complete missing evidence and look for the root cause themselves (`STANDSTILL`); BLOCKED by the
 * goal, the scope, a locked test or access is a person's all the same.
 */
export function qaResult<R extends RunState>(r: R, v: Verdict, at: number, m: Meter | null, p: Policy = POLICY, blockedBy?: BlockedBy, note?: string, criteria?: QaCriterion[], notChecked?: string[], whatToTry?: string | null): R {
  if (!only(r, "qa")) return r;
  const nr: R = { ...r, verdict: v };
  delete nr.proving; delete nr.unread;
  // The goals ride on every verdict (QA Evaluator view), not only a PASS's Verified PR evidence.
  // No meter: QA's call ended without saying what it cost (`callFailed` said so just before).
  const qa = (text: string) => ev("QA", `QA verdict: ${v}`, `${note ?? text}${m ? ` Cost ${usd(m.cost)}.` : ""}`, at, { ...m, ...(criteria ? { criteria } : {}), ...(notChecked ? { notChecked } : {}), ...(whatToTry ? { whatToTry } : {}) });
  if (v === "PASS") {
    return enter(unstuck(nr), "verified", at, qa(QA_VERDICT_TEXT.PASS),
      ev("Orchestrator", "Verified PR: waiting for G2", "Evidence bundle attached. The requester, a Product Owner or an Admin decides.", at));
  }
  if (p.noLimits && v === "INCONCLUSIVE") return unproven(add(nr, qa(QA_VERDICT_TEXT.INCONCLUSIVE)), at, p, criteria, r.unread);
  if (p.noLimits && v === "BLOCKED" && (blockedBy ?? "technical") === "technical") return unproven(add(nr, qa(QA_VERDICT_TEXT.TECHNICAL)), at, p, criteria, r.unread);
  if (v === "INCONCLUSIVE") return park(add(nr, qa(QA_VERDICT_TEXT.INCONCLUSIVE)), "inconclusive", at, "QA could not decide.", nr.escalated, p);
  if (v === "BLOCKED") {
    const by = blockedBy ?? "technical";
    return park(add({ ...nr, blockedBy: by }, qa(QA_VERDICT_TEXT.BLOCKED(by))), "blocked", at, "QA is blocked. Escalated.", true, p);
  }
  const failed = add(nr, qa(QA_VERDICT_TEXT.FAIL));
  if (p.noLimits && onlyLook(criteria)) {
    const n = (failed.looks ?? 0) + 1;
    // The verdict stays FAIL: the card says QA did not pass it and recommends nothing. Only a person may take it as it is.
    if (n > LOOK_ROUNDS) {
      return enter(failed, "verified", at, ev("Orchestrator", "Verified PR: waiting for G2",
        `${OPEN_POINTS[finishOf(criteria)]} after ${LOOK_ROUNDS} rounds; they are listed for whoever decides. Evidence bundle attached. The requester, a Product Owner or an Admin decides.`, at));
    }
    return enter({ ...failed, looks: n, lookReworks: (failed.lookReworks ?? 0) + 1, reworks: failed.reworks + 1, totals: { ...failed.totals, reworks: failed.totals.reworks + 1 } }, "building", at,
      ev("Orchestrator", `Rework ${failed.reworks + 1}`, `${LEFT_TO_FIX[finishOf(criteria)]} left to fix: round ${n} of ${LOOK_ROUNDS}. The Software Engineer fixes the code from QA's findings.`, at));
  }
  if (p.noLimits) return failedAgain(failed, at, p, criteria);
  return sentBack(failed, at, p, FIX_QA, `QA failed after ${p.rework} reworks${r.triage?.path === "full" ? ` and ${p.replan} replan` : ""}.`);
}
const FIX_QA = "The Software Engineer fixes the code from QA's findings.";
/** Nothing is open any more, or a person directed the run: what was counted against a criterion starts again. */
function unstuck<R extends RunState>(r: R): R {
  const { open: _o, ways: _w, proving: _p, unread: _u, ...rest } = r;
  return (findsCause(r) ? { ...rest, turn: null } : rest) as R;
}
/**
 * Which criterion a finding is about, however QA words it: one of the plan's by its words or its number, a look, or else the
 * request as a whole, so a finding worded anew each time cannot go round without end.
 */
function criterionKey(r: RunState, criterion: string): string {
  const flat = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim(), c = flat(criterion), plan = r.planSummary?.criteria ?? [];
  if (c === flat(LOOK_CHECK) || c === flat(STRUCTURE_CHECK) || c === "screen check") return c;
  const said = Number(/^ac (\d{1,2})\b/.exec(c)?.[1] ?? 0);
  if (said > 0 && (!plan.length || said <= plan.length)) return `AC-${said}`;
  // The longest one in it: "log in with Google" also holds the words of "log in".
  const at = plan.reduce((best, x, i) => (flat(x) !== "" && c.includes(flat(x)) && (best < 0 || flat(x).length > flat(plan[best]!).length) ? i : best), -1);
  return at >= 0 ? `AC-${at + 1}` : "request";
}
/** The criteria of a verdict that are not met, one entry each, by their key; the request as a whole when QA named none. */
function stillOpen(r: RunState, criteria: readonly QaCriterion[] | undefined, look: boolean): { key: string; name: string }[] {
  const out = new Map<string, string>();
  for (const c of criteria ?? []) if (!c.met && (look || !isFinish(c))) { const key = criterionKey(r, c.criterion); if (!out.has(key)) out.set(key, plainName(c.criterion)); }
  return out.size ? [...out].map(([key, name]) => ({ key, name })) : [{ key: "request", name: "the request as a whole" }];
}
/** A criterion in one short line of a sentence: no line break, no quote that would end one, no sentence that ends inside it. */
const plainName = (t: string) => { const s = t.replace(/[\s"]+/g, " ").replace(/[.;\s]+$/, "").replace(/[.!?] (?=\p{Lu})/gu, "; ").trim(); return s.length > 140 ? `${s.slice(0, 137)}...` : s; };
const namesOf = (xs: readonly { name: string }[]) => xs.map((x) => `"${x.name}"`).join(", ");
const counted = (r: RunState, x: { key: string; name: string }): OpenCriterion => r.open?.find((o) => o.key === x.key) ?? { ...x, asked: 0, failed: 0, ways: 0 };
const withOpen = <R extends RunState>(r: R, now: readonly OpenCriterion[]): R => ({ ...r, open: [...(r.open ?? []).filter((o) => !now.some((n) => n.key === o.key)), ...now] });
/** QA could not judge (PRD 19.1 Q-1): the Software Engineer completes the evidence, and nobody is asked. */
function unproven<R extends RunState>(r: R, at: number, p: Policy, criteria: readonly QaCriterion[] | undefined, again?: true): R {
  // No answer at all says nothing about the change: the same change is judged once more, then a person is asked.
  if (r.verdict === "INCONCLUSIVE" && criteria?.length && criteria.every((c) => c.criterion === QA_NO_ANSWER)) {
    if (again) return park(r, "inconclusive", at, "QA gave no usable answer twice in a row.", r.escalated, p);
    return add({ ...r, at, unread: true }, ev("Orchestrator", "QA judges again", "QA gave no usable answer. It judges the same change once more.", at));
  }
  const now = stillOpen(r, criteria, true).map((x) => { const o = counted(r, x); return { ...o, name: x.name, asked: o.asked + 1 }; });
  if (now.some((o) => o.asked > STANDSTILL.asks)) {
    const short = now.filter((o) => o.asked > STANDSTILL.asks), rest = now.filter((o) => o.asked <= STANDSTILL.asks);
    const next = stuck(add(withOpen(r, rest), ev("Orchestrator", "Evidence still not enough", `Asked for ${STANDSTILL.asks} times and still not enough for ${namesOf(short)}. That counts as not met.`, at)), at, p, short);
    // What was asked of the others stands: the same round completes it.
    return rest.length && next.stage === "building" ? { ...next, proving: rest.map((o) => o.name) } : next;
  }
  return enter({ ...withOpen(r, now), proving: now.map((o) => o.name) }, "building", at,
    ev("Orchestrator", "Evidence asked for", `QA could not tell whether this is met: ${namesOf(now)}. The Software Engineer completes the evidence, then QA judges again.`, at));
}
const failedAgain = <R extends RunState>(r: R, at: number, p: Policy, criteria: readonly QaCriterion[] | undefined): R => stuck(r, at, p, stillOpen(r, criteria, false).map((x) => ({ ...counted(r, x), name: x.name })));
/** One more failure of each of `now` (PRD 19.1 Q-2): a fix, or once the same one keeps failing its root cause and another way, or a person. */
function stuck<R extends RunState>(r: R, at: number, p: Policy, now: readonly OpenCriterion[]): R {
  const next = now.map((o) => ({ ...o, asked: 0, failed: o.failed + 1 })), due = next.filter((o) => o.ways > 0 || o.failed >= STANDSTILL.fails), nr = withOpen(r, next);
  if (!due.length) return sentBack(nr, at, p, FIX_QA, "");
  const spent = due.filter((o) => o.ways >= STANDSTILL.ways);
  if (spent.length) {
    const tried = (nr.ways ?? []).filter((w) => w.for.some((k) => spent.some((o) => o.key === k))).map((w, n) => ` Way ${n + 1}: ${w.way ? `"${w.way}"` : "another way, not described"}.`).join("");
    return park(nr, "qaLimit", at, `Still not met after ${STANDSTILL.ways} other ways: ${namesOf(spent)}.${tried}`, nr.escalated, p);
  }
  const turned = { ...withOpen(nr, due.map((o) => ({ ...o, ways: o.ways + 1 }))), ways: [...(nr.ways ?? []), { for: due.map((o) => o.key) }] };
  const failed = `Not met ${Math.max(...due.map((o) => o.failed))} times: ${namesOf(due)}.`;
  if (!enabled(r, "Architect")) return enter(turned, "building", at, ev("Orchestrator", "Another way asked for", `${failed} The Software Engineer tries another way.`, at));
  return withTurn(enter(turned, "building", at, ev("Orchestrator", "Root cause asked for", `${failed} The Solution Architect looks for the root cause, then the Software Engineer tries another way.`, at)), "Architect");
}
/** The Solution Architect's answer to that: the cause and the other way, as root-cause.md says them. Null: it did not say them in the form asked. */
export function rootCauseReady<R extends RunState>(r: R, at: number, m: Meter, found: { cause: string; way: string } | null): R {
  if (!findsCause(r)) return r;
  const last = r.ways?.at(-1), said = found && { cause: plainName(found.cause), way: plainName(found.way) };
  return add({ ...r, turn: null, ...(last && said ? { ways: [...r.ways!.slice(0, -1), { ...last, ...said }] } : {}) }, ev("Architect", "Root cause found",
    `${said ? `Cause: "${said.cause}". Another way: "${said.way}".` : "root-cause.md: why it keeps failing and another way."} Cost ${usd(m.cost)}.`, at, { ...m }));
}
/** A finding on how the result looks or how its code is laid out, not on what it does. */
const isFinish = (c: QaCriterion): boolean => [LOOK_CHECK, STRUCTURE_CHECK].includes(c.criterion.trim());
const finishOf = (criteria?: readonly QaCriterion[]): "look" | "structure" | "both" => {
  const open = new Set(criteria?.filter((c) => !c.met).map((c) => c.criterion.trim()));
  return !open.has(STRUCTURE_CHECK) ? "look" : open.has(LOOK_CHECK) ? "both" : "structure";
};
const LEFT_TO_FIX = { look: "Only the look is", structure: "Only the structure of the code is", both: "Only the look and the structure of the code are" } as const;
const OPEN_POINTS = { look: "The look still has open points", structure: "The structure of the code still has open points", both: "The look and the structure of the code still have open points" } as const;
const ONLY_IN = { look: "the look", structure: "the structure of the code", both: "the look and the structure of the code" } as const;
/** QA found nothing wrong but the look or the code's structure. A list at its cap may hide a goal that is not met: then it is not only that. */
const onlyLook = (criteria?: readonly QaCriterion[]): boolean => {
  const open = criteria?.filter((c) => !c.met) ?? [];
  return open.length > 0 && criteria!.length < EVIDENCE_CRITERIA_MAX && open.every(isFinish);
};
/** At G2 with only its look not passed, after every round for it was used: a person may approve it as it is. */
export const lookLeftOpen = (r: RunState): boolean => r.stage === "verified" && r.verdict === "FAIL" && (r.looks ?? 0) >= LOOK_ROUNDS;
/** Work sent back to the Software Engineer (a QA FAIL, or Security findings Medium and up): rework, then replan (full path), then park. With no limits: a rework each time, and on the full path a new plan whenever one plan's work came back `p.rework` times. */
function sentBack<R extends RunState>(failed: R, at: number, p: Policy, rework: string, parked: string): R {
  const full = failed.triage?.path === "full", max = (n: number) => (p.noLimits ? null : n);
  const again = p.noLimits ? !full || failed.reworks - (failed.lookReworks ?? 0) - failed.replans * p.rework < p.rework : failed.reworks < p.rework;
  if (again) {
    const n = failed.reworks + 1;
    return enter({ ...failed, reworks: n, totals: { ...failed.totals, reworks: failed.totals.reworks + 1 } }, "building", at,
      ev("Orchestrator", `Rework ${usedOf({ used: n, max: max(p.rework) })}`, rework, at));
  }
  if (full && (p.noLimits || failed.replans < p.replan)) {
    const n = failed.replans + 1;
    // A replan rewrites plan and tasks only. A change to the Goal Baseline or a locked acceptance test is never a
    // replan: it needs the Owner at G1, and a locked test changes only through a parked run (design review 2026-12-16).
    return enter({ ...failed, replans: n, replanning: true, totals: { ...failed.totals, replans: failed.totals.replans + 1 } }, "planning", at,
      ev("Orchestrator", `Replan ${usedOf({ used: n, max: max(p.replan) })}`, `${p.noLimits ? "The work kept coming back on this plan." : "Reworks used up."} The System Analyst rewrites the plan and tasks.`, at));
  }
  return park(failed, "qaLimit", at, parked, failed.escalated, p);
}
/**
 * The Security Engineer's review (PRD §4.5.2), after green CI and before QA: findings Medium and up go back to the Software
 * Engineer and count as a rework, like a QA FAIL; Low findings are notes for G2 and QA goes on. Never an approval.
 */
/** `list`: the findings in words (PRD 0.62), carried on the event redacted and capped so See the work can show them. */
export function securityResult<R extends RunState>(r: R, counts: Record<Severity, number>, at: number, m: Meter, p: Policy = POLICY, list?: readonly Finding[]): R {
  if (!only(r, "qa") || turnOf(r) !== "Security") return r;
  const c = { Low: counts.Low, Medium: counts.Medium, High: counts.High, Critical: counts.Critical };
  const returned = c.Medium + c.High + c.Critical > 0;
  const found = SEVERITIES.map((s) => `${c[s]} ${s}`).join(", ");
  const e = ev("Security", returned ? "Security review: work sent back" : "Security review: no blocking finding",
    `Findings: ${found}. ${returned ? "Medium and up go back to the Software Engineer and count as a rework." : c.Low ? "Low findings are notes for G2." : "Nothing to fix."} Cost ${usd(m.cost)}.`,
    at, { ...m, security: { counts: c, returned }, ...(list ? { findings: findingList(list) } : {}) });
  if (!returned) return add({ ...r, turn: "QA" }, e);
  return sentBack(add(r, e), at, p, "The Software Engineer fixes the code from the Security Engineer's findings.",
    `The Security Engineer's findings were still open after ${p.rework} reworks${r.triage?.path === "full" ? ` and ${p.replan} replan` : ""}.`);
}
/** A gate waited past its SLA: G1 parks, G2 is escalated and stays open. Never an approval. */
export function gateTimeout<R extends RunState>(r: R, at: number): R {
  const name: Partial<Record<Stage, [string, ParkCause, string]>> = {
    g1: ["G1", "g1Timeout", "G1 waited past its time. A run never goes on by itself."],
    needsInput: ["The question", "questionTimeout", "The question waited past its time for an answer. A run never guesses."],
    verified: ["G2", "g2Timeout", "G2 waited past its time. The pull request stays open; it is never approved by itself."],
  };
  const g = name[r.stage];
  if (!g) return r;
  if (!r.escalated) return add({ ...r, escalated: true }, ev("Orchestrator", `${g[0]} escalated`, `${g[0]} waited past its time; the project Admin may now decide too. It is never approved by itself.`, at));
  return park(r, g[1], at, g[2]);
}

/**
 * A step that was applied to git but whose record was never saved (the store went away in between): the Orchestrator undid
 * the unrecorded commits and runs the step again. The lost call's cost stays on the run (TR-05, TR-06): never hidden.
 */
export function stepRetried<R extends RunState>(r: R, at: number, lost: number, commits: number): R {
  return add(r, ev("Orchestrator", "Step retried",
    `A step was applied to git but its record was not saved. ${commits} unrecorded commit${commits === 1 ? " was" : "s were"} undone and the step runs again. Both attempts count in the run's cost (${usd(lost)} lost).`, at, { cost: lost }));
}

export const setAsideText = (s: SetAside) => s.files.map((f) => `${f.path} (${f.lines} lines)`).join(", ");
const MOVABLE: readonly Stage[] = ["building", "ci", "qa", "verified"];
/**
 * The Orchestrator moves a light run to the full path (layer 2): the Builder's change is set aside (its cost stays on the
 * run), the Planner writes a Goal Baseline, then G1. Counters are not reset; the log keeps both attempts.
 */
export function rerouteToFull<R extends RunState>(r: R, reason: string, at: number, m?: Meter, highRisk = /high-risk/.test(reason), setAside?: SetAside): R {
  const risk: Risk = highRisk ? "High" : r.triage?.risk === "High" ? "High" : "Medium";
  const t: Triage = { path: "full", risk, rule: `Rerouted after the Software Engineer: ${reason}` };
  return toFull(enter(add({ ...r, triage: t }, ...(m ? [{ ...ev("Builder", "Change set aside", `The light-path change is set aside; the work restarts on the full path.${setAside ? ` Changed: ${setAsideText(setAside)}.` : ""}`, at, { cost: m.cost, ms: m.ms }), ...(setAside ? { setAside } : {}) }] : [])),
    "planning", at, ev("Orchestrator", "Rerouted to the full path", `${reason} Next: the System Analyst writes a Goal Baseline, then G1. Counters are kept.${r.triage ? ` Triage was: ${r.triage.rule}` : ""}`, at)), at);
}
/** On the full path now: the list is written again and the Business Analyst (when enabled) goes first. */
const toFull = <R extends RunState>(r: R, at: number): R => {
  const nr = rostered(unstuck(r), baseRoster(r, "full"), at, "Agents for this run changed");
  return withTurn(nr, firstOn(nr, ["BusinessAnalyst"]));
};
/** Why `v` may not move this run to `to`, or null. A run only moves up: the Owner may move a light run to full, nobody down. */
export function pathChangeProblem(v: Viewer, r: RunState, to: Path): string | null {
  if (to === "light") return "A plan that was asked for first can't be skipped again.";
  if (r.triage?.path === "full") return "This request already gets a plan first.";
  if (v.role !== "Owner") return `Only an Owner may move a run to the full path. You act as ${v.role}.`;
  if (!MOVABLE.includes(r.stage)) return "A plan can be asked for while the request is built, checked or waiting for final approval.";
  return null;
}
/** An Owner moves a light run to the full path: Planner, then G1. Approvals so far and the counters stay as they were. */
export function upgradeToFull<R extends RunState>(r: R, v: Viewer, reason: string, at: number): R | null {
  if (pathChangeProblem(v, r, "full")) return null;
  const t: Triage = { path: "full", risk: r.triage?.risk === "High" ? "High" : "Medium", rule: `${r.triage?.rule ?? ""} Moved to the full path by ${v.person}.`.trim() };
  return toFull(enter({ ...noted(rechosen(r, reason), "path", v, reason, at), triage: t }, "planning", at, human(v, "Moved to the full path", `The System Analyst writes a Goal Baseline, then G1.${said(reason)}`, at)), at);
}

const COST_UNKNOWN = "Its cost is unknown, so the run's cost is shown as a lower bound.";
/**
 * An agent's call, or the plan check's (`agent` null), that ended without an answer the run can use: it failed, or ran past
 * its time. What it cost counts all the same, on an event before the outcome's own; null: it ended without saying, so the
 * run's cost becomes a lower bound.
 */
export function callFailed<R extends RunState>(r: R, at: number, agent: Agent | null, attempt: number, m: Meter | null): R {
  if (!m) {
    const who = agent ? `${ACTOR_NAMES[agent].en}, attempt ${attempt},` : "The plan check";
    return add({ ...r, costLowerBound: true }, ev("Orchestrator", "Step interrupted, cost unknown", `${who} ended without saying what it cost. ${COST_UNKNOWN}`, at));
  }
  // Nothing spent (it could not sign in, for one): nothing to tell.
  return m.cost > 0 ? add(r, ev(agent ?? "Orchestrator", "Step ended without an answer", `It cost ${usd(m.cost)}, which counts for this run all the same.`, at, { cost: m.cost, ms: m.ms })) : r;
}
/**
 * An agent step saved as started and never saved as finished, with nothing of it in git: its cost is unknown, so the run's
 * cost becomes a lower bound (design ruling E5.2b). The step runs again.
 */
export function stepInterrupted<R extends RunState>(r: R, at: number, agent: Agent, attempt: number): R {
  return add({ ...r, costLowerBound: true }, ev("Orchestrator", "Step interrupted, cost unknown",
    `${ACTOR_NAMES[agent].en}, attempt ${attempt}, started but its result was never recorded. Nothing of it reached git. ${COST_UNKNOWN} The step runs again.`, at));
}
/**
 * A person stopped the work while an agent, or the plan check (`agent` null), was at it: the call was cut off with nothing of
 * it kept. What it cost until then is as unknown as after a crash. The run stays where it was, so the step is still due.
 */
export function stepCutOff<R extends RunState>(r: R, at: number, agent: Agent | null, attempt = 1): R {
  const who = agent ? `${ACTOR_NAMES[agent].en}, attempt ${attempt},` : "The plan check";
  return add({ ...r, costLowerBound: true }, ev("Orchestrator", "Step interrupted, cost unknown",
    `${who} was cut off because a person stopped the work. Nothing of it was kept. ${COST_UNKNOWN} The step runs again once the run goes on.`, at));
}

/**
 * A deterministic backstop for G1 (design review 2026-12-16): the Orchestrator found existing locked tests named in the
 * Planner's artifacts or default answers. Only a person may retire a locked test, so the Owner sees it before deciding.
 */
export function lockedTestsNamed<R extends RunState>(r: R, files: string[], at: number): R {
  // Or while the Solution Architect still reviews the plan before G1 (PRD §4.5.2), or a new app's Designer works before it:
  // the Owner sees it at G1 all the same.
  if ((!only(r, "g1") && !(only(r, "planning") && (r.turn === "Architect" || r.turn === "Designer"))) || !files.length) return r;
  return add(r, ev("Orchestrator", "Locked tests named in the plan",
    `The plan mentions existing locked tests: ${files.join(", ")}. No agent may change them; only a person can retire one.`, at));
}

const WORKING: readonly Stage[] = ["planning", "building", "ci", "qa"];
const AGENT_AT: Record<string, Agent> = { planning: "Planner", building: "Builder", ci: "Builder", qa: "QA" };
/** The deterministic gate refused an agent's change: the run parks with the gate's reason, nothing is applied (fail closed). */
/** `by` and `m`: the agent whose change was refused and what its call cost; the cost counts though nothing was applied. */
/**
 * PRD 0.64 (decision 20 revised): the run's cost passed its cap. A warning only, logged once per run; the run goes on and
 * the turn, time and CI / rework / replan limits still bound it. "Budget limit reached" parks remain only in old logs.
 */
export function costOverCap<R extends RunState>(r: R, capUsd: number, at: number): R {
  const cost = runCost(r);
  if (cost <= capUsd || r.log.some((e) => e.title === "Over the cost cap")) return r;
  return add(r, ev("Orchestrator", "Over the cost cap", `This run cost $${cost.toFixed(2)}, over its $${capUsd.toFixed(2)} cap. It goes on; the cap only warns.`, at));
}
export const SYSTEM_STOPS: readonly ParkCause[] = ["repoMissing", "liveOff", "killSwitch", "projectNotLive", "stepFailed"];
const STOP_TITLE: Record<SystemStop, string> = { repoMissing: "Repository not found", liveOff: "Live mode not available", killSwitch: "Kill switch is on", projectNotLive: "Project not live", stepFailed: "Step could not be finished" };
/**
 * The worker cannot move this run on (design ruling on WB 5, principle 11): the run parks with the system cause, for the
 * project Admin, from wherever it was (a gate included); resume goes back there. A parked or ended run is left as it is.
 */
export function systemStop<R extends RunState>(r: R, cause: SystemStop, reason: string, at: number, projectOnly = false): R {
  if (r.stage === "parked") return r;
  // A deploy step under way is never cut off half done by a switch (a release, a rollback, a stop, a test server
  // starting). One that cannot run at all has failed, as when its own command fails: the version before goes back or a
  // person decides, and the run never stays at a step nobody can move. One only waiting for its readiness check stops
  // before anything starts, and its resume checks again (decideParked).
  const waiting = r.applying?.kind === "staging" && !r.applying.ready;
  if (isDeployEffect(r.applying) && !waiting) return cause === "stepFailed" || cause === "repoMissing" ? deployCommandFailed(r, reason, at) : r;
  if (ENDED.includes(r.stage)) return r;
  const { projectStop: _was, ...rest } = r;
  const base = { ...rest, ...(waiting ? { applying: null } : {}), ...(projectOnly && cause === "killSwitch" ? { projectStop: true as const } : {}) } as R;
  return park(add(base, ev("Orchestrator", STOP_TITLE[cause], reason, at)), cause, at, reason);
}
export function gateFailed<R extends RunState>(r: R, reason: string, at: number, m?: Meter, by?: Agent): R {
  if (!WORKING.includes(r.stage)) return r;
  const spent = m ? [ev(by ?? turnOf(r) ?? AGENT_AT[r.stage] ?? "Builder", "Change refused", "The agent's change was undone by the gate.", at, { cost: m.cost, ms: m.ms })] : [];
  return park(add(r, ...spent, ev("Orchestrator", "Gate failed", reason, at)), "gate", at, "The gate refused the change.");
}
// ---------------------------------------------------------------- areas (engine contract 0.79 section 3)

/** The run's area as `main` held it at run start. Only the area the request named, and only once. */
export function areaResolved<R extends RunState>(r: R, area: Area): R {
  if (r.area || r.areaId !== area.id) return r;
  return { ...r, area: { id: area.id, name: area.name, paths: [...area.paths] } };
}
/** The request names an area the project's settings no longer hold: the run is refused before it starts (section 3.2). */
export function areaMissing<R extends RunState>(r: R, at: number): R {
  if (!r.areaId || r.area || ENDED.includes(r.stage)) return r;
  return enter({ ...r, closed: true, applying: null }, "rejected", at, ev("Orchestrator", "Area not found", `The area ${r.areaId} is not in this project's settings.`, at));
}
/** The Software Engineer's change also writes shared code (section 3.3): allowed, and said once with the files. */
/**
 * The run's test server answered or not (kontrak-agent-0.79 section 5): "Test server ready at <address>" or "Test server is
 * not healthy". Never a park: the G2 card shows it, and the requester decides with it or without it.
 */
export function previewChecked<R extends RunState>(r: R, url: string | null, healthy: boolean, why: string | null, at: number, account?: string): R {
  // No address: the settings could not be read, so no server started; the log says why and the card shows nothing.
  if (url === null) return add(r, ev("Orchestrator", "Test server is not healthy", `${why ? (/[.!?…]$/.test(why) ? why : `${why}.`) : "Its settings could not be read."} No test server started; the final approval does not wait for it.`, at));
  const preview: RunPreview = { url, healthy, ...(account ? { account } : {}) }, origin = new URL(url).origin;
  const e = healthy
    ? ev("Orchestrator", "Test server ready", `Test server ready at ${origin}. Try this change there before the final approval; it stops once the decision is made.`, at, { preview })
    : ev("Orchestrator", "Test server is not healthy", `${why ?? "Its health check did not pass."} The final approval does not wait for it: the requester decides.`, at, { preview });
  return add({ ...r, preview }, e);
}
/** The run left G2 and its test server was stopped; `stopped` false: its process would not stop, and the log says so. */
/** The titles of a run's own test server events, to tell whether one was tried since the run last came back to G2. */
export const PREVIEW_TITLES: readonly string[] = ["Test server ready", "Test server is not healthy", "Test server of this run did not stop", "Test server not started"];
/**
 * Main has no test server settings and this run's commit has some: the engine runs only main's settings (the owner's), so the
 * request gets none until it is merged. Said once; never a park.
 */
export function previewDeferred<R extends RunState>(r: R, at: number): R {
  return add(r, ev("Orchestrator", "Test server not started", "Main has no test server settings, so this run has no test server. Settings in this request take effect once it is merged; the final approval does not wait for one.", at));
}
export function previewStopped<R extends RunState>(r: R, stopped: boolean, at: number): R {
  if (!r.preview) return r;
  const out = { ...r, preview: null };
  return stopped ? out : add(out, ev("Orchestrator", "Test server of this run did not stop", "Its process did not stop. It runs on this computer only: stop it by hand.", at));
}

/** At most this many runs and files per run in a clash warning; the rest are counted in its text. */
export const CLASH_MAX_RUNS = 10;
export const CLASH_MAX_FILES = 20;
/**
 * A path as a plan writes one: letters of any language, and in a folder's or a file's name the brackets a web framework
 * routes by (`app/(shop)/[id]/page.tsx`), only in pairs, so the ones around a path stay out of it.
 */
const PATH_TOKEN = /(?<![\p{L}\p{M}\p{N}_/.:@-])(?:\.\/)?([\p{L}\p{N}_-][\p{L}\p{M}\p{N}_.-]*(?:\/(?:[\p{L}\p{M}\p{N}_.@-]|\([\p{L}\p{M}\p{N}_.-]+\)|\[{1,2}[\p{L}\p{M}\p{N}_.-]+\]{1,2})+)+)/gu;
/**
 * The repository files a plan names (its Goal Baseline and tasks.md; kontrak-agent-0.79 section 3.4 asks it to list them):
 * paths with a folder and a file extension, once each, in the order named. The run's own folder (.aidlc/) and folders are
 * left out, and so is anything that is part of an address.
 */
export function plannedFiles(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(PATH_TOKEN)) {
    // A note right after the name ("src/a.ts(new)") is none of it.
    const f = m[1]!.replace(/(\.[A-Za-z0-9]+)(?:\([^/]*\)|\[[^/]*\])$/, "$1").replace(/\.+$/, "");
    if (f.startsWith(".aidlc/") || !/\/[^/]*[\p{L}\p{M}\p{N}_\])-]\.[A-Za-z0-9]+$/u.test(f) || out.includes(f)) continue;
    out.push(f);
  }
  return out;
}
/**
 * The files the plan's task list changes that no area and no shared folder holds, where the Software Engineer may write at
 * all. Read from the tasks alone: they say what will be changed, the other documents may name a file to leave alone.
 * A file at the root has no folder to know it by, so only the ones the settings name and the usual ones (`topFile`) count.
 */
export function looseFiles(tasks: string, cfg: { builderPaths: readonly string[]; lockedPaths: readonly string[]; sharedPaths: readonly string[]; areas: readonly Area[] }): string[] {
  const under = (f: string, dirs: readonly string[]) => dirs.some((d) => f === d || f.startsWith(d.endsWith("/") ? d : `${d}/`));
  const words = new Set(tasks.split(/[\s`'"(),;:\[\]]+/).map((w) => w.replace(/^\.\//, "").replace(/\.+$/, "")));
  const root = [...words].filter((w) => !w.includes("/") && (cfg.builderPaths.includes(w) || topFile(w)));
  const held = [...cfg.areas.flatMap((a) => a.paths), ...cfg.sharedPaths, ...cfg.lockedPaths];
  return [...new Set([...root, ...plannedFiles(tasks)])].filter((f) => mayWriteCode(f, cfg) && !under(f, held) && (!noProjectFile(f) || under(f, cfg.builderPaths)));
}
/**
 * The early clash warning (kontrak-agent-0.79 section 4, pesanan B3): when the plan reaches G1, each other active run of
 * the project that plans or already changed a file this plan names. One event; nothing is blocked: the requester decides,
 * and the merge (section 2) still catches a real conflict.
 */
export function clashWarning<R extends RunState>(r: R, clashes: readonly Clash[], at: number): R {
  const found = clashes.filter((c) => c.files.length);
  if (!found.length) return r;
  const kept = found.slice(0, CLASH_MAX_RUNS).map((c) => ({ run: c.run, files: c.files.slice(0, CLASH_MAX_FILES) }));
  const line = (c: Clash) => {
    const more = c.files.length - CLASH_MAX_FILES;
    return `Run #${c.run} also changes ${c.files.slice(0, CLASH_MAX_FILES).join(", ")}${more > 0 ? ` and ${more} more` : ""}.`;
  };
  const extra = found.length - CLASH_MAX_RUNS;
  const text = `${found.slice(0, CLASH_MAX_RUNS).map(line).join(" ")}${extra > 0 ? ` ${extra} more runs share files too.` : ""} Nothing is blocked: you decide, and the merge still checks for a real conflict.`;
  return add(r, ev("Orchestrator", "Same files as another run", text, at, { clash: kept }));
}
/**
 * The tasks of the plan now at G1 change files in other areas than the request's own (PRD 1.10, Q53): `files` come from
 * tasks.md alone, the other documents may name a file to leave alone. Kept on the run and said once per
 * plan; a rewritten plan that stays inside the area clears it. A run for the whole app has no other areas.
 *
 * `loose`: files the plan's tasks change that no area holds (package.json at the root). The gate would refuse them, so a person
 * approved a plan that could not pass (first real web run, 23 Dec 2026): each is named like another area, by its path, and
 * the approval covers that file alone.
 */
export function planAlsoChanges<R extends RunState>(r: R, files: readonly string[], areas: readonly Area[], at: number, loose: readonly string[] = []): R {
  if (!r.area || r.stage !== "g1") return r;
  const under = (f: string, dirs: readonly string[]) => dirs.some((d) => f === d || f.startsWith(d.endsWith("/") ? d : `${d}/`));
  const also = areas.filter((a) => a.id !== r.area!.id && files.some((f) => under(f, a.paths) && !under(f, r.area!.paths)))
    .map((a) => ({ id: a.id, name: a.name, paths: [...a.paths] }));
  for (const f of loose) if (!under(f, r.area.paths)) also.push({ id: `file:${f}`, name: f, paths: [f] });
  if (!also.length) return r.alsoAreas?.length ? { ...r, alsoAreas: [] } : r;
  return add({ ...r, alsoAreas: also }, ev("Orchestrator", "Plan changes another part", `This plan also changes ${also.map((a) => a.name).join(", ")}. Once it is approved, this request works like one for the whole app: after the requests at work now.`, at));
}
/**
 * Other areas the plan at G1 names a file of while no task changes one: the run may not write there. Either the plan says to
 * leave them alone, or a task was forgotten and the work would be refused after the approval; only a person can tell, so the
 * G1 card says it. After `planAlsoChanges`, for the same plan. `files`: every file the plan's documents name.
 */
export function planOnlyNames<R extends RunState>(r: R, files: readonly string[], areas: readonly Area[]): R {
  if (!r.area || r.stage !== "g1") return r;
  const under = (f: string, dirs: readonly string[]) => dirs.some((d) => f === d || f.startsWith(d.endsWith("/") ? d : `${d}/`));
  const names = areas.filter((a) => a.id !== r.area!.id && !r.alsoAreas?.some((x) => x.id === a.id) && files.some((f) => under(f, a.paths) && !under(f, r.area!.paths))).map((a) => a.name);
  return names.length || r.namedAreas?.length ? { ...r, namedAreas: names } : r;
}
export function sharedTouched<R extends RunState>(r: R, files: readonly string[], at: number): R {
  if (!files.length) return r;
  return add(r, ev("Orchestrator", "Touches shared code", `This change also writes shared code: ${files.join(", ")}.`, at));
}
/**
 * The gate refused a change that wrote into another area (section 3.3): the work goes back to the Software Engineer and
 * counts as a rework, then a replan on the full path, then the run parks, as after a QA FAIL. This one stops also with no
 * limits: the agent may not write there, so trying forever costs money and changes nothing; only a person can widen the area.
 */
export function areaRefused<R extends RunState>(r: R, reason: string, at: number, m: Meter, p: Policy = POLICY): R {
  if (!only(r, "building")) return r;
  const noted = add(r, ev("Builder", "Change refused", "The agent's change was undone by the gate.", at, { cost: m.cost, ms: m.ms }), ev("Orchestrator", "Change outside the area", reason, at));
  const full = r.triage?.path === "full";
  if (p.noLimits) {
    const tries = noted.log.slice(noted.log.findLastIndex((e) => e.title === "Run parked") + 1).filter((e) => e.title === "Change outside the area").length;
    const max = (full ? 2 : 1) * (POLICY.rework + 1);
    if (tries >= max) return park(noted, "qaLimit", at, `The change was still outside the request's area after ${full ? max - 2 : max - 1} reworks${full ? " and 1 replan" : ""}.`, noted.escalated, p);
  }
  return sentBack(noted, at, p, "The Software Engineer keeps the change inside the area this request is for.",
    `The change was still outside the request's area after ${p.rework} reworks${full ? ` and ${p.replan} replan` : ""}.`);
}

/**
 * An agent's step reached its own dollar limit (PRD 0.98 section 7, keputusan 20; pesanan A4): the run parks, with what the
 * step cost on its event. A guard per step, not the run's cost cap: that one only warns and the run goes on (PRD 0.64,
 * `costOverCap`). A person tries the step again, asks for a new plan or closes the run, as after a gate refusal.
 */
export function stepCostStopped<R extends RunState>(r: R, at: number, m: Meter, by: Agent, limitUsd: number): R {
  if (!WORKING.includes(r.stage)) return r;
  const spent = ev(by, "Step stopped at its cost limit", `This step reached its cost limit of ${usd(limitUsd)}. It cost ${usd(m.cost)}.`, at, { cost: m.cost, ms: m.ms });
  return park(add(r, spent), "stepCostLimit", at, "This step reached its cost limit.");
}

// ---------------------------------------------------------------- transitions: people (null = refused)

/** The log's sentence keeps this much of a reason; a longer one also stays whole on the run (`noted`). */
const LOG_REASON_MAX = 160;
const why = (reason: string) => reason.trim().slice(0, LOG_REASON_MAX);
/** `gate` "path": written with the move to the full path. */
export interface DecisionNote { gate: Decision | "path"; person: string; at: number; text: string }
export const withNote = <R extends RunState>(r: R, n: DecisionNote): R =>
  n.text.trim() ? { ...r, notes: [...(r.notes ?? []), { ...n, text: n.text.trim() }] } : r;
const noted = <R extends RunState>(r: R, gate: DecisionNote["gate"], v: Viewer, reason: string, at: number): R =>
  reason.trim().length > LOG_REASON_MAX ? withNote(r, { gate, person: v.person, at, text: reason }) : r;
/** What a new app is built with follows what a person writes with a decision that has its plan written again. */
const rechosen = <R extends RunState>(r: R, reason: string): R => {
  const k = kindAfter(chosenKind(r) ?? undefined, reason);
  return k === null ? { ...r, buildWith: undefined, buildOpen: true } : k && k !== r.buildWith ? { ...r, buildWith: k } : r;
};
const said = (reason: string) => (why(reason) ? ` Reason: "${why(reason)}".` : " No reason given.");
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
const DIRECTS: Record<DirectionKind, RegExp> = {
  requirements: /^Moved to the full path$/,
  plan: /^(G1: changes requested|Moved to the full path|Manual replan|Run resumed|G2: rework requested.*)$/,
  review: /^(G1: changes requested|Moved to the full path|Manual replan|Run resumed)$/,
  build: /^(Run resumed$|G2: rework requested)/,
};
export function directions(r: RunState, kind: DirectionKind): { title: string; reason: string }[] {
  const approved = r.log.findLastIndex((e) => e.person && e.title === "G1 approved");
  return r.log
    .filter((e, n) => n > approved && e.person && DIRECTS[kind].test(e.title))
    // Greedy: a reason may hold `".` itself; what follows the reason (the escalation note) never does.
    .map((e) => ({ title: e.title, reason: /Reason: "([\s\S]*)"\./.exec(e.text)?.[1] ?? "" }))
    .filter((d) => d.reason || d.title !== "Run resumed");
}
const human = (v: Viewer, title: string, text: string, at: number): LogEv => ({ actor: v.role, person: v.person, title, text, at });
/** An Admin deciding an escalated gate: the log says so and names the pool that should have decided (design ruling, E5.1). */
const POOL: Record<"g1" | "g2" | "answer", string> = { g1: "the Owners", answer: "the Owners", g2: "the Approvers" };
const decided = (v: Viewer, r: RunState, gate: "g1" | "g2" | "answer", title: string, text: string, at: number): LogEv =>
  v.role === "Admin" && r.escalated
    ? { ...human(v, title, `${text} Decided through escalation by the project Admin; the decision belonged to ${POOL[gate]}.`, at), viaEscalation: true }
    : human(v, title, text, at);

/** `answer`: one of the options the AI offered, or the person's own words (the question card has a field for them). */
export function answerQuestion<R extends RunState>(r: R, v: Viewer, words: string, at: number): R | null {
  const answer = words.trim();
  if (blockReason(v, r, "answer") || !r.question || !answer || !r.resume) return null;
  // The sentence brings its own full stop.
  const { asks, ...product } = r.product ?? { from: "idea" as const, answers: [] };
  const built = kindAnswered(r.question, answer);
  const next = { ...(r.product ? { product: { ...product, answers: [...product.answers, { question: r.question.text, answer }] } } : {}), ...(built ? { buildWith: built } : {}) };
  const a = decided(v, r, "answer", "Question answered", `"${r.question.text}" Answer: ${answer.replace(/\.$/, "")}.`, at);
  if (asks?.length) return productAsks(enter({ ...r, ...next, question: { ...r.question, answer }, resume: null }, r.resume, at, a), asks, at);
  return enter({ ...r, ...next, question: { ...r.question, answer }, resume: null }, r.resume, at, r.resume === "building" ? { ...a, directed: true } : a);
}
/**
 * `version`: the Goal Baseline version the person read; refused when it is no longer the current one. `design`: the version
 * of the design drawn in Figma that is approved with the plan, for the log.
 */
export function decideG1<R extends RunState>(r: R, v: Viewer, d: "approve" | "change" | "reject", reason: string, at: number, version?: string, design?: string): R | null {
  if (decisionProblem(v, r, "g1", d, reason, version)) return null;
  const at1 = r.baselineVersion ? { version: r.baselineVersion } : {};
  if (r.product && d === "approve") {
    return enter({ ...noted(r, "g1", v, reason, at), applying: { kind: "merge", sha: null, by: v.person } }, "g1", at, { ...decided(v, r, "g1", "G1 approved", `The product plan is agreed; its documents go into the project next.${said(reason)}`, at), ...at1 });
  }
  if (r.product && d === "change") return withWish(enter(noted(rechosen(r, reason), "g1", v, reason, at), "planning", at, { ...decided(v, r, "g1", "G1: changes requested", `The product plan is written again with this; its approval is asked again.${said(reason)}`, at), ...at1 }), reason);
  if (d === "approve") {
    const lock: Effect = { kind: "lock", version: r.baselineVersion, by: v.person };
    // After G1 the UI/UX Designer and the QA Automation Engineer, when on the run, work before the Software Engineer (PRD §4.5.2).
    return withTurn(enter({ ...noted(r, "g1", v, reason, at), ...(r.buildDefault && !r.buildWith ? { buildWith: r.buildDefault } : {}), applying: lock }, "building", at, { ...decided(v, r, "g1", "G1 approved", `Goal Baseline${design ? ` and design v${design}` : ""} agreed; the acceptance tests are locked next.${said(reason)}`, at), ...at1 }),
      firstOn(r, designsFirst(r) && r.designRound ? ["TestAutomation"] : ["Designer", "TestAutomation"]));
  }
  if (d === "change") return enter(noted(rechosen(r, reason), "g1", v, reason, at), "planning", at, { ...decided(v, r, "g1", "G1: changes requested", `The System Analyst revises the Goal Baseline${designsFirst(r) ? ", then the UI/UX Designer the design" : ""}; G1 is asked again.${said(reason)}`, at), ...at1 });
  return enter({ ...r, from: r.stage }, "rejected", at, { ...decided(v, r, "g1", "G1 rejected", `Every agent stops.${said(reason)}`, at), ...at1 });
}
/**
 * `sha`: the commit the person read; refused when the change moved on. One Approver's approval merges, whatever the risk
 * (owner's ruling, 2026-12-17: one person approves); one rejection ends the run.
 */
export function decideG2<R extends RunState>(r: R, v: Viewer, d: "approve" | "rework" | "reject", reason: string, at: number, p: Policy = POLICY, sha?: string, untriedRead = false): R | null {
  if (decisionProblem(v, r, "g2", d, reason, sha, p, untriedRead)) return null;
  const on = r.reviewSha ? { version: r.reviewSha } : {};
  if (d === "approve") {
    if (r.verdict !== "PASS" && !lookLeftOpen(r)) return null;
    const merge: Effect = { kind: "merge", sha: r.reviewSha, by: v.person, ...(r.untried ? { untried: true } : {}) };
    const knows = r.untried ? ` Approved knowing that nobody has built or tried the app. Not on this computer: ${missingText(r.untried)}.` : "";
    return add({ ...r, applying: merge, ...(r.synced ? { synced: null } : {}), ...(r.again ? { again: undefined } : {}) }, { ...decided(v, r, "g2", "G2 approved", `Evidence bundle read.${knows} The merge is applied next.${said(reason)}`, at), ...on });
  }
  if (d === "rework") {
    const asked = { ...decided(v, r, "g2", "G2: rework requested", `The Approver asked for another rework.${said(reason)}`, at), ...on, directed: true };
    const kept = unstuck(noted(r, "g2", v, reason, at));
    if (!p.noLimits && r.reworks >= p.rework) return park(add(kept, asked), "reworkRequestLimit", at, `The Approver's rework request hit the rework limit of ${p.rework}.`, r.escalated, p);
    const n = r.reworks + 1;
    // A person asked again: the look gets its rounds back.
    return enter({ ...kept, reworks: n, ...(kept.looks ? { looks: 0 } : {}), verdict: null, totals: { ...r.totals, reworks: r.totals.reworks + 1 } }, "building", at,
      { ...decided(v, r, "g2", `G2: rework requested (${usedOf({ used: n, max: p.noLimits ? null : p.rework })})`, `The Software Engineer fixes the code.${said(reason)}`, at), ...on, directed: true });
  }
  return enter({ ...r, from: r.stage }, "rejected", at, { ...decided(v, r, "g2", "G2 rejected", `Every agent stops.${said(reason)}`, at), ...on });
}

const ENDED: readonly Stage[] = ["merged", "live", "rolledBack", "rejected", "killed"];
export const ENDED_STAGES = ENDED;
/** Nothing more happens on its own: an ended stage with no step pending (a live run being rolled back has not ended). */
export const isEnded = (r: RunState): boolean => ENDED.includes(r.stage) && !r.applying;
/**
 * The kill switch (FR-UI-13): an Admin stops a run that has not ended. A killed run never resumes. A run at the test
 * server has its test server stopped (`stopStaging`); a release under way is never cut off half done, so it is refused.
 */
export function kill<R extends RunState>(r: R, v: Viewer, reason: string, at: number): R | null {
  if (v.role !== "Admin" || ENDED.includes(r.stage) || r.stage === "releasing" || r.applying?.kind === "release" || r.applying?.kind === "rollback") return null;
  const server = atTestServer(r);
  // A killed run applies nothing: a decision's pending git effect is dropped, so `isEnded` holds once the test server is
  // stopped (the engine and the worker read it; before, a killed run could keep a pending merge).
  // Killed while parked: it stays at the stage it was parked at, so the stepper shows where the work stopped.
  return enter({ ...r, applying: null, ...stopServer(r, v), from: r.stage === "parked" ? r.from : r.stage }, "killed", at, human(v, "Kill switch", `Every agent of this run stops.${server ? " The test server is stopped next." : ""}${said(reason)}`, at));
}
/** Where one request may be stopped: an agent or the checks work on it, or it waits for its turn or for an answer to one. */
const STOPPABLE: readonly Stage[] = ["intake", "triage", "planning", "building", "ci", "qa", "needsInput"];
/** Why this request cannot be stopped now, or null. Who may stop it is `viewerCode`'s rule (act "stop"). */
export function stopProblem(r: RunState): string | null {
  if (STOPPABLE.includes(r.stage)) return null;
  if (r.stage === "parked") return "This request is paused already.";
  return isEnded(r) ? "This request has ended." : "This request waits for a decision or is being released, so no AI is stopped here. Decide it on its card.";
}
/**
 * A person stops this one request (PRD 1.34): whoever sent it, a Product Owner or an Admin. The run parks where it is, its
 * limits and an open question kept, and `decideParked` lets it go on from there, plans anew or closes it. `open`: the
 * agent's step this cuts off.
 */
export function stopRun<R extends RunState>(r: R, v: Viewer, reason: string, at: number, open: { agent: Agent; attempt: number } | null = null): R | null {
  if (stopProblem(r) || (v.person !== r.requester && v.role !== "Owner" && v.role !== "Admin")) return null;
  const asked = add({ ...r, stoppedBy: v.person }, human(v, "Request stopped", `The AI stops working on this request.${said(reason)}`, at));
  return park(open ? stepCutOff(asked, at, open.agent, open.attempt) : asked, "stopped", at, `The work was stopped on purpose; nothing failed.${said(reason)}`, false);
}
/** The run may have its test server running: at the test server or G3, or parked from there. */
const atTestServer = (r: RunState): boolean => {
  const where = r.stage === "parked" ? r.from : r.stage;
  return where === "staging" || where === "g3";
};
/** Ending a run that may have a test server running leaves `stopStaging` for the worker, so no test server is left behind. */
const stopServer = (r: RunState, v: Viewer): Partial<RunState> => (atTestServer(r) ? { applying: { kind: "stopStaging", by: v.person } } : {});

/**
 * A human review (PRD §11.1): an Approver labels the change after QA judged it. It is the human label False PASS QA and the
 * AC gap rate are measured against; it changes nothing in the run. `verdictSeq` names the verdict event judged: the event
 * seq in the engine's store, or here, by default, the last verdict's place in the log (`toEvents` numbers it the same way).
 */
export function humanReview<R extends RunState>(r: R, v: Viewer, o: { label: ReviewLabel; blind: boolean; note: string; verdictSeq?: number }, at: number): R | null {
  const last = r.log.findLastIndex((e) => e.title.startsWith("QA verdict: "));
  if (v.role !== "Approver" || last < 0) return null;
  const how = o.blind ? "Blind: QA's verdict was not read first." : "Not blind: QA's verdict was read first.";
  return add(r, { ...human(v, "Human review", `${REVIEW_TEXT[o.label]}. ${how} ${o.note.trim() || "No note."}`, at), review: { label: o.label, blind: o.blind, verdictSeq: o.verdictSeq ?? last + 1 } });
}

// ---------------------------------------------------------------- decisions' git effects (Option A)

const short = (sha: string) => sha.slice(0, 7);
/**
 * The worker applied the pending effect: its own Orchestrator event with the commit. A merge ends the run as merged, or,
 * `deploy` true (the project has deploy settings on main), goes on to the test server with the readiness check first;
 * `deploy` false says the project has none. A rollback ends the run rolled back to `sha`; a stopped test server after a
 * cancel ends it merged. The readiness, test server and release steps report through their own functions below.
 */
/** `nothingBefore`: a rollback of a first release, with no earlier version to put back (production is stopped). */
/** `added`: main had no deploy settings and this request brings them; `fixed`: main's could not be read and this request repairs
 * them. Either way they count from the next run. */
export function effectApplied<R extends RunState>(r: R, e: { kind: Effect["kind"]; sha: string }, at: number, o: { deploy?: boolean; nothingBefore?: boolean; added?: boolean; fixed?: boolean; /** An app for phones, which has no release yet (PRD 19.5). */ phone?: boolean; /** A rebase: the product's rules this run changes were changed in main too, so its plan is written and approved again; `tests`: an old test it retires was. */ planAgain?: boolean | "tests" } = {}): R {
  if (r.applying?.kind !== e.kind || e.kind === "staging" || e.kind === "release") return r;
  const done = { ...r, applying: null, ...(e.kind === "merge" && r.synced ? { synced: null } : {}) };
  if (e.kind === "start") return add(done, ev("Orchestrator", "Run branch created", `aidlc/run-${r.id} from main at ${short(e.sha)}.`, at));
  if (e.kind === "rebase" && o.planAgain) {
    return enter({ ...done, replanning: false, ...(r.turn ? { turn: null } : {}) }, "planning", at, ev("Orchestrator", "Run branch restarted from main",
      o.planAgain === "tests" ? `aidlc/run-${r.id} from main at ${short(e.sha)}. An old test this plan retires was changed there, so the plan is written again and a person approves it.`
        : `aidlc/run-${r.id} from main at ${short(e.sha)}. The product's PRD was changed there in the same place, so the plan is written again and a person approves it.`, at));
  }
  if (e.kind === "rebase") return add(done, ev("Orchestrator", "Run branch restarted from main", `aidlc/run-${r.id} from main at ${short(e.sha)}; the run's own files kept.`, at));
  if (e.kind === "lock") return add(done, ev("Orchestrator", "Acceptance tests locked", `Locked at ${short(e.sha)}.`, at));
  if (e.kind === "rollback") {
    // A project's own rollback command may not name the commit it put back: then the words say so, and no version is kept.
    const back = e.sha ? ev("Orchestrator", "Rolled back", `Rolled back to ${short(e.sha)}.`, at, { version: e.sha })
      : ev("Orchestrator", "Rolled back", o.nothingBefore ? "Rolled back: there was no version before this one, so production is stopped." : "Rolled back to the previous version.", at);
    return enter({ ...done, parkCause: null, from: null }, "rolledBack", at, back);
  }
  if (e.kind === "stopStaging") {
    if (r.stage === "g3") return enter(done, "merged", at, ev("Orchestrator", "Release cancelled", "The code stays in main; the test server is stopped.", at));
    return add(done, ev("Orchestrator", "Test server stopped", "The test server of this run is stopped.", at));
  }
  const merged = ev("Orchestrator", "Merged", `Merged into main as ${short(e.sha)}.`, at);
  // What nobody has tried is never put anywhere. Its version is kept, so that it can be released once it was tried.
  if (r.untried) return enter(done, "merged", at, { ...merged, ...(o.deploy === true && e.sha ? { version: e.sha } : {}) }, ev("Orchestrator", "Not released", "Nobody has built or tried this app, so it is not released. The run ends at the merge.", at));
  if (o.deploy === true) {
    return enter({ ...done, applying: { kind: "staging", ready: false, sha: e.sha || null } }, "staging", at, { ...merged, ...(e.sha ? { version: e.sha } : {}) });
  }
  if (o.deploy === false) return enter(done, "merged", at, merged, ev("Orchestrator", "No deploy set up", o.phone ? "An app for phones is tried in a browser with each request. It has no release yet, so the run ends at the merge." : o.added || o.fixed ? `This request ${o.added ? "adds" : "fixes"} the deploy settings. They apply from the next run, so this run ends at the merge.` : "This project has no deploy set up. The run ends at the merge.", at));
  return enter(done, "merged", at, merged);
}
/**
 * Git no longer matches what was approved: the decision stays in the log, marked not applied, and the run parks for the
 * role that decided ("Changed after the decision", the system's). `baselineVersion`: the Goal Baseline now in git, which
 * G1 is asked on again.
 */
export function effectRefused<R extends RunState>(r: R, what: string, at: number, o: { baselineVersion?: string } = {}): R {
  const a = r.applying;
  if (!a || (a.kind !== "lock" && a.kind !== "merge")) return r;
  const gate = a.kind === "lock" || r.product ? "G1" : "G2";
  const base: R = { ...r, applying: null, ...(o.baselineVersion ? { baselineVersion: o.baselineVersion } : {}) };
  const noted = add(base, ev("Orchestrator", `${gate} approval not applied`, `${a.by} approved ${gate}; git no longer matches it. ${what}`, at));
  return park(noted, "changed", at, `${a.by} approved ${gate}, but ${what.charAt(0).toLowerCase()}${what.slice(1)}`);
}

/**
 * The approved change no longer fits main: another run already merged changes to the same lines (PRD 0.17 section 7). The
 * merge is not made and main stays as it was; the G2 approval lapses (kept in the log, marked not applied) and the run
 * parks for an Approver. Only a pending merge can conflict.
 */
export function mergeConflicted<R extends RunState>(r: R, files: readonly string[], at: number): R {
  const a = r.applying;
  if (a?.kind !== "merge") return r;
  if (r.product) {
    // These two come from the plan itself, so no agent works from what was changed in them.
    const names = files.join(", "), anew = files.filter((f) => /^docs\/product\/(?:requests\.json|references\.md)$/.test(f));
    const kept = add({ ...r, applying: null }, ev("Orchestrator", "G1 approval not applied", `${a.by} approved the product plan; meanwhile ${names} changed in the project. Nothing was merged.`, at));
    return park(withWish(kept, `These documents changed in the project meanwhile: ${names}. They lie there as the project has them now: keep what they say, and make the others fit.`), "mergeConflict", at,
      `${a.by} approved the product plan, but ${names} changed in the project meanwhile.${anew.length ? ` The next version writes ${anew.join(" and ")} anew, without what was changed there by hand.` : ""}`);
  }
  const where = files.length ? files.join(", ") : "files another run changed";
  const noted = add({ ...r, applying: null, ...(r.synced ? { synced: null } : {}) }, ev("Orchestrator", "G2 approval not applied", `${a.by} approved G2; the change clashes with main in ${where}. Nothing was merged.`, at));
  return park(noted, "mergeConflict", at, `${a.by} approved G2, but the change clashes with another run already merged into main, in ${where}.`);
}

/**
 * Sync before merge (PRD section 7, kontrak-agent-0.79 section 2): main moved after the run was checked, and the branch
 * now holds main at `sha` without a clash. The pending merge waits: the automatic checks and QA run again on the combined
 * code (the commit G2 approved is no longer the one to merge). `overlap`: the run's files main changed meanwhile.
 */
export function syncedWithMain<R extends RunState>(r: R, sha: string, overlap: readonly string[], at: number): R {
  const a = r.applying;
  if (a?.kind !== "merge") return r;
  const both = overlap.length ? ` Main also changed ${overlap.join(", ")}, so the final approval is asked again once they pass.` : "";
  return enter({ ...r, applying: null, verdict: null, reviewSha: null, synced: { sha, by: a.by, overlap: [...overlap], ...(a.untried ? { untried: true } : {}) } }, "ci", at,
    ev("Orchestrator", "Synced with main", `This run's branch now holds main at ${short(sha)}: another change reached main after this one was checked. The automatic checks and QA run again on the combined code.${both}`, at, { version: sha }));
}
/**
 * After a sync, once QA passed again on the commit now bound for review (`reviewSha`): with no overlap the G2 approval
 * already given stands and the merge is applied; with an overlap, or with points open in the look, the run waits for a new
 * final approval. Anything else as is.
 */
export function mergeAfterSync<R extends RunState>(r: R, at: number): R {
  const s = r.synced;
  if (!s || r.stage !== "verified") return r;
  // The person took the look as it was; what is open on the combined code may be something else.
  if (lookLeftOpen(r)) {
    return add(r, ev("Orchestrator", "Final approval asked again", `On the combined code QA found open points in ${ONLY_IN[finishOf(r.log.findLast((e) => e.criteria)?.criteria)]} only. ${s.by}'s earlier approval was for the change before that, so the final approval is asked again.`, at));
  }
  if (r.verdict !== "PASS") return r;
  // Approved as an app that was tried; on the combined code nobody could.
  if (r.untried && !s.untried) {
    return add(r, ev("Orchestrator", "Final approval asked again", `This time nobody could build or try the app. ${s.by}'s earlier approval was for the change before that, so the final approval is asked again.`, at));
  }
  if (s.overlap.length) {
    return add(r, ev("Orchestrator", "Final approval asked again", `QA passed again on the combined code, but main also changed ${s.overlap.join(", ")}. ${s.by}'s earlier approval was for the change before that, so the final approval is asked again.`, at));
  }
  return add({ ...r, applying: { kind: "merge", sha: r.reviewSha, by: s.by, ...(r.untried ? { untried: true } : {}) } },
    ev("Orchestrator", "Merging after the sync", `The automatic checks and QA passed again on the combined code, and main changed none of this run's files meanwhile: ${s.by}'s final approval stands. The merge is applied next.`, at, r.reviewSha ? { version: r.reviewSha } : {}));
}

/** Why the checks cannot run again on this version, or null: it waits for the final approval or is in main, and nobody has tried it. Who may ask: whoever gives the final approval. */
export function checkAgainProblem(r: RunState): string | null {
  if (r.applying) return APPLYING_PROBLEM;
  if (!r.untried || (r.stage !== "verified" && r.stage !== "merged")) return "This request has no app that is still to be tried.";
  return null;
}
/** The run whose "g2" seat may ask for it: the final approval's, also once it was given. */
export const checkAgainSeat = (r: RunState): RunState => ({ ...r, stage: "verified", applying: null });
/**
 * A person has the checks run again on a version nobody had tried, once the tools are there. QA judges it anew when the app was tried;
 * anything red goes back to the Software Engineer as in any round, also when the version is in main already: the request is then open
 * again, and its repair needs a final approval of its own.
 */
export function checkAgain<R extends RunState>(r: R, v: Viewer, reason: string, at: number): R | null {
  if (checkAgainProblem(r) || blockReason(v, checkAgainSeat(r), "g2")) return null;
  const again = { stage: r.stage as "verified" | "merged", sha: r.reviewSha, verdict: r.verdict };
  return enter({ ...r, ci: 0, verdict: null, escalated: false, again }, "ci", at,
    human(v, "App checked again", `The automatic checks run once more on the same version, to build and try the app.${said(reason)}`, at));
}
/** QA passed what was in main already: nothing is merged a second time. A version that changed meanwhile waits for its approval. */
export function settleAgain<R extends RunState>(r: R, at: number, same: boolean): R {
  if (!r.again || r.stage !== "verified") return r;
  const { stage } = r.again, rest = { ...r, again: undefined };
  if (stage !== "merged") return rest;
  if (!same || r.verdict !== "PASS" || r.untried) return add(rest, ev("Orchestrator", "Final approval asked again", "After the version in main was tried, something is left to decide, so the final approval is asked again.", at));
  return enter(rest, "merged", at, ev("Orchestrator", "App tried", "The version in main was built and tried, and QA passed it. Nothing had to change.", at));
}

/** Where `resume` sends a parked run back to, by what parked it. */
const RESUME: Record<ParkCause, Stage> = { ciLimit: "building", qaLimit: "building", reworkRequestLimit: "building", inconclusive: "qa", blocked: "building", g1Timeout: "g1", gate: "building", questionTimeout: "needsInput", g2Timeout: "verified", budget: "building", changed: "g1", mergeConflict: "building", stepCostLimit: "building", stopped: "building", repoMissing: "building", liveOff: "building", projectNotLive: "building", stepFailed: "building", killSwitch: "building", deployNotReady: "staging", stagingUnhealthy: "staging", rollbackFailed: "live" };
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
/** G1's approval still stands: a person approved the plan and, since then, git matched it and nobody was asked again. */
const planApproved = (r: RunState): boolean =>
  r.log.findLastIndex((e) => e.person && e.title === "G1 approved") > r.log.findLastIndex((e) => /^(Waiting for G1|G1: changes requested|G1 approval not applied)$/.test(e.title));
export function decideParked<R extends RunState>(r: R, v: Viewer, d: ParkedWay, reason: string, at: number): R | null {
  if (!r.parkCause || blockReason(v, r, "parked") || !parkedWays(r).includes(d)) return null;
  if (DEPLOY_STOPS.includes(r.parkCause)) return deployParked(r, v, d, reason, at);
  // Nothing failed on a request a person stopped, so nothing is reset: it goes on as if it had not been stopped.
  if (r.parkCause === "stopped" && d === "resume") {
    return enter({ ...noted(r.from === "planning" && !r.replanning ? rechosen(r, reason) : r, "parked", v, reason, at), parkCause: null, from: null }, r.from!, at, human(v, "Run resumed", `The run goes on where it stopped.${said(reason)}`, at));
  }
  if (d !== "close" && r.from && DEPLOY_STAGES.includes(r.from)) {
    if (d === "replan") return null;
    const again: Partial<RunState> = r.from === "staging" ? { applying: { kind: "staging", ready: false, sha: deploySha(r) } } : {};
    return enter({ ...r, ...again, parkCause: null, from: null, escalated: false }, r.from, at, human(v, "Run resumed", `The run goes on where it stopped.${said(reason)}`, at));
  }
  // A closed run applies nothing: a pending effect (an approved merge that could not run) is only kept, for `reopenRun`.
  if (d === "close") {
    const text = r.from && DEPLOY_STAGES.includes(r.from) ? "Closed without a release. The change stays in main." : "Closed without a merge.";
    return enter({ ...r, closed: true, closedWith: r.applying ?? null, applying: null, ...stopServer(r, v) }, "rejected", at, human(v, "Parked run closed", `${text}${said(reason)}`, at));
  }
  // Stopped by something that says nothing about the criteria (a usage limit, a refused file): what was counted stays, and the
  // Solution Architect, when it was at work, still knows what it looks for.
  const judged = d === "replan" || r.parkCause === "qaLimit" || r.parkCause === "inconclusive" || r.parkCause === "blocked", known = noted(r, "parked", v, reason, at);
  const fresh: R = { ...(judged ? unstuck(known) : known), ci: 0, reworks: 0, ...(r.looks || r.lookReworks ? { looks: 0, lookReworks: 0 } : {}), replans: 0, escalated: false, parkCause: null, blockedBy: null, from: null, verdict: null };
  // After a merge conflict both ways go on from the latest main (PRD 0.17 section 7): the worker restarts the branch first.
  const rebase: Partial<RunState> = r.parkCause === "mergeConflict" ? { applying: { kind: "rebase" }, reviewSha: null } : {};
  if (d === "replan") {
    if (r.triage?.path !== "full") return null;
    // Only an approved plan is rewritten inside what was agreed and goes straight back to the code. One G1 never approved
    // (stopped while it was planned, G1 past its time, an approval git no longer matched) is written like the first: G1 is asked.
    const again: Partial<RunState> = planApproved(r) ? { replanning: true, replans: 1, totals: { ...r.totals, replans: r.totals.replans + 1 } } : { replanning: false };
    // An approved merge that was not applied yet lapses: whoever asks for a new plan does not want this version in the app.
    const lapsed = r.applying?.kind === "merge" ? r.applying : null;
    const notMerged = lapsed ? [ev("Orchestrator", "G2 approval not applied", `${lapsed.by} approved G2; a new plan was asked for before the merge. Nothing was merged.`, at)] : [];
    return enter({ ...(planApproved(r) ? fresh : rechosen(fresh, reason)), ...rebase, ...(lapsed ? { applying: null } : {}), ...(r.turn ? { turn: null } : {}), ...again }, "planning", at, ...notMerged,
      human(v, "Manual replan", `Limits reset by a person. The System Analyst rewrites the plan.${said(reason)}`, at));
  }
  // A change after G2 goes through CI and QA again; a Goal Baseline changed after G1 is decided again at G1.
  const by = r.parkCause === "budget" || r.parkCause === "stepCostLimit" || SYSTEM_STOPS.includes(r.parkCause) ? (r.from ?? RESUME[r.parkCause]) : r.parkCause === "changed" ? (r.product ? "planning" : r.from === "verified" ? "ci" : "g1") : RESUME[r.parkCause];
  // A run stopped while it was planned goes back to planning: code is never written before G1 (a gate refusal of the
  // Planner, Business Analyst or Solution Architect parks with RESUME "building", which would skip G1).
  const back: Stage = (r.from === "planning" || r.product) && by === "building" ? "planning" : by;
  // Back at G2 (a G2 timeout, a system stop while it waited there): QA's verdict on the same commit still stands, or the
  // final approval could never be given.
  const kept: Partial<RunState> = back === "verified" ? { verdict: r.verdict, ...(r.looks ? { looks: r.looks } : {}) } : {};
  return enter({ ...(back === "planning" ? withWish(rechosen(fresh, reason), r.product?.result && r.parkCause !== "changed" ? reason : "") : fresh), ...kept, ...rebase, ...(r.turn && back !== r.from ? { turn: null } : {}) }, back, at, human(v, "Run resumed", `Limits reset by a person.${said(reason)}`, at));
}
/** A closed run as it was just before it was closed: paused, with the same cause, ways on and pending effect. */
export function parkedAgain<R extends RunState>(r: R): R {
  const { closedWith, ...was } = r;
  return { ...was, stage: "parked", closed: false, applying: closedWith ?? null } as R;
}
/**
 * The run whose "parked" seat may reopen it (`viewerCode`): whoever could decide it before it was closed. A stop its sender
 * may undo is theirs only while they closed it too: what a Product Owner or an Admin closed is not the sender's to reopen.
 */
export function reopenSeat(r: RunState): RunState {
  const by = r.log.findLast((e) => e.title === "Parked run closed")?.person;
  return { ...parkedAgain(r), ...(r.parkCause === "stopped" && by ? { stoppedBy: by } : {}) };
}
/** A run closed before its pending effect was kept: whether its branch or its approved tests were still to be made, which going on would skip. */
const missedStep = (r: RunState): boolean => {
  const last = (title: string) => r.log.findLastIndex((e) => e.title === title);
  return r.closedWith === undefined && (last("Run branch created") < 0 || last("G1 approved") > last("Acceptance tests locked"));
};
/** Why this run cannot be reopened, or null (PRD 1.38). Who may is `viewerCode`'s rule for `reopenSeat` (act "parked"). */
export function reopenProblem(r: RunState): string | null {
  if (r.stage !== "rejected" || !r.closed || !r.parkCause) return "This request is not closed, so there is nothing to reopen.";
  if (DEPLOY_STOPS.includes(r.parkCause) || (r.from && DEPLOY_STAGES.includes(r.from))) return "This request's change is in the app's code already, so it can't be reopened. Send a new request for what is still needed.";
  if (!parkedWays(r).includes("resume")) return "This request can't go on in this project, so it can't be reopened. Send it as a new request.";
  return missedStep(r) ? "This request was closed before its first steps were done, so it can't be reopened. Send it as a new request." : null;
}
/**
 * A person opens a closed run again (PRD 1.38): it is paused where it was closed and nothing starts by itself; going on, a
 * new plan or closing it once more is the decision on its card, under the same rules as before.
 */
export function reopenRun<R extends RunState>(r: R, v: Viewer, reason: string, at: number): R | null {
  if (reopenProblem(r)) return null;
  const was = parkedAgain(r);
  if (blockReason(v, was, "parked")) return null;
  return enter({ ...was, reopenedAt: at }, "parked", at, human(v, "Request reopened", `The request is paused again where it was closed. No agent works until a person decides.${said(reason)}`, at));
}
/**
 * A stopped deploy step (kontrak G3 sections 4 and 8): resume runs it again, the readiness check first for the test
 * server, the rollback again for a rollback; the change is in main, so there is no replan and the agents' limits stay.
 * Close ends the run without a release (the code stays in main).
 */
function deployParked<R extends RunState>(r: R, v: Viewer, d: "resume" | "replan" | "close", reason: string, at: number): R | null {
  if (d === "replan") return null;
  const rollback = r.parkCause === "rollbackFailed";
  if (d === "close") {
    return enter({ ...r, closed: true, applying: null, ...stopServer(r, v) }, "rejected", at, human(v, "Parked run closed",
      rollback ? `Closed with the rollback unfinished: check production.${said(reason)}` : `Closed without a release. The change stays in main.${said(reason)}`, at));
  }
  const again: Effect = rollback ? { kind: "rollback", by: v.person } : { kind: "staging", ready: false, sha: deploySha(r) };
  const back: Stage = rollback ? (r.from === "releasing" ? "releasing" : "live") : "staging";
  return enter({ ...r, parkCause: null, from: null, escalated: false, applying: again }, back, at,
    human(v, "Run resumed", `${rollback ? "The rollback runs again." : "The deploy check and the test server run again."}${said(reason)}`, at));
}

// ---------------------------------------------------------------- deploy, G3 and rollback (kontrak G3)

/** The merge commit this run deploys: the version on its last "Merged" event (written only for a run that deploys). */
export const deploySha = (r: RunState): string | null => [...r.log].reverse().find((e) => e.title === "Merged")?.version ?? null;
/** A health report that does not hold together (ok without a 2xx, a test server off 127.0.0.1): never taken as healthy. */
const UNREADABLE = "The health check result could not be read, so it counts as not healthy.";
const WAITING_G3 = (at: number) => ev("Orchestrator", "Waiting for G3", "The requester, a Product Owner or an Admin opens the test server, then releases, holds or cancels. Nothing is released by itself.", at);
/**
 * The readiness check (section 8), before the test server starts: the settings parse and every deploy key named is set.
 * Ready: the test server starts next. Not ready: the run parks for the Admin, the test server is not started and
 * production is not touched.
 */
export function deployReadiness<R extends RunState>(r: R, reported: Readiness, at: number): R {
  if (!only(r, "staging") || r.applying?.kind !== "staging" || r.applying.ready) return r;
  // A report that does not hold together is never taken as ready (fail closed).
  const readiness = validReadiness(reported) ?? { config: false, secrets: [], problem: "The readiness check could not be read" };
  const text = readinessText(readiness);
  const checked = add(r, ev("Orchestrator", "Deploy readiness checked", text, at, { readiness }));
  if (readinessOk(readiness)) return { ...checked, applying: { ...r.applying, ready: true } };
  return park({ ...checked, applying: null }, "deployNotReady", at, `${text} The test server was not started.`);
}
/** The test server's health check: healthy waits for G3; not healthy parks for the Admin (the engine stops what it started). */
export function stagingChecked<R extends RunState>(r: R, reported: Health, at: number): R {
  if (!only(r, "staging") || r.applying?.kind !== "staging" || !r.applying.ready || reported.target !== "staging") return r;
  // A check that does not hold together (ok without a 2xx, an address off 127.0.0.1) counts as not healthy.
  const health = validHealth(reported), sha = r.applying.sha;
  if (!health) return park(add({ ...r, applying: null }, ev("Orchestrator", "Test server not healthy", UNREADABLE, at)), "stagingUnhealthy", at, `${UNREADABLE} Production is not touched.`);
  const e = ev("Orchestrator", health.ok ? "Test server healthy" : "Test server not healthy", healthText(health), at, { health, ...(sha ? { version: sha } : {}) });
  if (health.ok) return enter({ ...r, applying: null }, "g3", at, e, WAITING_G3(at));
  return park(add({ ...r, applying: null }, e), "stagingUnhealthy", at, `${healthText(health)} Production is not touched.`);
}
/**
 * G3 (section 2): release (production next), hold (the run waits, the test server keeps running) or cancel (a reason is
 * required; the test server is stopped and the run ends merged). Never timed out, never released by itself.
 */
export function decideG3<R extends RunState>(r: R, v: Viewer, d: "release" | "hold" | "cancel", reason: string, at: number, p: Policy = POLICY): R | null {
  if (decisionProblem(v, r, "g3", d, reason, undefined, p)) return null;
  if (d === "release") {
    return enter({ ...r, applying: { kind: "release", by: v.person, sha: deploySha(r) } }, "releasing", at,
      human(v, "G3 released", `Test server checked. Production is updated next, then its health is checked.${said(reason)}`, at));
  }
  if (d === "hold") return add(r, human(v, "G3 held", `The release waits; the test server keeps running.${said(reason)}`, at));
  return add({ ...r, applying: { kind: "stopStaging", by: v.person } }, human(v, "G3 cancelled", `Nothing is released. The test server is stopped next; the code stays in main.${said(reason)}`, at));
}
/**
 * What would make the release fail was found before anything in production changed (PRD 19.6 R-1): the run waits at G3 again,
 * its test server still running, and the next "release" is all it takes once the cause is gone.
 */
export function releaseBlocked<R extends RunState>(r: R, reported: ReleaseBlock, at: number): R {
  if (!only(r, "releasing") || r.applying?.kind !== "release") return r;
  const block = validReleaseBlock(reported);
  return enter({ ...r, applying: null }, "g3", at, ev("Orchestrator", "Release not started", releaseBlockText(reported), at, block ? { releaseBlock: block } : {}), WAITING_G3(at));
}
/** The last word on this run's release: given, turned back before it began, or asked for again. */
const lastRelease = (r: RunState): LogEv | undefined => r.log.findLast((e) => e.title === "G3 released" || e.title === "Release not started" || e.title === "Release asked again");
/** Why the release a person gave did not start, for the G3 card; null when none was turned back. */
export const releaseHold = (r: RunState): LogEv | null => { const e = lastRelease(r); return r.stage === "g3" && e?.title === "Release not started" ? e : null; };
/** Whether production is, or is becoming, this run's: a release was given that neither was turned back nor was rolled back. */
export const releaseStands = (r: RunState): boolean => r.stage !== "rolledBack" && lastRelease(r)?.title === "G3 released";
/**
 * Why this run's version cannot be released from the project's page (PRD 19.6 R-3), or null: it is in main, set up to go
 * live, and not live because its release failed, was cancelled or was closed. Which run is offered is the caller's rule.
 */
export function releaseAgainProblem(r: RunState): string | null {
  if (!deploySha(r)) return "This request's change was not set up to go live, so there is nothing to release.";
  if (r.untried) return "Nobody has built or tried this app, so it can't be released.";
  if (!AGAIN_FROM.includes(r.stage)) return "This request's release is not over, so it can't be started again.";
  return r.applying ? APPLYING_PROBLEM : null;
}
const AGAIN_FROM: readonly Stage[] = ["merged", "rolledBack", "rejected", "killed"];
/**
 * The one run of a project whose version may be released again: the one merged last, since main then holds every earlier
 * change too. An app nobody has tried counts only once it was. Null when no version ever reached main with a way to go live.
 */
export function versionInMain<T extends { run: RunState }>(runs: readonly T[]): T | null {
  return runs.reduce<T | null>((best, x) => (mergedAt(x.run) > (best ? mergedAt(best.run) : -1) ? x : best), null);
}
const mergedAt = (r: RunState): number => (deploySha(r) && !r.untried ? r.log.findLast((e) => e.title === "Merged")!.at : -1);
/**
 * The run that was merged after this one and is live or being released, or null. Then this one stays out of production: main's
 * order is the order of the versions, and the newer one would be gone from production with nobody told.
 */
export function newerLive<T extends { run: RunState }>(runs: readonly T[], r: RunState): T | null {
  return runs.find((x) => (x.run.stage === "live" || x.run.stage === "releasing") && mergedAt(x.run) > mergedAt(r)) ?? null;
}
/** Going on with a parked run would bring its version towards production: not when what is left is to undo a release. */
export const resumesRelease = (r: RunState): boolean => r.parkCause !== "rollbackFailed" && r.from != null && DEPLOY_STAGES.includes(r.from) && r.from !== "live";
/** The run whose "g3" seat may ask for its release again: whoever could release it. */
export const releaseSeat = (r: RunState): RunState => ({ ...r, stage: "g3", applying: null });
/** A person asks for the release of a version that is in main and not live: readiness, the test server, then G3 as always. No agent works. */
export function decideReleaseAgain<R extends RunState>(r: R, v: Viewer, reason: string, at: number): R | null {
  if (releaseAgainProblem(r) || blockReason(v, releaseSeat(r), "g3")) return null;
  const { closedWith: _done, ...was } = r;
  return enter({ ...was, closed: false, parkCause: null, from: null, escalated: false, applying: { kind: "staging", ready: false, sha: deploySha(r) } } as unknown as R, "staging", at,
    human(v, "Release asked again", `The version in main goes to the test server, then waits for the release approval. No agent works on it.${said(reason)}`, at));
}
/** Production's health check after the release: healthy is live; not healthy puts the previous version back at once. */
export function productionChecked<R extends RunState>(r: R, reported: Health, at: number): R {
  if (!only(r, "releasing") || r.applying?.kind !== "release" || reported.target !== "production") return r;
  const health = validHealth(reported), sha = r.applying.sha;
  const e = health ? ev("Orchestrator", health.ok ? "Production healthy" : "Production not healthy", healthText(health), at, { health }) : ev("Orchestrator", "Production not healthy", UNREADABLE, at);
  if (health?.ok) {
    return enter({ ...r, applying: null }, "live", at, e, ev("Orchestrator", "Live", `The release is live${sha ? ` at ${short(sha)}` : ""}. The requester, a Product Owner or an Admin may still roll it back.`, at, sha ? { version: sha } : {}));
  }
  return add({ ...r, applying: { kind: "rollback", by: null } }, e, ev("Orchestrator", "Rolling back", "Production is not healthy after the release; the previous version is put back next.", at));
}
/** A person asks for a rollback once live (a reason is required): the previous version is put back next. */
export function decideRollback<R extends RunState>(r: R, v: Viewer, reason: string, at: number, p: Policy = POLICY): R | null {
  if (decisionProblem(v, r, "rollback", "rollback", reason, undefined, p)) return null;
  return add({ ...r, applying: { kind: "rollback", by: v.person } }, human(v, "Roll back asked", `The previous version is put back next.${said(reason)}`, at));
}
/**
 * A deploy command failed before any health check (it exited non-zero, or timed out): the test server did not start (the
 * run parks for the Admin, production untouched), the release failed (the previous version goes back at once), the
 * rollback did not finish (`rollbackFailed`), or the test server did not stop (the run ends anyway, the log says so).
 */
export function deployCommandFailed<R extends RunState>(r: R, why: string, at: number): R {
  const a = r.applying, reason = why.trim().slice(0, 300);
  if (a?.kind === "staging" && a.ready && r.stage === "staging") {
    const text = reason || "The test server's start command failed.";
    return park(add({ ...r, applying: null }, ev("Orchestrator", "Test server did not start", text, at)), "stagingUnhealthy", at, `${text} Production is not touched.`);
  }
  if (a?.kind === "release" && r.stage === "releasing") {
    return add({ ...r, applying: { kind: "rollback", by: null } }, ev("Orchestrator", "Release failed", reason || "The release command failed.", at),
      ev("Orchestrator", "Rolling back", "The release did not finish; the previous version is put back next.", at));
  }
  if (a?.kind === "rollback") return rollbackFailed(r, reason, at);
  if (a?.kind === "stopStaging") {
    // Never stuck on a stop: the run goes on to its end, and the log says the server may still be running.
    const e = ev("Orchestrator", "Test server did not stop", `${reason || "The test server's stop command failed."} It may still be running: stop it by hand.`, at);
    if (r.stage === "g3") return enter({ ...r, applying: null }, "merged", at, e, ev("Orchestrator", "Release cancelled", "The code stays in main. The test server may still be running.", at));
    return add({ ...r, applying: null }, e);
  }
  return r;
}
/** The rollback did not finish: the run parks for the Admin; production may still run the new version. */
export function rollbackFailed<R extends RunState>(r: R, why: string, at: number): R {
  if (r.applying?.kind !== "rollback") return r;
  const reason = why.trim() || "The rollback command failed.";
  return park(add({ ...r, applying: null }, ev("Orchestrator", "Rollback failed", reason, at)), "rollbackFailed", at, `${reason} Production may still run the new version.`);
}
