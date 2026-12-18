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

import type { Evidence, QaCriterion } from "./evidence";
import { findingList, type Finding } from "./findings";
import { STAGES, type Stage } from "./stages";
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
/** `gate`: the deterministic gate refused an agent's change (paths, locked tests, diff size, an agent commit). */
export type ParkCause = "ciLimit" | "qaLimit" | "reworkRequestLimit" | "inconclusive" | "blocked" | "g1Timeout" | "gate" | "questionTimeout" | "g2Timeout" | "budget" | "changed" | "mergeConflict" | SystemStop;
/** Why the worker cannot move a run on (design ruling on WB 5, no silent skips): parked for the project Admin. */
export type SystemStop = "repoMissing" | "liveOff" | "killSwitch";
export const PARK_CAUSES: readonly ParkCause[] = ["ciLimit", "qaLimit", "reworkRequestLimit", "inconclusive", "blocked", "g1Timeout", "gate", "questionTimeout", "g2Timeout", "budget", "changed", "mergeConflict", "repoMissing", "liveOff", "killSwitch"];
/**
 * A decision's git effect the worker still has to apply (design ruling on WB 4, Option A): create the run branch for a run
 * made outside the engine, lock the acceptance tests after G1 (on the approved Goal Baseline sha256), merge after G2 (on the
 * approved commit), and restart the run branch from the latest main after a merge conflict (PRD 0.17 section 7: the
 * run's own files kept, the change built again). Until it is applied the run says so, and no other decision is taken.
 */
export type Effect = { kind: "start" } | { kind: "rebase" } | { kind: "lock"; version: string | null; by: string } | { kind: "merge"; sha: string | null; by: string };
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
 * `soloDeveloper`: a project with one developer, who requests, decides G1 and approves at G2 (owner's ruling, 2026-12-17).
 * G2's separation of duties is waived and the waiver is written into the G2 decision's log entry. Off by default.
 */
export interface Policy { version: string; ci: number; rework: number; replan: number; gateTimeoutMs: number; lightMaxFiles: number; lightMaxLines: number; soloDeveloper?: boolean }
/**
 * A run of a solo-developer project (PRD 0.51): its policy version, fixed when the run starts and carried by every event
 * line, says `+solo` (`apps/engine/src/project.ts`). The web marks such a run "Solo developer" in words, so an approval of
 * one's own run never reads like another person's.
 */
export const isSoloRun = (r: { policyVersion: string }): boolean => /\+solo(\+|$)/.test(r.policyVersion);
/** Run limits (PRD §7). gateTimeoutMs is the gate SLA; the real SLA is [TBD] (§6), so callers decide when it applies. */
export const POLICY: Policy = { version: "sim-policy-2", ci: 2, rework: 2, replan: 1, gateTimeoutMs: 20_000, lightMaxFiles: 3, lightMaxLines: 100 };

/** `version`: what a person decided on (Goal Baseline version or commit, NFR-04). `directed`: a person's direction that shapes the code (out of the G2 pool). */
export interface LogEv { actor: Actor; person?: string; title: string; text: string; at: number; cost?: number; ms?: number; version?: string; directed?: boolean; viaEscalation?: boolean; card?: FailureCard; review?: Review; setAside?: SetAside; roster?: RosterEntry[]; security?: SecurityCount; findings?: Finding[]; evidence?: Evidence; criteria?: QaCriterion[] }
/**
 * Why an agent is or is not on a run (PRD §4.5.3 point 2), as a code the web words: `fullPath`, `lightPath`, `everyRun`,
 * `uiTasks` and `noUiTasks` (tasks.md read after the System Analyst), `awaitsTasks` (not read yet), `highRiskPath` and
 * `noHighRiskPath` (the diff read after green CI), `awaitsDiff` (no green CI yet), `off` (the role is not enabled for runs).
 */
export type RosterReason = "fullPath" | "lightPath" | "everyRun" | "uiTasks" | "noUiTasks" | "awaitsTasks" | "highRiskPath" | "noHighRiskPath" | "awaitsDiff" | "off";
export const ROSTER_REASONS: readonly RosterReason[] = ["fullPath", "lightPath", "everyRun", "uiTasks", "noUiTasks", "awaitsTasks", "highRiskPath", "noHighRiskPath", "awaitsDiff", "off"];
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
export interface Question { text: string; options: string[]; blocking: boolean; answer?: string }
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
  replans: number;
  /** The planning step under way is a replan: it goes straight to the Builder, the agreed baseline is unchanged. */
  replanning: boolean;
  /** Attempts across every resume, for the log and the Cost tab (TR-05, TR-06): limits reset, totals never do. */
  totals: { ci: number; reworks: number; replans: number };
  verdict: Verdict | null;
  parkCause: ParkCause | null;
  blockedBy: BlockedBy | null;
  escalated: boolean;
  question: Question | null;
  /** Where a run waiting for input goes back to once answered. */
  resume: Stage | null;
  /** The stage a parked, rejected or killed run stopped at. */
  from: Stage | null;
  closed: boolean;
  /** Model and effort per agent role (TR-12). */
  models: Models;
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
  log: LogEv[];
}

/** Model per role: always the core three, a conditional role's only when an engine has it. */
export type Models = Record<CoreAgent, string> & Partial<Record<ConditionalAgent, string>>;
export const NOT_RECORDED: Models = { Planner: "not recorded", Builder: "not recorded", QA: "not recorded" };

/** A new run at intake, opened by its requester (an Owner). `roles`: the conditional roles it may call (none by default). */
export function newRun(i: { id: number; title: string; text: string; requester: string; at: number; models?: Models; policy?: Policy; roles?: readonly ConditionalAgent[] }): RunState {
  return {
    ...(i.roles?.length ? { roles: CONDITIONAL_AGENTS.filter((a) => i.roles!.includes(a)) } : {}),
    id: i.id, title: i.title.trim(), text: i.text.trim(), requester: i.requester, created: i.at, stage: "intake", at: i.at, triage: null,
    ci: 0, reworks: 0, replans: 0, replanning: false, totals: { ci: 0, reworks: 0, replans: 0 }, verdict: null, parkCause: null, blockedBy: null,
    escalated: false, question: null, resume: null, from: null, closed: false, models: { ...(i.models ?? NOT_RECORDED) },
    policyVersion: (i.policy ?? POLICY).version, baselineVersion: null, reviewSha: null, costLowerBound: false, applying: null,
    log: [{ actor: "Owner", person: i.requester, title: "Request sent", text: "Title and description sent to the Orchestrator.", at: i.at }],
  };
}

// ---------------------------------------------------------------- triage (PRD §5.2)

/**
 * The written rubric, layer 1 (PRD §5.2, decision 17): read from the request, deterministic, never an AI's choice. The rule
 * that decided is always kept (TR-03). High-risk categories first, then a new feature or behaviour change, then the light
 * cases; anything else is unclear, and when in doubt the run takes the full path.
 */
const HIGH_RISK: readonly [string, RegExp][] = [
  ["login and sessions", /\b(log ?in|log ?out|sign ?in|sign ?out|masuk|password|sandi|pin|otp|2fa|two-factor|auth\w*|biometric|face ?id|sessions?|sesi|token\w*)\b/i],
  ["permissions and roles", /\b(permissions?|izin|hak akses|roles?|peran|access control)\b/i],
  ["payments", /\b(pay\w*|bayar|pembayaran|transfer|saldo|rekening|invoice\w*|billing|refund\w*|checkout)\b/i],
  ["personal data", /\b(nik|ktp|npwp|personal data|data pribadi|phone numbers?|nomor telepon)\b/i],
  ["data migration or deletion", /\b(migrat\w*|migrasi|delet\w*|hapus|purge|drop table|backfill)\b/i],
  ["security and encryption", /\b(security|keamanan|encrypt\w*|enkripsi|decrypt\w*|csrf|xss|vulnerab\w*)\b/i],
  ["secrets", /\b(secrets?|api keys?|credentials?|kredensial|private keys?)\b/i],
  ["CI or deploy configuration", /\b(ci|pipelines?|deploy\w*|github actions|workflows?|dockerfile|docker|kubernetes)\b/i],
  ["adding a dependency", /\b(dependenc\w*|dependensi|librar\w*|packages?|npm|bun add)\b/i],
];
const FEATURE = /\b(add\w*|new|feature|fitur|tambah\w*|baru|create\w*|introduc\w*|allow\w*|let|enable\w*|behaviou?r)\b/i;
const LIGHT = /\b(typo|text|teks|copy|wording|ejaan|label|colou?r|warna|icon|ikon|tooltip|font|spacing|margin|config\w* values?|nilai konfigurasi|setting)\b/i;
const BUG = /\b(bug|crash\w*|error|broken|rusak|fix|perbaiki|fails?|tidak bisa|gak bisa)\b/i;
const REPRO = /\b(when|whenever|after|steps?|langkah|repro\w*|ketika|saat)\b|\b\d\.\s/i;

/** Where a request's reproduction steps start: keywords are read from the intent before them (design ruling on E5.6 F1). */
const STEPS = /\b(?:steps(?: to reproduce)?|to reproduce|reproduction|repro|langkah)\s*:/i;

export function triage(title: string, text: string): Triage {
  const all = `${title} ${text}`;
  const steps = text.search(STEPS);
  const intent = steps < 0 ? all : `${title} ${text.slice(0, steps)}`;
  for (const [category, re] of HIGH_RISK) {
    const m = intent.match(re);
    if (m) return { path: "full", risk: "High", rule: `High-risk category ${category}: mentions "${m[0].toLowerCase()}". High risk always takes the full path.` };
  }
  const feature = intent.match(FEATURE);
  if (feature) return { path: "full", risk: "Medium", rule: `A new feature or behaviour change: mentions "${feature[0].toLowerCase()}". It needs a Goal Baseline and G1.` };
  const light = intent.match(LIGHT);
  if (light) return { path: "light", risk: "Low", rule: `Small change: only "${light[0].toLowerCase()}", behaviour stays the same, no high-risk category.` };
  const bug = all.match(BUG);
  if (bug && REPRO.test(all)) return { path: "light", risk: "Medium", rule: `Small bug fix with reproduction steps: mentions "${bug[0].toLowerCase()}", no high-risk category.` };
  if (bug) return { path: "full", risk: "Medium", rule: `A bug without clear reproduction steps is unclear: mentions "${bug[0].toLowerCase()}". When in doubt, the full path.` };
  return { path: "full", risk: "Medium", rule: "Unclear or a business change: no light-path case fits. When in doubt, the full path with a Goal Baseline and G1." };
}

/**
 * Layer 2 (PRD §5.2): after the Builder, from its diff. High-risk paths are a per-project list; this is the default:
 * auth, payments, migrations, .github/, dependency manifests and lockfiles. An entry ending in "/" is a folder anywhere in
 * the path; any other entry is a folder name or a file name (with or without its extension).
 */
export const DEFAULT_HIGH_RISK_PATHS: readonly string[] = [
  "auth", "payments", "migrations", ".github/", "package.json", "bun.lock", "bun.lockb", "package-lock.json", "yarn.lock", "pnpm-lock.yaml",
];
export function touchesHighRisk(file: string, list: readonly string[]): string | null {
  const f = file.replace(/\\/g, "/"), parts = f.split("/"), name = parts.at(-1) ?? "";
  for (const e of list) {
    if (e.endsWith("/") ? f.startsWith(e) || f.includes(`/${e}`) : parts.slice(0, -1).includes(e) || name === e || name.replace(/\.[^.]+$/, "") === e) return e;
  }
  return null;
}
/** Why a light run must move to the full path after the Builder, or null when it stays light. */
export function rerouteReason(r: RunState, files: readonly string[], lines: number, highRiskPaths: readonly string[], p: Policy = POLICY): string | null {
  if (r.triage?.path !== "light") return null;
  for (const f of files) {
    const hit = touchesHighRisk(f, highRiskPaths);
    if (hit) return `The diff touches the high-risk path ${hit} (${f}).`;
  }
  if (files.length > p.lightMaxFiles) return `The diff changes ${files.length} files, past the light-path limit of ${p.lightMaxFiles}.`;
  if (lines > p.lightMaxLines) return `The diff changes ${lines} lines, past the light-path limit of ${p.lightMaxLines}.`;
  return null;
}

// ---------------------------------------------------------------- the eight agents (PRD §4.5)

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
 * Designer waits for tasks.md and the Security Engineer for the diff after green CI: `rosterUpdate` sets them.
 */
function baseRoster(r: RunState, path: Path): RosterEntry[] {
  const full = path === "full";
  const byPath = (a: ConditionalAgent): RosterEntry => ({ agent: a, assigned: enabled(r, a) && full, reason: !enabled(r, a) ? "off" : full ? "fullPath" : "lightPath" });
  return [
    byPath("BusinessAnalyst"),
    { agent: "Planner", assigned: full, reason: full ? "fullPath" : "lightPath" },
    byPath("Architect"),
    { agent: "Designer", assigned: false, reason: !enabled(r, "Designer") ? "off" : full ? "awaitsTasks" : "lightPath" },
    byPath("TestAutomation"),
    { agent: "Builder", assigned: true, reason: "everyRun" },
    r.roster?.find((x) => x.agent === "Security") ?? { agent: "Security", assigned: false, reason: enabled(r, "Security") ? "awaitsDiff" : "off" },
    { agent: "QA", assigned: true, reason: "everyRun" },
  ];
}
const REASON_TEXT: Record<RosterReason, string> = {
  fullPath: "full path", lightPath: "light path", everyRun: "every run", uiTasks: "tasks.md has a screen task", noUiTasks: "no screen task in tasks.md",
  awaitsTasks: "decided after the System Analyst", highRiskPath: "the diff touches a high-risk path", noHighRiskPath: "no high-risk path in the diff",
  awaitsDiff: "decided after green CI", off: "role not enabled",
};
const rosterText = (list: readonly RosterEntry[]) => {
  const named = (e: RosterEntry) => `${ACTOR_NAMES[e.agent].en} (${REASON_TEXT[e.reason]})`;
  return `Assigned: ${list.filter((e) => e.assigned).map(named).join(", ")}. Not assigned: ${list.filter((e) => !e.assigned).map(named).join(", ") || "none"}.`;
};
/** Writes the list as an Orchestrator event when it changed; a run without conditional roles keeps the three-role log. */
function rostered<R extends RunState>(r: R, list: RosterEntry[], at: number, title: string): R {
  if (!r.roles?.length || (r.roster && JSON.stringify(r.roster) === JSON.stringify(list))) return r;
  return add({ ...r, roster: list }, ev("Orchestrator", title, rosterText(list), at, { roster: list }));
}
/**
 * A trigger read by the Orchestrator after a step: tasks.md after the System Analyst (`Designer`: a screen task) or the diff
 * after green CI (`Security`: a high-risk path). Rewrites the list, with its event, only when it changes.
 */
export function rosterUpdate<R extends RunState>(r: R, agent: "Designer" | "Security", yes: boolean, at: number): R {
  if (!r.roster || !enabled(r, agent)) return r;
  if (agent === "Designer" && r.triage?.path !== "full") return r;
  const reason: RosterReason = agent === "Designer" ? (yes ? "uiTasks" : "noUiTasks") : yes ? "highRiskPath" : "noHighRiskPath";
  return rostered(r, r.roster.map((e) => (e.agent === agent ? { agent, assigned: yes, reason } : e)), at, "Agents for this run changed");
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
 * UI/UX Designer and QA Automation Engineer after G1, then the Software Engineer; the Security Engineer before QA.
 */
const TURNS: Partial<Record<Stage, readonly Agent[]>> = {
  planning: ["BusinessAnalyst", "Planner", "Architect"], building: ["Designer", "TestAutomation", "Builder"], qa: ["Security", "QA"],
};
const CORE_TURN: Partial<Record<Stage, CoreAgent>> = { planning: "Planner", building: "Builder", qa: "QA" };
/** The agent whose turn it is in a working stage, or null outside one. */
export function turnOf(r: RunState): Agent | null {
  const list = TURNS[r.stage];
  if (!list) return null;
  return r.turn && list.includes(r.turn) ? r.turn : CORE_TURN[r.stage]!;
}
/** The first agent on the run from `list`, or null. */
const firstOn = (r: RunState, list: readonly Agent[]): Agent | null => list.find((a) => assigned(r, a)) ?? null;
const withTurn = <R extends RunState>(r: R, turn: Agent | null): R => (turn ? { ...r, turn } : r);

// ---------------------------------------------------------------- who decides

/** The role whose turn it is, or null while agents work or after the run ended. */
export function waitingOn(r: RunState): Role | null {
  if (r.stage === "g1" || r.stage === "needsInput") return "Owner";
  if (r.stage === "verified") return "Approver";
  if (r.stage === "parked") {
    if (r.parkCause === "budget" || (r.parkCause && SYSTEM_STOPS.includes(r.parkCause))) return "Admin";
    if (r.parkCause === "changed") return r.from === "verified" ? "Approver" : "Owner";
    if (r.parkCause === "mergeConflict") return "Approver";
    const business = r.parkCause === "g1Timeout" || r.parkCause === "questionTimeout" || (r.parkCause === "blocked" && r.blockedBy != null && OWNER_BLOCKS.includes(r.blockedBy));
    return business ? "Owner" : "Approver";
  }
  return null;
}
export type Decision = "g1" | "g2" | "answer" | "parked";
const GATE_STAGE: Record<Decision, Stage> = { g1: "g1", g2: "verified", answer: "needsInput", parked: "parked" };
const NOT_AT: Record<Decision, string> = {
  g1: "This run is not waiting for G1.",
  g2: "This run is not waiting for G2.",
  answer: "This run has no open question.",
  parked: "This run is not parked.",
};
const DECIDED: Record<Decision, RegExp> = { g1: /^G1 /, g2: /^G2 /, answer: /^Question answered$/, parked: /^(Run resumed|Manual replan|Parked run closed)$/ };
/** A decision taken while an earlier one's git effect is pending: refused, whatever the decision (design ruling on WB 4b). */
export const APPLYING_PROBLEM = "A decision on this run is being applied. Wait for it to finish.";
const hhmm = (at: number) => `${new Date(at).toISOString().slice(11, 16)} UTC`;

/** Everything a person may decide on a run, the project's own acts included (members.ts `viewerFor`). */
export type Act = Decision | "kill" | "request";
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
  | { code: "reasonRequired" }
  | { code: "baselineChanged"; version: string }
  | { code: "commitChanged"; sha: string }
  | { code: "notMember" } | { code: "cannotRequest" }
  | { code: "needsRole"; act: Act; role: Role; escalated: boolean };
export const BLOCK_CODES = [
  "notAt", "alreadyDecided", "applying", "recorded", "wrongRole", "requestedRun", "decidedG1", "directedCode", "reasonRequired",
  "baselineChanged", "commitChanged", "notMember", "cannotRequest", "needsRole",
] as const satisfies readonly BlockCode["code"][];
const ACT_NAME: Record<Act, string> = { g1: "G1", g2: "G2", answer: "this question", parked: "this parked run", kill: "the kill switch", request: "a request" };
/** The English sentence of a block code; `person` names the subject of a viewer code. */
export function blockText(b: BlockCode, person = "This person"): string {
  switch (b.code) {
    case "notAt": return NOT_AT[b.d];
    case "alreadyDecided": return `Already decided by ${b.person}, at ${hhmm(b.at)}.`;
    case "applying": return APPLYING_PROBLEM;
    case "recorded": return "A recorded run is read-only.";
    case "wrongRole":
      return b.d === "g1" ? `G1 is decided by an Owner. You are viewing as ${b.have}.`
        : b.d === "answer" ? `Questions are answered by an Owner. You are viewing as ${b.have}.`
          : b.d === "g2" ? `G2 is decided by an Approver. You are viewing as ${b.have}.`
            : `This parked run is decided by an ${b.need}. You are viewing as ${b.have}.`;
    case "requestedRun": return "You requested this run, so G2 must be decided by another Approver (separation of duties).";
    case "decidedG1": return "You decided G1 on this run, so G2 must be decided by someone else (separation of duties).";
    case "directedCode": return "You directed the code on this run, so G2 must be decided by someone else (separation of duties).";
    case "reasonRequired": return "A reason is required to reject.";
    case "baselineChanged": return `The Goal Baseline changed (now ${b.version}). Read the new version, then decide.`;
    case "commitChanged": return `The commit changed (now ${b.sha}). Read the new evidence, then decide.`;
    case "notMember": return `${person} is not a member of this project.`;
    case "cannotRequest": return `${person} cannot send a request: it needs a Requester, an Owner or an Admin.`;
    case "needsRole": return `${person} cannot decide ${ACT_NAME[b.act]}: it needs an ${b.role}${b.escalated ? " or, once escalated, the project Admin" : ""}.`;
  }
}
const text = (b: BlockCode | null) => (b ? blockText(b) : null);

/** Why this viewer may not take this decision now, as a code, or null when they may (FR-UI-02, FR-UI-03, §4.3, §4.4). */
export function blockCode(v: Viewer, r: RunState, d: Decision, p: Policy = POLICY): BlockCode | null {
  if (r.stage !== GATE_STAGE[d]) {
    const last = [...r.log].reverse().find((e) => e.person && DECIDED[d].test(e.title));
    return last ? { code: "alreadyDecided", person: last.person!, at: last.at } : { code: "notAt", d };
  }
  // An approved merge not applied yet: G2 is decided; it is not decided again while the worker merges.
  if (d === "g2" && r.applying?.kind === "merge") return { code: "applying" };
  const admin = v.role === "Admin" && r.escalated;
  if (d === "g1" && v.role !== "Owner" && !admin) return { code: "wrongRole", d, need: "Owner", have: v.role };
  if (d === "answer" && v.role !== "Owner" && !admin) return { code: "wrongRole", d, need: "Owner", have: v.role };
  if (d === "parked") {
    const by = waitingOn(r)!;
    return v.role === by ? null : { code: "wrongRole", d, need: by, have: v.role };
  }
  if (d === "g2") {
    if (v.role !== "Approver" && !admin) return { code: "wrongRole", d, need: "Approver", have: v.role };
    return separationCode(v, r, p);
  }
  return null;
}
/**
 * Why this person may not give a G2 approval on this run whatever their role (separation of duties, PRD §4.3), or null.
 * A solo-developer project (`Policy.soloDeveloper`) waives it: the one developer decides G2 on their own run.
 */
export function separationCode(v: Viewer, r: RunState, p: Policy = POLICY): BlockCode | null {
  if (p.soloDeveloper) return null;
  if (v.person === r.requester) return { code: "requestedRun" };
  if (r.log.some((e) => e.person === v.person && e.title === "G1 approved")) return { code: "decidedG1" };
  if (r.log.some((e) => e.person === v.person && e.directed)) return { code: "directedCode" };
  return null;
}
/** blockCode plus the rules of the choice itself: a rejection needs a reason, a decision must be on the current version. */
export function decisionCode(v: Viewer, r: RunState, d: Decision, choice: string, reason: string, version?: string, p: Policy = POLICY): BlockCode | null {
  const b = blockCode(v, r, d, p);
  if (b) return b;
  if (choice === "reject" && !why(reason)) return { code: "reasonRequired" };
  if (d === "g1" && version != null && r.baselineVersion != null && version !== r.baselineVersion) return { code: "baselineChanged", version: r.baselineVersion };
  if (d === "g2" && version != null && r.reviewSha != null && version !== r.reviewSha) return { code: "commitChanged", sha: r.reviewSha.slice(0, 7) };
  return null;
}
/** The English sentences of the three rules above (the API's error message, the engine, the simulation). */
export const blockReason = (v: Viewer, r: RunState, d: Decision, p: Policy = POLICY): string | null => text(blockCode(v, r, d, p));
export const separationProblem = (v: Viewer, r: RunState, p: Policy = POLICY): string | null => text(separationCode(v, r, p));
export const decisionProblem = (v: Viewer, r: RunState, d: Decision, choice: string, reason: string, version?: string, p: Policy = POLICY): string | null =>
  text(decisionCode(v, r, d, choice, reason, version, p));
/** Binds G1 to the Goal Baseline version the Orchestrator measured. */
export function withBaseline<R extends RunState>(r: R, version: string): R { return { ...r, baselineVersion: version }; }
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

export interface Limit { used: number; max: number }
export function limits(r: RunState, p: Policy = POLICY): { ci: Limit; rework: Limit; replan: Limit } {
  return {
    ci: { used: r.ci, max: p.ci },
    rework: { used: r.reworks, max: p.rework },
    replan: { used: r.replans, max: r.triage?.path === "light" ? 0 : p.replan },
  };
}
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
const APPLYING: Record<Effect["kind"], string> = { start: "creating the run branch", rebase: "restarting the run branch from main", lock: "locking the acceptance tests", merge: "merging" };
export function status(r: RunState): { kind: StatusKind; label: string } {
  if (r.applying) return { kind: "working", label: `Applying the decision: ${APPLYING[r.applying.kind]}` };
  const turn = r.turn && turnOf(r) === r.turn ? TURN_LABEL[r.turn] : undefined;
  if (turn) return { kind: "working", label: turn };
  switch (r.stage) {
    case "intake": case "triage": return { kind: "working", label: "Orchestrator is triaging" };
    case "planning": return { kind: "working", label: r.replanning ? "System Analyst is replanning" : "System Analyst is writing the Goal Baseline" };
    case "building": return { kind: "working", label: r.reworks || r.ci ? "Software Engineer is fixing the code" : "Software Engineer is writing code" };
    case "ci": return { kind: "working", label: "CI is running" };
    case "qa": return { kind: "working", label: "QA Engineer is checking the work" };
    case "g1": return { kind: "waiting", label: "Waiting for a Product Owner (G1)" };
    case "needsInput": return { kind: "waiting", label: "Waiting for a Product Owner's answer" };
    case "verified": return { kind: "waiting", label: r.escalated ? "Waiting for an Admin (G2), escalated" : "Waiting for an Admin (G2)" };
    case "parked": return { kind: "parked", label: "Parked" };
    case "merged": return { kind: "done", label: "Merged" };
    case "rejected": return { kind: "rejected", label: r.closed ? "Closed" : "Rejected" };
    case "killed": return { kind: "rejected", label: "Stopped by kill switch" };
  }
}

export type StepKey = "request" | "triage" | "planning" | "g1" | "building" | "ci" | "qa" | "verified" | "g2" | "merge";
export type StepState = "done" | "current" | "todo" | "skipped" | "stopped";
export interface Step { key: StepKey; label: string; actor: Actor; state: StepState; count?: string }
const STEP_DEFS: readonly [StepKey, string, Actor][] = [
  ["request", "Request", "Owner"], ["triage", "Triage", "Orchestrator"], ["planning", ACTOR_NAMES.Planner.en, "Planner"], ["g1", "G1", "Owner"],
  ["building", ACTOR_NAMES.Builder.en, "Builder"], ["ci", "CI", "CI"], ["qa", ACTOR_NAMES.QA.en, "QA"], ["verified", "Verified PR", "Orchestrator"],
  ["g2", "G2", "Approver"], ["merge", "Merge", "Orchestrator"],
];
const STEP_AT: Partial<Record<Stage, number>> = { intake: 1, triage: 1, planning: 2, g1: 3, building: 4, ci: 5, qa: 6, verified: 8, merged: 10 };
/** The stepper of §12.5: every step with its state and limit counter; the light path shows Planner and G1 as skipped. */
export function steps(r: RunState, p: Policy = POLICY): Step[] {
  const stopped = r.stage === "parked" || r.stage === "rejected" || r.stage === "killed";
  const here = r.stage === "needsInput" ? r.resume : stopped ? r.from : r.stage;
  const at = (here && STEP_AT[here]) ?? 0;
  const light = r.triage?.path === "light";
  const l = limits(r, p);
  return STEP_DEFS.map(([key, label, actor], i) => {
    let state: StepState = i < at ? "done" : i === at ? (stopped ? "stopped" : "current") : "todo";
    if (light && (key === "planning" || key === "g1")) state = "skipped";
    const count = key === "ci" ? `CI ${l.ci.used}/${l.ci.max}` : key === "building" ? `Rework ${l.rework.used}/${l.rework.max}`
      : key === "planning" && !light ? `Replan ${l.replan.used}/${l.replan.max}` : undefined;
    return count ? { key, label, actor, state, count } : { key, label, actor, state };
  });
}

// ---------------------------------------------------------------- transitions: outcomes of agent and system steps

const ev = (actor: Actor, title: string, text: string, at: number, extra: Partial<LogEv> = {}): LogEv => ({ actor, title, text, at, ...extra });
const GATES: readonly Stage[] = ["g1", "needsInput", "verified"];
/** Entering a stage; a gate starts unescalated, and G2 starts with no approvals. */
/** Waits that keep the agent whose turn it was: the run goes back to the same agent after an answer or a resume. */
const HOLDS: readonly Stage[] = ["needsInput", "parked"];
const enter = <R extends RunState>(r: R, stage: Stage, at: number, ...log: LogEv[]): R => ({
  ...r, stage, at, log: [...r.log, ...log], ...(GATES.includes(stage) && r.stage !== stage ? { escalated: false } : {}),
  ...(r.turn && stage !== r.stage && !HOLDS.includes(stage) && !HOLDS.includes(r.stage) ? { turn: null } : {}),
});
const add = <R extends RunState>(r: R, ...log: LogEv[]): R => ({ ...r, log: [...r.log, ...log] });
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
  g1Timeout: "Nobody decided G1 in time.",
  questionTimeout: "Nobody answered the Builder's question in time.",
  g2Timeout: "Nobody decided G2 in time.",
  gate: "The gate refused an agent's change.",
  budget: "Budget limit reached.",
  changed: "Changed after the decision.",
  mergeConflict: "This change clashes with another run that is already in the app.",
  repoMissing: "Repository not found.",
  liveOff: "Live mode is not available on this server. An Admin can turn on live mode.",
  killSwitch: "The project's kill switch is on.",
};
const TIMEOUTS: readonly ParkCause[] = ["g1Timeout", "questionTimeout", "g2Timeout"];
function causedBy(r: RunState): CausedBy {
  if (r.parkCause && TIMEOUTS.includes(r.parkCause)) return "person";
  if (r.parkCause === "budget" || r.parkCause === "changed" || r.parkCause === "mergeConflict" || SYSTEM_STOPS.includes(r.parkCause!)) return "system";
  if (r.parkCause === "blocked") return r.blockedBy === "access" ? "external" : r.blockedBy === "technical" ? "agent" : "person";
  return "agent";
}
/** The attempts line as numbers, by kind of stop (failure card code). */
export type AttemptsCode =
  | { kind: "ci"; used: number; max: number; total: number }
  | { kind: "qa"; reworks: number; rework: number; replans: number; replan: number }
  | { kind: "reworkRequest"; reworks: number; rework: number }
  | { kind: "gate" | "budget" | "changed" | "mergeConflict" | "systemStop" | "timeout" }
  | { kind: "default"; reworks: number; rework: number; ci: number; ciMax: number };
/**
 * The failure card as a code (design ruling on W1): the web words it in the viewer's language; `failureCard` gives the
 * English the run log records. The cause sentence is not here: it is what the engine wrote, kept as recorded.
 */
export interface FailureCode { cause: ParkCause; causedBy: CausedBy; attempts: AttemptsCode; by: Role; escalated: boolean; full: boolean }
function attemptsCode(r: RunState, p: Policy): AttemptsCode {
  switch (r.parkCause) {
    case "ciLimit": return { kind: "ci", used: r.ci, max: p.ci, total: r.totals.ci };
    case "qaLimit": return { kind: "qa", reworks: r.reworks, rework: p.rework, replans: r.replans, replan: p.replan };
    case "reworkRequestLimit": return { kind: "reworkRequest", reworks: r.reworks, rework: p.rework };
    case "gate": case "budget": case "changed": case "mergeConflict": return { kind: r.parkCause };
    case "repoMissing": case "liveOff": case "killSwitch": return { kind: "systemStop" };
    case "g1Timeout": case "questionTimeout": case "g2Timeout": return { kind: "timeout" };
    default: return { kind: "default", reworks: r.reworks, rework: p.rework, ci: r.ci, ciMax: p.ci };
  }
}
export function failureCode(r: RunState, p: Policy = POLICY): FailureCode | null {
  if (!r.parkCause) return null;
  return { cause: r.parkCause, causedBy: causedBy(r), attempts: attemptsCode(r, p), by: waitingOn(r) ?? "Approver", escalated: r.escalated, full: r.triage?.path === "full" };
}
function attemptsText(a: AttemptsCode): string {
  const left = (used: number, max: number) => (used >= max ? "none left" : `${max - used} left`);
  switch (a.kind) {
    case "ci": return `CI ran ${a.used} of ${a.max} times; ${left(a.used, a.max)}. ${a.total} CI runs on this run in all.`;
    case "qa": return `Reworks ${a.reworks} of ${a.rework}, replans ${a.replans} of ${a.replan}; none left.`;
    case "reworkRequest": return `Reworks ${a.reworks} of ${a.rework}; none left.`;
    case "gate": return "A gate refusal stops the run at once; there is no automatic retry.";
    case "budget": return "A budget stop ends the step before the agent is called; nothing is retried until the budget allows it.";
    case "changed": return "A decision that no longer matches git is never applied on its own; a person decides again.";
    case "mergeConflict": return "A clash is never resolved on its own; main stays as it was until a person decides.";
    case "systemStop": return "No agent works on this run until the project Admin resumes it.";
    case "timeout": return "Escalated to the project Admin after one SLA, parked after the second.";
    case "default": return `Reworks ${a.reworks} of ${a.rework} (${left(a.reworks, a.rework)}); CI ${a.ci} of ${a.ciMax}.`;
  }
}
export function failureCard(r: RunState, why: string, p: Policy = POLICY): FailureCard | null {
  const c = failureCode(r, p);
  if (!c) return null;
  const gate = c.cause === "gate" ? [...r.log].reverse().find((e) => e.title === "Gate failed")?.text : undefined;
  const who = c.by === "Owner" ? "An Owner" : c.by === "Admin" ? "The project Admin" : "An Approver";
  const options = c.full ? "resume with the limits reset, replan, or close the run" : "resume with the limits reset, or close the run";
  return {
    what: WHAT[c.cause],
    cause: gate ? `${why} ${gate}` : TIMEOUTS.includes(c.cause) ? `Decision not made in time. ${why}` : why,
    causedBy: c.causedBy,
    impact: "Nothing is merged. The run branch keeps the work so far, and no agent works until a person decides.",
    attempts: attemptsText(c.attempts),
    next: `${who} decides${c.escalated ? " (or, once escalated, the project Admin)" : ""}: ${options}.`,
  };
}
const usd = (n: number) => `$${n.toFixed(2)}`;
const only = <R extends RunState>(r: R, s: Stage): boolean => r.stage === s;

/** The Orchestrator took the request snapshot. */
export function intakeDone<R extends RunState>(r: R, at: number): R {
  if (!only(r, "intake")) return r;
  return enter(r, "triage", at, ev("Orchestrator", "Request snapshot taken", "Title and description saved as request.md. Triage by the written rubric starts.", at));
}
/** Triage by the rubric: the full path goes to the Planner, the light path to the Builder. */
export function triaged<R extends RunState>(r: R, at: number): R {
  if (!only(r, "triage")) return r;
  const t = triage(r.title, r.text);
  const roles = { ...r, triage: t };
  const ba = t.path === "full" && enabled(roles, "BusinessAnalyst");
  const nr = enter(roles, t.path === "full" ? "planning" : "building", at, ev("Orchestrator", `Triage: ${t.path} path, risk ${t.risk}`,
    `${t.rule} ${t.path === "full" ? (ba ? "Next: Business Analyst, then Planner and G1." : "Next: Planner, then G1.") : "Planner and G1 are skipped. Next: Builder."}`, at));
  return withTurn(rostered(nr, baseRoster(nr, t.path), at, "Agents for this run"), ba ? "BusinessAnalyst" : null);
}
/** An agent needs a person: the run waits (needs input) and goes back to the same step once an Owner answers (§5.4). */
export function askQuestion<R extends RunState>(r: R, by: Agent, q: Question, at: number, m?: Meter): R {
  if (!only(r, "planning") && !only(r, "building")) return r;
  return enter({ ...r, question: { ...q, options: [...q.options] }, resume: r.stage }, "needsInput", at,
    ev(by, "Blocking question for the Owner", `"${q.text}" The run waits until an Owner answers.`, at, m ? { cost: m.cost, ms: m.ms } : {}));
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
  return enter(r, "g1", at, ...done, WAITING_G1(at));
}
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
  return enter(r, "g1", at, ev("Architect", "Architecture review ready",
    `architecture-review.md: a recommendation for the Product Owner, shown at G1 as an opinion, not as evidence. Cost ${usd(m.cost)}.`, at, { ...m }), WAITING_G1(at));
}
/** The UI/UX Designer's design.md is ready: the QA Automation Engineer (when on the run) or the Software Engineer is next. */
export function designReady<R extends RunState>(r: R, at: number, m: Meter): R {
  if (!only(r, "building") || turnOf(r) !== "Designer") return r;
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
export function buildReady<R extends RunState>(r: R, at: number, m: Meter): R {
  if (!only(r, "building")) return r;
  const high = r.ci > 0 || r.reworks > 0 || r.replans > 0;
  return enter(r, "ci", at, ev("Builder", high ? "Fix pushed (effort high)" : "Code and self-tests pushed (effort medium)",
    `One branch, one pull request. Locked tests untouched. Cost ${usd(m.cost)}.`, at, { ...m }));
}
/** CI finished. A failure retries until the CI limit, then parks. */
export function ciResult<R extends RunState>(r: R, pass: boolean, at: number, ms: number, p: Policy = POLICY): R {
  if (!only(r, "ci")) return r;
  if (pass) return withTurn(enter(r, "qa", at, ev("CI", "CI green", `Lint, build and tests pass. Failed CI rounds this run: ${r.ci} of ${p.ci}.`, at, { ms })), assigned(r, "Security") ? "Security" : null);
  const n = r.ci + 1;
  const nr = add({ ...r, ci: n, totals: { ...r.totals, ci: r.totals.ci + 1 } }, ev("CI", `CI failed (${n}/${p.ci})`, "Lint, build or tests failed on the pull request.", at, { ms }));
  if (n >= p.ci) return park(nr, "ciLimit", at, `CI failed ${n} times, the CI limit of ${p.ci} is used up.`, nr.escalated, p);
  return enter(nr, "building", at, ev("Orchestrator", "Retry at high effort", `CI round ${n} of ${p.ci} used. The Builder retries.`, at));
}
/** The engine's own sentence on a "QA verdict" event when the QA Engineer left no note: a restatement, not QA's words. */
export const QA_VERDICT_TEXT = {
  PASS: "Every acceptance criterion is shown met, with evidence.",
  INCONCLUSIVE: "Not enough evidence to decide. Never counted as PASS.",
  FAIL: "At least one acceptance criterion is not met.",
  BLOCKED: (by: BlockedBy) => `QA cannot go on without a person (blocked by: ${by}).`,
} as const;
/** Whether a "QA verdict" event's text (the cost sentence cut) is the engine's own sentence, not the QA Engineer's note. */
export const isQaVerdictText = (text: string) =>
  ([QA_VERDICT_TEXT.PASS, QA_VERDICT_TEXT.INCONCLUSIVE, QA_VERDICT_TEXT.FAIL] as readonly string[]).includes(text) || /^QA cannot go on without a person \(blocked by: [A-Za-z]+\)\.$/.test(text);
/** QA's verdict. PASS waits for G2; FAIL reworks, then replans (full path), then parks; INCONCLUSIVE and BLOCKED park at once. */
export function qaResult<R extends RunState>(r: R, v: Verdict, at: number, m: Meter, p: Policy = POLICY, blockedBy?: BlockedBy, note?: string, criteria?: QaCriterion[]): R {
  if (!only(r, "qa")) return r;
  const nr = { ...r, verdict: v };
  // The goals ride on every verdict (QA Evaluator view), not only a PASS's Verified PR evidence.
  const qa = (text: string) => ev("QA", `QA verdict: ${v}`, `${note ?? text} Cost ${usd(m.cost)}.`, at, { ...m, ...(criteria ? { criteria } : {}) });
  if (v === "PASS") {
    return enter(nr, "verified", at, qa(QA_VERDICT_TEXT.PASS),
      ev("Orchestrator", "Verified PR: waiting for G2", `Evidence bundle attached. ${p.soloDeveloper ? "The developer who requested this run may decide (solo developer)." : "An Approver who did not request this run decides."}`, at));
  }
  if (v === "INCONCLUSIVE") return park(add(nr, qa(QA_VERDICT_TEXT.INCONCLUSIVE)), "inconclusive", at, "QA could not decide.", nr.escalated, p);
  if (v === "BLOCKED") {
    const by = blockedBy ?? "technical";
    return park(add({ ...nr, blockedBy: by }, qa(QA_VERDICT_TEXT.BLOCKED(by))), "blocked", at, "QA is blocked. Escalated.", true, p);
  }
  const failed = add(nr, qa(QA_VERDICT_TEXT.FAIL));
  return sentBack(failed, at, p, "The Builder fixes the code from QA's findings.", `QA failed after ${p.rework} reworks${r.triage?.path === "full" ? ` and ${p.replan} replan` : ""}.`);
}
/** Work sent back to the Software Engineer (a QA FAIL, or Security findings Medium and up): rework, then replan (full path), then park. */
function sentBack<R extends RunState>(failed: R, at: number, p: Policy, rework: string, parked: string): R {
  if (failed.reworks < p.rework) {
    const n = failed.reworks + 1;
    return enter({ ...failed, reworks: n, totals: { ...failed.totals, reworks: failed.totals.reworks + 1 } }, "building", at,
      ev("Orchestrator", `Rework ${n}/${p.rework}`, rework, at));
  }
  if (failed.triage?.path === "full" && failed.replans < p.replan) {
    const n = failed.replans + 1;
    // A replan rewrites plan and tasks only. A change to the Goal Baseline or a locked acceptance test is never a
    // replan: it needs the Owner at G1, and a locked test changes only through a parked run (design review 2026-12-16).
    return enter({ ...failed, replans: n, replanning: true, totals: { ...failed.totals, replans: failed.totals.replans + 1 } }, "planning", at,
      ev("Orchestrator", `Replan ${n}/${p.replan}`, "Reworks used up. The Planner rewrites the plan and tasks.", at));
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
  return sentBack(add(r, e), at, p, "The Builder fixes the code from the Security Engineer's findings.",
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
  const t: Triage = { path: "full", risk, rule: `Rerouted after the Builder: ${reason}` };
  return toFull(enter(add({ ...r, triage: t }, ...(m ? [{ ...ev("Builder", "Change set aside", `The light-path change is set aside; the work restarts on the full path.${setAside ? ` Changed: ${setAsideText(setAside)}.` : ""}`, at, { cost: m.cost, ms: m.ms }), ...(setAside ? { setAside } : {}) }] : [])),
    "planning", at, ev("Orchestrator", "Rerouted to the full path", `${reason} Next: the Planner writes a Goal Baseline, then G1. Counters are kept.${r.triage ? ` Triage was: ${r.triage.rule}` : ""}`, at)), at);
}
/** On the full path now: the list is written again and the Business Analyst (when enabled) goes first. */
const toFull = <R extends RunState>(r: R, at: number): R => {
  const nr = rostered(r, baseRoster(r, "full"), at, "Agents for this run changed");
  return withTurn(nr, firstOn(nr, ["BusinessAnalyst"]));
};
/** Why `v` may not move this run to `to`, or null. A run only moves up: the Owner may move a light run to full, nobody down. */
export function pathChangeProblem(v: Viewer, r: RunState, to: Path): string | null {
  if (to === "light") return "Nobody may move a run from the full path to the light path. A run only moves up.";
  if (r.triage?.path === "full") return "This run is already on the full path.";
  if (v.role !== "Owner") return `Only an Owner may move a run to the full path. You act as ${v.role}.`;
  if (!MOVABLE.includes(r.stage)) return "A run moves to the full path while it is built, checked or waiting for G2.";
  return null;
}
/** An Owner moves a light run to the full path: Planner, then G1. Approvals so far and the counters stay as they were. */
export function upgradeToFull<R extends RunState>(r: R, v: Viewer, reason: string, at: number): R | null {
  if (pathChangeProblem(v, r, "full")) return null;
  const t: Triage = { path: "full", risk: r.triage?.risk === "High" ? "High" : "Medium", rule: `${r.triage?.rule ?? ""} Moved to the full path by ${v.person}.`.trim() };
  return toFull(enter({ ...r, triage: t }, "planning", at, human(v, "Moved to the full path", `The Planner writes a Goal Baseline, then G1.${said(reason)}`, at)), at);
}

/**
 * An agent step saved as started and never saved as finished, with nothing of it in git: its cost is unknown, so the run's
 * cost becomes a lower bound (design ruling E5.2b). The step runs again.
 */
export function stepInterrupted<R extends RunState>(r: R, at: number, agent: Agent, attempt: number): R {
  return add({ ...r, costLowerBound: true }, ev("Orchestrator", "Step interrupted, cost unknown",
    `${agent}, attempt ${attempt}, started but its result was never recorded. Nothing of it reached git. Its cost is unknown, so the run's cost is shown as a lower bound. The step runs again.`, at));
}

/**
 * A deterministic backstop for G1 (design review 2026-12-16): the Orchestrator found existing locked tests named in the
 * Planner's artifacts or default answers. Only a person may retire a locked test, so the Owner sees it before deciding.
 */
export function lockedTestsNamed<R extends RunState>(r: R, files: string[], at: number): R {
  // Or while the Solution Architect still reviews the plan before G1 (PRD §4.5.2): the Owner sees it at G1 all the same.
  if ((!only(r, "g1") && !(only(r, "planning") && r.turn === "Architect")) || !files.length) return r;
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
export const SYSTEM_STOPS: readonly ParkCause[] = ["repoMissing", "liveOff", "killSwitch"];
const STOP_TITLE: Record<SystemStop, string> = { repoMissing: "Repository not found", liveOff: "Live mode not available", killSwitch: "Kill switch is on" };
/**
 * The worker cannot move this run on (design ruling on WB 5, principle 11): the run parks with the system cause, for the
 * project Admin, from wherever it was (a gate included); resume goes back there. A parked or ended run is left as it is.
 */
export function systemStop<R extends RunState>(r: R, cause: SystemStop, reason: string, at: number): R {
  if (r.stage === "parked" || ENDED.includes(r.stage)) return r;
  return park(add(r, ev("Orchestrator", STOP_TITLE[cause], reason, at)), cause, at, reason);
}
export function gateFailed<R extends RunState>(r: R, reason: string, at: number, m?: Meter, by?: Agent): R {
  if (!WORKING.includes(r.stage)) return r;
  const spent = m ? [ev(by ?? turnOf(r) ?? AGENT_AT[r.stage] ?? "Builder", "Change refused", "The agent's change was undone by the gate.", at, { cost: m.cost, ms: m.ms })] : [];
  return park(add(r, ...spent, ev("Orchestrator", "Gate failed", reason, at)), "gate", at, "The gate refused the change.");
}

// ---------------------------------------------------------------- transitions: people (null = refused)

const why = (reason: string) => reason.trim().slice(0, 160);
const said = (reason: string) => (why(reason) ? ` Reason: "${why(reason)}".` : " No reason given.");
/**
 * The decisions people made on this run that direct the agent of `kind`, oldest first, each with its title and the reason
 * as `said` wrote it ("" when none was given):
 * - `requirements` (Business Analyst): a move to the full path;
 * - `plan` (System Analyst): a G1 change request, a move to the full path, a manual replan, a G2 rework request;
 * - `review` (Solution Architect): a G1 change request, a move to the full path, a manual replan;
 * - `build` (Software Engineer): a G2 rework request.
 * A later decision never hides an earlier one (a rework request, then a replan: the System Analyst gets both). Whatever came
 * before the last G1 approval is left out: the plan the person approved there already answers it.
 */
export type DirectionKind = "requirements" | "plan" | "review" | "build";
const DIRECTS: Record<DirectionKind, RegExp> = {
  requirements: /^Moved to the full path$/,
  plan: /^(G1: changes requested|Moved to the full path|Manual replan|G2: rework requested.*)$/,
  review: /^(G1: changes requested|Moved to the full path|Manual replan)$/,
  build: /^G2: rework requested/,
};
export function directions(r: RunState, kind: DirectionKind): { title: string; reason: string }[] {
  const approved = r.log.findLastIndex((e) => e.person && e.title === "G1 approved");
  return r.log
    .filter((e, n) => n > approved && e.person && DIRECTS[kind].test(e.title))
    // Greedy: a reason may hold `".` itself; what follows the reason (the escalation note) never does.
    .map((e) => ({ title: e.title, reason: /Reason: "([\s\S]*)"\./.exec(e.text)?.[1] ?? "" }));
}
const human = (v: Viewer, title: string, text: string, at: number): LogEv => ({ actor: v.role, person: v.person, title, text, at });
/** An Admin deciding an escalated gate: the log says so and names the pool that should have decided (design ruling, E5.1). */
const POOL: Record<"g1" | "g2" | "answer", string> = { g1: "the Owners", answer: "the Owners", g2: "the Approvers" };
const decided = (v: Viewer, r: RunState, gate: "g1" | "g2" | "answer", title: string, text: string, at: number): LogEv =>
  v.role === "Admin" && r.escalated
    ? { ...human(v, title, `${text} Decided through escalation by the project Admin; the decision belonged to ${POOL[gate]}.`, at), viaEscalation: true }
    : human(v, title, text, at);

export function answerQuestion<R extends RunState>(r: R, v: Viewer, answer: string, at: number): R | null {
  if (blockReason(v, r, "answer") || !r.question?.options.includes(answer) || !r.resume) return null;
  const a = decided(v, r, "answer", "Question answered", `"${r.question.text}" Answer: ${answer}.`, at);
  return enter({ ...r, question: { ...r.question, answer }, resume: null }, r.resume, at, r.resume === "building" ? { ...a, directed: true } : a);
}
/** `version`: the Goal Baseline version the person read; refused when it is no longer the current one. */
export function decideG1<R extends RunState>(r: R, v: Viewer, d: "approve" | "change" | "reject", reason: string, at: number, version?: string): R | null {
  if (decisionProblem(v, r, "g1", d, reason, version)) return null;
  const at1 = r.baselineVersion ? { version: r.baselineVersion } : {};
  if (d === "approve") {
    const lock: Effect = { kind: "lock", version: r.baselineVersion, by: v.person };
    // After G1 the UI/UX Designer and the QA Automation Engineer, when on the run, work before the Software Engineer (PRD §4.5.2).
    return withTurn(enter({ ...r, applying: lock }, "building", at, { ...decided(v, r, "g1", "G1 approved", `Goal Baseline agreed; the acceptance tests are locked next.${said(reason)}`, at), ...at1 }),
      firstOn(r, ["Designer", "TestAutomation"]));
  }
  if (d === "change") return enter(r, "planning", at, { ...decided(v, r, "g1", "G1: changes requested", `The Planner revises the Goal Baseline; G1 is asked again.${said(reason)}`, at), ...at1 });
  return enter({ ...r, from: r.stage }, "rejected", at, { ...decided(v, r, "g1", "G1 rejected", `Every agent stops.${said(reason)}`, at), ...at1 });
}
/**
 * `sha`: the commit the person read; refused when the change moved on. One Approver's approval merges, whatever the risk
 * (owner's ruling, 2026-12-17: one person approves); one rejection ends the run.
 */
export function decideG2<R extends RunState>(r: R, v: Viewer, d: "approve" | "rework" | "reject", reason: string, at: number, p: Policy = POLICY, sha?: string): R | null {
  if (decisionProblem(v, r, "g2", d, reason, sha, p)) return null;
  const on = r.reviewSha ? { version: r.reviewSha } : {};
  if (d === "approve") {
    if (r.verdict !== "PASS") return null;
    const merge: Effect = { kind: "merge", sha: r.reviewSha, by: v.person };
    // Written down whenever the waiver is what let this person approve, so the log shows no second person checked.
    const solo = p.soloDeveloper && separationCode(v, r) ? " Solo developer: separation of duties waived by the project's policy." : "";
    return add({ ...r, applying: merge }, { ...decided(v, r, "g2", "G2 approved", `Evidence bundle read. The merge is applied next.${solo}${said(reason)}`, at), ...on });
  }
  if (d === "rework") {
    const asked = { ...decided(v, r, "g2", "G2: rework requested", `The Approver asked for another rework.${said(reason)}`, at), ...on, directed: true };
    if (r.reworks >= p.rework) return park(add(r, asked), "reworkRequestLimit", at, `The Approver's rework request hit the rework limit of ${p.rework}.`, r.escalated, p);
    const n = r.reworks + 1;
    return enter({ ...r, reworks: n, verdict: null, totals: { ...r.totals, reworks: r.totals.reworks + 1 } }, "building", at,
      { ...decided(v, r, "g2", `G2: rework requested (${n}/${p.rework})`, `The Builder fixes the code.${said(reason)}`, at), ...on, directed: true });
  }
  return enter({ ...r, from: r.stage }, "rejected", at, { ...decided(v, r, "g2", "G2 rejected", `Every agent stops.${said(reason)}`, at), ...on });
}

const ENDED: readonly Stage[] = ["merged", "rejected", "killed"];
/** The kill switch (FR-UI-13): an Admin stops a run that has not ended. A killed run never resumes. */
export function kill<R extends RunState>(r: R, v: Viewer, reason: string, at: number): R | null {
  if (v.role !== "Admin" || ENDED.includes(r.stage)) return null;
  return enter({ ...r, from: r.stage }, "killed", at, human(v, "Kill switch", `Every agent of this run stops.${said(reason)}`, at));
}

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
/** The worker applied the pending effect: its own Orchestrator event with the commit; a merge ends the run as merged. */
export function effectApplied<R extends RunState>(r: R, e: { kind: Effect["kind"]; sha: string }, at: number): R {
  if (r.applying?.kind !== e.kind) return r;
  const done = { ...r, applying: null };
  if (e.kind === "start") return add(done, ev("Orchestrator", "Run branch created", `aidlc/run-${r.id} from main at ${short(e.sha)}.`, at));
  if (e.kind === "rebase") return add(done, ev("Orchestrator", "Run branch restarted from main", `aidlc/run-${r.id} from main at ${short(e.sha)}; the run's own files kept.`, at));
  if (e.kind === "lock") return add(done, ev("Orchestrator", "Acceptance tests locked", `Locked at ${short(e.sha)}.`, at));
  return enter(done, "merged", at, ev("Orchestrator", "Merged", `Merged into main as ${short(e.sha)}.`, at));
}
/**
 * Git no longer matches what was approved: the decision stays in the log, marked not applied, and the run parks for the
 * role that decided ("Changed after the decision", the system's). `baselineVersion`: the Goal Baseline now in git, which
 * G1 is asked on again.
 */
export function effectRefused<R extends RunState>(r: R, what: string, at: number, o: { baselineVersion?: string } = {}): R {
  const a = r.applying;
  if (!a || a.kind === "start" || a.kind === "rebase") return r;
  const gate = a.kind === "lock" ? "G1" : "G2";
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
  const where = files.length ? files.join(", ") : "files another run changed";
  const noted = add({ ...r, applying: null }, ev("Orchestrator", "G2 approval not applied", `${a.by} approved G2; the change clashes with main in ${where}. Nothing was merged.`, at));
  return park(noted, "mergeConflict", at, `${a.by} approved G2, but the change clashes with another run already merged into main, in ${where}.`);
}

/** Where `resume` sends a parked run back to, by what parked it. */
const RESUME: Record<ParkCause, Stage> = { ciLimit: "building", qaLimit: "building", reworkRequestLimit: "building", inconclusive: "qa", blocked: "building", g1Timeout: "g1", gate: "building", questionTimeout: "needsInput", g2Timeout: "verified", budget: "building", changed: "g1", mergeConflict: "building", repoMissing: "building", liveOff: "building", killSwitch: "building" };
/** A person acts on a parked run (FR-UI-09): resume with fresh limits, replan (full path), or close. Totals and the log keep every attempt. */
export function decideParked<R extends RunState>(r: R, v: Viewer, d: "resume" | "replan" | "close", reason: string, at: number): R | null {
  if (!r.parkCause || blockReason(v, r, "parked")) return null;
  // A closed run applies nothing: a pending effect (an approved merge that could not run) is dropped with it.
  if (d === "close") return enter({ ...r, closed: true, applying: null }, "rejected", at, human(v, "Parked run closed", `Closed without a merge.${said(reason)}`, at));
  const fresh: R = { ...r, ci: 0, reworks: 0, replans: 0, escalated: false, parkCause: null, blockedBy: null, from: null, verdict: null };
  // After a merge conflict both ways go on from the latest main (PRD 0.17 section 7): the worker restarts the branch first.
  const rebase: Partial<RunState> = r.parkCause === "mergeConflict" ? { applying: { kind: "rebase" }, reviewSha: null } : {};
  if (d === "replan") {
    if (r.triage?.path !== "full") return null;
    return enter({ ...fresh, ...rebase, ...(r.turn ? { turn: null } : {}), replanning: true, replans: 1, totals: { ...r.totals, replans: r.totals.replans + 1 } }, "planning", at,
      human(v, "Manual replan", `Limits reset by a person. The Planner rewrites the plan.${said(reason)}`, at));
  }
  // A change after G2 goes through CI and QA again; a Goal Baseline changed after G1 is decided again at G1.
  const by = r.parkCause === "budget" || SYSTEM_STOPS.includes(r.parkCause) ? (r.from ?? RESUME[r.parkCause]) : r.parkCause === "changed" ? (r.from === "verified" ? "ci" : "g1") : RESUME[r.parkCause];
  // A run stopped while it was planned goes back to planning: code is never written before G1 (a gate refusal of the
  // Planner, Business Analyst or Solution Architect parks with RESUME "building", which would skip G1).
  const back: Stage = r.from === "planning" && by === "building" ? "planning" : by;
  return enter({ ...fresh, ...rebase, ...(r.turn && back !== r.from ? { turn: null } : {}) }, back, at, human(v, "Run resumed", `Limits reset by a person.${said(reason)}`, at));
}
