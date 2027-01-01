import { checkedAgentSettings, type AgentSettings } from "@starterkit/shared/aidlc/model";
import { planCheckDue } from "@starterkit/shared/aidlc/plan-check";
import { fieldsOf, planSummaryOf, shortPlan, type PlanSummary } from "@starterkit/shared/aidlc/plan-summary";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { projectProblem, viewerFor, type Act, type Project } from "@starterkit/shared/aidlc/members";
import { dockerState, opensAsPhone, phoneCheck, phoneKind, phoneTools, plansPhoneKind, toolsLine, type DockerState } from "./phone-app";
import { chosenKind } from "@starterkit/shared/aidlc/build-words";
import { asPlanned, choiceProblem, kindOf, plannedKind, recordStructure, RUN_STRUCTURE, structureCheck, structureMeets, structureProblem } from "./structure";
import { putTidied, tidyChange, type Tidied } from "./tidy";
import { STRUCTURE_FILE } from "@starterkit/shared/aidlc/structure";
import { ARTIFACTS, makeEvent, runDir, type EventInput, type EventKind, type RunEvent } from "@starterkit/shared/aidlc/events";
import { PRODUCT_MAX, type ProductFrom, type ProductPiece } from "@starterkit/shared/aidlc/product";
import { actorName } from "@starterkit/shared/aidlc/names";
import {
  POLICY, answerQuestion, withNote, askQuestion, costOverCap, effectApplied, effectRefused, isDeployEffect, isEnded, decideG3, decideRollback, deployReadiness, stagingChecked,
  productionChecked, releaseBlocked, blockReason, blockText, releaseAgainProblem, releaseSeat, decideReleaseAgain, versionInMain, newerLive, resumesRelease, deployCommandFailed, rollbackFailed, type DeployEffect, humanReview, decisionProblem, withBaseline, withEvidence, withModels, withReviewSha, buildReady, ciResult, decideG1, decideG2, decideParked, gateFailed, gateTimeout, intakeDone,
  kill, lockedTestsNamed, mergeConflicted, newRun, stepCostStopped, areaMissing, areaRefused, areaResolved, sharedTouched, pathChangeProblem, planReady, qaResult, rerouteReason, rerouteToFull, stepCutOff, stepInterrupted, stepRetried, systemStop, triaged, upgradeToFull, callFailed, planCheckDropped, type Meter, type Actor, type Agent, type Policy, type RunState, type ReviewLabel, type Viewer,
  pieceAgent, productAsks, productDoing, productPiece, productReady,
  planMisplaced, clashWarning, designsFirst, planAlsoChanges, planOnlyNames, type Area, DEPLOY_STAGES, PREVIEW_TITLES, withPlanSummary, planChecked, previewChecked, previewDeferred, previewStopped, designReady, ENDED_STAGES, hasScreenTask, plannedFiles, looseFiles, type Clash, LOCKFILES, mergeAfterSync, settleAgain, checkAgain, checkAgainProblem, checkAgainSeat, reviewReady, findsCause, rootCauseReady, syncedWithMain, rosterUpdate, securityResult, touchesHighRisk, turnOf, SEVERITIES, type ConditionalAgent,
} from "@starterkit/shared/aidlc/run";
import type { AgentInput, Agents, BuilderOut, DesignFile, PlannerOut, QaOut, SecurityFinding, PlanCheckOut, SecurityOut, WorkOut } from "./agents";
import { redactActivity } from "./activity";
import { CallFailed, ROLE_FN, rolesOf, StepCostLimit } from "./agents";
import { BROWSER_COMMAND, browserStopped, lastShots, pageNowDir, realBrowserCheck, screensDir, type BrowserCheck } from "./browser";
import { type CiCommand, ciPlan, provenBy, runChecks, TEST_FILE } from "./ci";
import { changedCode, flutterFrame, formatApp, keepPictures, untouchedFrame } from "./app-shape";
import { appChecks, appPlan, look, isAppTest, toolsHere, withoutApp, type Tools } from "./toolchain";
import { checkDeploy, deployStopped } from "./deploy-check";
import { heavy, lookAgain, onlyByHand, scanChange, type ChangeScanners } from "./security-change";
import { scanLive, type Zap } from "./security-live";
import { answersOn, type PortsFolder } from "./ports";
import { pagesToOpen, staticPageOf, staticPreview } from "./static-page";
import { evidenceOf, notCheckedOf, proofGiven, qaCriteriaOf, whatToTryOf } from "@starterkit/shared/aidlc/evidence";
import { DEPARTURES, departuresMarkdown, designDiffers, evidenceMarkdown, readDepartures, type EvidenceFacts } from "./evidence";
import { apply, builderMay, gate, under, undo, type GateRole } from "./gate";
import { patchesOf } from "./patch";
import { photoProblem, placePhotos, readPhotos } from "./photos";
import { attrsAt, blobHash, forgetWorktree, freeLocks, git, gitRun, halfMade, head, lineCounts, names, ORCHESTRATOR, PLAIN } from "./git";
import { afterChecks, cleanIgnored, dropIgnored, fileClock, holdIgnored, ignoredIn, withLocks } from "./leftovers";
import { asApproved, changedSince, retire, retiredLines, retiredProblem, spelledOut } from "./retired";
import { packagesChanged, prepOf, prepStopped, scriptsOf, stoppedAgain, stoppedBefore } from "./packages";
import { withMergeLock } from "./lock";
import { replaceFolder, scrubbedEnv } from "./proc";
import { bringFonts } from "./foundation";
import { newAnswers, type ProductResult } from "./product";
import { PRODUCT_PRD } from "./product-files";
import { exportCode, placeProduct, productIdea, productMoved, takeCurrent } from "./product-step";
import { rootCauseOf } from "./root-cause";
import { planScreens, SCREENS_FILE } from "./screens";
import { opened, takeScreens, type ScreensNow } from "./screens-now";
import { openOnServer, serverSettings } from "./server-pages";
import { isRunFile, lastRunOnMain, PROJECT_FILE, readProject, type ProjectConfig } from "./project";
import type { RunLog } from "@starterkit/shared/aidlc/metrics";
import { logEvents, recordWith, StaleWrite, withoutOpen, type RunStore } from "@starterkit/shared/aidlc/store";
import { sameTasks, taskList } from "@starterkit/shared/aidlc/tasks";
import type { CiRun } from "./ci";
import { FileRunStore, type EngineRecord } from "./store";
import { readinessOf, type Readiness, type ReleaseBlock } from "@starterkit/shared/aidlc/deploy";
import { answers, deployDir, dropWorktree, homeSecrets, isLoopback, isOwn, launch, portOf, previewFolder, readDeploy, readOwnerDeploy, readPreview, readReleaseDeploy, readPreviewSlot, readSlot, serveRun, stopOwn, stopRunPreview, takeSlot, worktree, writeSlot, type DeployRun, type Release, type Secrets, type Served, type Slot } from "./deploy";
import { liveTold, liveTree } from "./live-folder";
import { visibleText } from "./request-text";

/**
 * The Orchestrator as code (PRD §4.2, §8): it routes a run through the shared state machine, calls one agent per step,
 * runs CI and the deterministic gate, and applies what passed to the run branch `aidlc/run-<id>` with the run's artifacts.
 * People decide through decideG1, decideG2, answer, decideParked and killAll; a refused decision throws with the reason.
 * Nothing approves itself; an engine error parks or throws.
 *
 * Run state, decisions and events live in a RunStore, the only source of truth for them (design ruling E5.2b); git holds
 * code and artifacts only. Each step is applied to git first, with the run and its cost in the commit's trailers, then
 * saved with its events in one store write. A branch found ahead of its record holds a step whose save was lost: it is
 * undone and retried in the open (stepRetried), so nothing is applied twice and no cost is hidden. The event log goes into
 * the evidence bundle at G2 with its sha256, so a pull request stays auditable without the store.
 *
 * One working copy per target project: every call checks out the run's branch first. The kill switch lives in `home`, a
 * folder outside the target project that agents never see.
 */
export interface EngineOptions {
  dir: string;
  home: string;
  agents: Agents;
  policy?: Policy;
  now?: () => number;
  /** Gate SLA in ms; DEFAULT_GATE_SLA_MS when not given, so a run never waits forever. */
  gateSlaMs?: number;
  /** The kill switch file; `<home>/KILL` by default. A fleet shares one across its projects. */
  killFile?: string;
  /** Run numbers; this engine's own counter by default. A fleet gives every project one counter. */
  ids?: () => Promise<number>;
  /**
   * Members and their roles (PRD §4.3). With it, a person's role comes from the project, not from what the caller claims,
   * and the project must pass `projectProblem` (members.ts). Without it (tests, demos) the caller's viewer is trusted.
   */
  project?: Project;
  /**
   * The project's high-risk paths as set in the app (PRD §12.4 Settings); when given they replace the list in the
   * repository's `.aidlc/project.json` for triage layer 2. Not given: the repository's list, or the default.
   */
  highRiskPaths?: readonly string[];
  /** Where run state and events live; a FileRunStore under `<home>/runs` by default. */
  store?: RunStore<CiRun, QaOut>;
  /**
   * The conditional roles new runs may call (PRD §4.5, decision 26; six agents since PRD 1.06): Solution Architect, UI/UX
   * Designer, Security Engineer. None by default: each is [EKSPERIMEN] until measured against runs without it
   * (§4.5.4 point 3). Each must be a role the agents can play.
   */
  roles?: readonly ConditionalAgent[];
  /** The model and effort per agent a request starts with (PRD 19.7); it keeps them to its end, whatever this says later. For a
   * request that keeps none they are what its agents were made with, so its log says so. Absent: as always. */
  agentSettings?: AgentSettings;
  /**
   * The git remote `main` is pushed to right after a G2 merge (the owner's flow, 17 Dec 2026: G2 approved means merged and
   * pushed). Not given: the merge stays local. A failed push never undoes the merge: the run stays merged and logs "Push failed".
   */
  pushTo?: string;
  /**
   * The run's cost cap in USD, read before the check (PRD 0.64, decision 20 revised): a warning only. Past it the engine
   * logs "Over the cost cap" once and the run goes on. Not given: no check.
   */
  runCapUsd?: (r: RunState) => Promise<number>;
  /** The browser check after green CI, on the page `.aidlc/project.json` names (`browser.entry`) or the plain page the change is tried on; the real tool by default. */
  browserCheck?: BrowserCheck;
  /** Whether Docker is there, for a request that makes an app for phones (PRD 19.5 A-4). */
  docker?: () => Promise<DockerState>;
  /** Where Flutter, Gradle and the Android SDK are looked for; this computer's own by default. */
  tools?: Tools;
  /**
   * Where the project's deploy state lives (its servers' PIDs and checkouts, `secrets.json`): one folder per project, kept
   * after a run ends, since a release outlives its run. `home` by default; the API worker passes a project folder.
   */
  deployHome?: string;
  /**
   * Where this computer keeps two ports per project (`ports.ts`) and which are this one's: `<deployHome>/ports` by default.
   * A caller with several projects gives them one folder, so no two write the same port into their deploy settings.
   */
  ports?: PortsFolder;
  /** The scanners each change goes through after green CI, and a security report's findings with it (PRD 19.9, K-5 to K-7). Not given: none run. */
  scanners?: ChangeScanners;
  /** The deploy keys (kontrak G3 section 8): `<deployHome>/deploy/secrets.json` by default, filled in by a person; the worker puts the ones kept on the project's Settings before it. */
  secrets?: Secrets;
  /**
   * The project of this computer whose live app answers on a port, for a release that finds its address taken (PRD 19.6 R-2).
   * The engine knows no other project; the API worker does. Not given, or null: the card names the address only.
   */
  projectOnPort?: (port: number) => Promise<{ id: string; name: string } | null>;
  /** Right before a release changes production, once nothing stands in its way. One that throws fails the step, and nothing has changed. */
  onRelease?: () => Promise<void>;
  /** How long the deploy waits between two health checks, in ms; 1,000 by default. */
  deployPollMs?: number;
  /**
   * Runs the automatic checks through a slot the caller owns (keputusan 14: one CI at a time across projects; the fleet
   * shares one between its engines). Not given: the checks run at once.
   */
  ciSlot?: <T>(f: () => Promise<T>) => Promise<T>;
  /**
   * What an agent does while its step runs, block by block, for a live view outside the agent's process (PRD 12.11, pesanan
   * A5). Every block is censored first (`redactActivity`: secrets, tokens, personal data). It is not a run event: nothing
   * is logged and `seq` does not move. A listener that throws is ignored, so a closed stream never fails a step.
   */
  onActivity?: (runId: number, actor: Agent, line: string) => void;
  /**
   * A folder for one working folder per run, each a git worktree on its run branch (kontrak-agent-0.79 section 4, pesanan
   * B3), so runs of one project work at the same time; dropped when its run ends. Not given: every run works in `dir`, one
   * at a time (the terminal trials).
   */
  worktrees?: string;
  /**
   * Runs each time a run's folder is made ready (clean, on its branch, made again when it was missing), before anything in
   * the step reads it: the API writes the request's attached files there (F-A7), so an agent never works without them in
   * a folder made again inside its step. A hook that throws fails the step. Not given: nothing runs.
   */
  onPrepared?: (runId: number, dir: string) => Promise<void>;
  /** The pictures of the design approved with a run's plan (a new app in Figma), for the Software Engineer and QA. Not given: none. */
  approvedDesign?: (runId: number) => Promise<DesignFile[]>;
  /**
   * Aborted when a person stops the work while a step is under way (the API worker watches for it). The agent, the plan check
   * or the project's checks at work end at once and nothing of them is kept: the run stays where it was, and `more` says the
   * step is still to do. A decision's effect (a merge, a deploy step) is always finished. Not given: every step runs to its end.
   */
  signal?: AbortSignal;
}
/** A run being worked on: its record, the events not saved yet, and the seq it was read at. */
interface State extends EngineRecord { pending: RunEvent[]; readSeq: number; fresh: boolean }
type AgentOut = PlannerOut | QaOut | WorkOut | SecurityOut;
/**
 * The gate each agent's change goes through (the Planner's replan has its own). The Security Engineer only reads, like QA.
 * The two roles retired by PRD 1.06 are never called (`call` refuses them); read-only, should an old run still name one.
 */
const GATE_ROLE: Record<Agent, GateRole> = {
  Planner: "planner", Builder: "builder", QA: "qa", BusinessAnalyst: "qa", Architect: "architect", Designer: "designer", TestAutomation: "qa", Security: "qa",
};
const TRAILER = /^Aidlc-Run: (\d+)\s*$[\s\S]*?^Aidlc-Cost: ([\d.]+)\s*$/m;
/** [TBD] in the PRD (§6 gate timeouts): 24 hours, the engine's own default until the owner sets one. */
export const DEFAULT_GATE_SLA_MS = 24 * 3_600_000;
const branch = (id: number) => `aidlc/run-${id}`;
/** The Goal Baseline's version: its full sha256, what G1 binds and the lock compares (design ruling on WB 4, condition 1). */
const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");
/** The folders the Software Engineer may write in: the run's own area and the ones its approved plan also changes. */
const writable = (area: Area, also: readonly Area[] = []): Area => ({ ...area, paths: [...area.paths, ...also.flatMap((a) => a.paths)] });
/** The System Analyst's documents that name files, for the G1 card's warnings. Never for what a run may write: a document may name
 * a file to leave alone, only tasks.md says what is changed. */
const PLAN_DOCS = [ARTIFACTS.goalBaseline, ARTIFACTS.planSummary, ARTIFACTS.spec, ARTIFACTS.plan, ARTIFACTS.tasks];
/** The most diff the Security Engineer's and the QA Engineer's prompts carry. */
const DIFF_MAX = 60_000;
/** security-review.md (PRD §5.3): findings per level in plain words, and the same findings as data for the evidence bundle. */
function securityMarkdown(f: SecurityFinding[]): string {
  const rows = ["Critical", "High", "Medium", "Low"].flatMap((l) => f.filter((x) => x.level === l).map((x) => `- **${l}**: ${x.title}${x.file ? ` (\`${x.file}\`)` : ""}. ${x.advice}`));
  return `# Security review\n\n${rows.length ? rows.join("\n") : "No finding."}\n\nMedium and up go back to the Software Engineer; Low findings are notes for G2.\n\n<!-- findings: ${JSON.stringify(f)} -->\n`;
}

/**
 * A version live with no process the engine started (a deploy script put it there and exited): it answers until replaced. One
 * whose server is only gone (a rollback that failed) says `script: false`: whoever answers on its address is another program.
 */
const scriptLive = (sl: Slot | null): boolean => !!sl?.sha && sl.pid == null && sl.script !== false;

/** The project's main branch, always by its full name: a tag an agent names "main" never stands in for it. */
const MAIN = "refs/heads/main";

export class Engine {
  private readonly o: Required<Omit<EngineOptions, "ids" | "project" | "store" | "highRiskPaths" | "roles" | "pushTo" | "runCapUsd" | "deployHome" | "ciSlot" | "onActivity" | "worktrees" | "onPrepared" | "agentSettings" | "approvedDesign" | "projectOnPort" | "onRelease" | "signal" | "scanners">> & Pick<EngineOptions, "ids" | "project" | "highRiskPaths" | "roles" | "pushTo" | "runCapUsd" | "ciSlot" | "onActivity" | "worktrees" | "onPrepared" | "agentSettings" | "approvedDesign" | "projectOnPort" | "onRelease" | "signal" | "scanners">;
  private readonly deployHome: string;
  private readonly store: RunStore<CiRun, QaOut>;
  constructor(o: EngineOptions) {
    this.o = { policy: POLICY, now: Date.now, gateSlaMs: DEFAULT_GATE_SLA_MS, killFile: path.join(o.home, "KILL"), browserCheck: realBrowserCheck, docker: () => dockerState(), tools: toolsHere(), secrets: homeSecrets(o.deployHome ?? o.home), deployPollMs: 1_000,
      ports: { dir: path.join(o.deployHome ?? o.home, "ports"), project: path.basename(o.deployHome ?? o.home) }, ...o };
    this.deployHome = o.deployHome ?? o.home;
    mkdirSync(o.home, { recursive: true });
    this.store = o.store ?? new FileRunStore(path.join(o.home, "runs"));
    const can = rolesOf(o.agents), missing = (o.roles ?? []).filter((r) => !can.includes(r));
    if (missing.length) throw new Error(`These agents cannot play ${missing.join(", ")}.`);
  }
  private get killFile() { return this.o.killFile; }
  private get killed() { return existsSync(this.o.killFile); }
  /** A person stopped the work (`signal`). */
  private get stopped() { return this.o.signal?.aborted === true; }
  /** The runs of this project, oldest first. */
  runs(): Promise<number[]> { return this.store.ids(); }
  /** A run's working folder: its own git worktree when `worktrees` is set, else the project's one working copy. */
  private wd(id: number) { return this.o.worktrees ? path.join(this.o.worktrees, `run-${id}`) : this.o.dir; }
  private file(id: number, name: string) { return path.join(this.wd(id), runDir(id), name); }

  // ------------------------------------------------------------ state in the store, code on the run branch

  /**
   * The run's folder on its branch, clean: what a step found there that git does not hold is thrown away. With `worktrees`
   * the folder is the run's own worktree, made from the branch when missing; the project's own working copy is then left
   * alone, but for letting go of this run's branch if it is checked out there (git refuses one branch in two folders).
   */
  private async prepare(id: number) {
    const wd = this.wd(id);
    // A folder whose git link is gone (pruned, half removed) is made again rather than failing every step.
    const broken = async () => !existsSync(path.join(wd, ".git")) || halfMade(wd) || (await gitRun(["rev-parse", "--git-dir"], wd)).exit !== 0;
    if (this.o.worktrees && (await broken())) {
      mkdirSync(this.o.worktrees, { recursive: true });
      rmSync(wd, { recursive: true, force: true });
      await forgetWorktree(this.o.dir, wd);
      if ((await gitRun(["symbolic-ref", "-q", "HEAD"], this.o.dir)).out.trim() === `refs/heads/${branch(id)}`) await git(this.o.dir, "checkout", "-q", "--detach");
      await git(this.o.dir, "worktree", "add", "-q", wd, branch(id));
    }
    if (this.o.worktrees) await freeLocks(wd, branch(id));
    await git(wd, "reset", "-q", "--hard");
    await git(wd, "clean", "-q", "-fd");
    // Ignored files too in the run's own folder; the project's own working copy may hold a person's (`.env`, a build).
    if (this.o.worktrees) await cleanIgnored(wd);
    await git(wd, "checkout", "-q", branch(id));
    await this.o.onPrepared?.(id, wd);
  }
  /**
   * After a merge moved main: a working copy that has main checked out (the project's own, where a person may look) is
   * brought along, file by file, so it does not look like it undid the merge. One with changes of its own is left as it is.
   */
  private async mainMoved(from: string, to: string) {
    if ((await gitRun(["symbolic-ref", "-q", "HEAD"], this.o.dir)).out.trim() !== "refs/heads/main") return;
    // Stale file times would make unchanged files look edited, and read-tree would then leave them as they were.
    await gitRun(["update-index", "-q", "--refresh"], this.o.dir);
    await gitRun(["read-tree", "-m", "-u", from, to], this.o.dir);
  }
  async load(id: number): Promise<RunState> { return (await this.state(id)).run; }
  private async record(id: number): Promise<EngineRecord> {
    const rec = await this.store.load(id);
    if (!rec) throw new Error(`Run ${id} does not exist.`);
    return rec;
  }
  /** Reads a run from the store, without touching git: safe while another call works in this project. */
  async peek(id: number): Promise<RunState> { return (await this.record(id)).run; }
  /**
   * What changed on a run after a time (`at`, ms) or a sequence number (`seq`), from the store. Lines that do not parse
   * are left out, never guessed, and counted.
   */
  async since(id: number, after: { at?: number; seq?: number }): Promise<{ events: RunEvent[]; refused: number }> {
    await this.record(id);
    return this.store.events(id, after);
  }
  /** An Orchestrator event that changes nothing in the run (it waited in the queue, for instance). */
  async note(id: number, kind: EventKind, title: string, text: string): Promise<void> {
    const s = await this.state(id);
    this.sync(s);
    this.push(s, "Orchestrator", kind, title, text);
    await this.save(s, title);
  }
  private async state(id: number): Promise<State> {
    const rec = await this.record(id);
    const s: State = { ...rec, pending: [], readSeq: rec.seq, fresh: false };
    if (rec.run.applying?.kind === "start") return s; // its branch may not exist yet: applyEffect makes it
    if (!rec.base && isEnded(rec.run)) return s; // refused before its branch was made (an area the settings do not hold)
    // An ended run is read without making its folder again; a save that follows (a review label, a rollback) makes it.
    if (this.o.worktrees && isEnded(rec.run) && !existsSync(path.join(this.wd(id), ".git"))) return s;
    await this.prepare(id);
    await this.recover(s);
    return s;
  }
  /**
   * Git is checked before anything is applied: commits on the run branch past the recorded head that the Orchestrator made
   * for this run (its trailers say so) are a step whose save was lost. They are undone and the run logs "Step retried"
   * with their cost. A commit made by anyone else is left for the gate and the decision checks to judge. An agent step
   * saved as started with nothing of it in git was interrupted: "Step interrupted, cost unknown", and the run's cost becomes
   * a lower bound (design ruling E5.2b).
   */
  private async recover(s: State) {
    const { open } = s;
    if (!(await this.recoverCommits(s)) && open) s.run = stepInterrupted(s.run, this.o.now(), open.agent, open.attempt);
    Object.assign(s, withoutOpen(s));
  }
  private async recoverCommits(s: State): Promise<boolean> {
    if ((await head(this.wd(s.run.id))) === s.head) return false;
    const shas = (await git(this.wd(s.run.id), "rev-list", `${s.head}..HEAD`)).out.trim().split(/\r?\n/).filter(Boolean);
    const bodies = await Promise.all(shas.map(async (c) => (await git(this.wd(s.run.id), "log", "-1", "--format=%B", c)).out));
    const ours = bodies.map((b) => b.match(TRAILER)).filter((m) => m && Number(m[1]) === s.run.id);
    if (!shas.length || ours.length !== shas.length) return false;
    await git(this.wd(s.run.id), "reset", "-q", "--hard", s.head);
    s.run = stepRetried(s.run, this.o.now(), ours.reduce((n, m) => n + Number(m![2]), 0), shas.length);
    return true;
  }
  /** Adds the run's new log entries to the pending events, in order, before any event recorded after them. */
  private sync(s: State) {
    const out = logEvents(s);
    s.pending.push(...out.events);
    s.seq = out.seq;
    s.logged = out.logged;
  }
  private push(s: State, actor: Actor, kind: EventKind, title: string, text: string, extra: Partial<EventInput> = {}) {
    s.pending.push(makeEvent({ run: s.run.id, seq: ++s.seq, at: this.o.now(), actor, kind, title, text, policyVersion: s.run.policyVersion, ...extra }));
  }
  /**
   * Applies what passed to the run branch (the Orchestrator's commit, with the run and the step's cost as trailers), then
   * saves the record and its events to the store in one write.
   */
  private async save(s: State, message: string) {
    // The run's test server lives while it waits at G2 (kontrak-agent-0.79 section 5): it stops however the run leaves.
    if (s.run.stage !== "verified") {
      const left = readPreviewSlot(this.deployHome, s.run.id);
      if (s.run.preview || (left && !left.stuck)) await this.stopPreview(s);
    }
    const cost = s.run.log.slice(s.logged).reduce((n, e) => n + (e.cost ?? 0), 0);
    this.sync(s);
    // A run refused before its branch was made (an area main no longer holds) has nothing in git: only the store is written.
    const branchless = this.o.worktrees && !existsSync(path.join(this.wd(s.run.id), ".git")) && !s.base;
    if (!branchless) {
      if (this.o.worktrees && !existsSync(path.join(this.wd(s.run.id), ".git"))) await this.prepare(s.run.id);
      const before = await head(this.wd(s.run.id));
      const after = await apply(this.wd(s.run.id), `aidlc run ${s.run.id}: ${message}\n\nAidlc-Run: ${s.run.id}\nAidlc-Seq: ${s.readSeq}\nAidlc-Cost: ${cost}`);
      if (after !== before) this.push(s, "Orchestrator", "apply", "Applied to the run branch", `${branch(s.run.id)} at ${after.slice(0, 7)}: ${message}`);
      s.head = after;
    }
    const { pending, readSeq, fresh, ...rec } = s;
    if (fresh) await this.store.create(rec, pending);
    else await this.store.save(rec, pending, readSeq);
    s.pending = [];
    s.readSeq = s.seq;
    s.fresh = false;
    // An ended run's folder goes (its branch stays); it is made again from the branch should a person act on the run later.
    if (this.o.worktrees && isEnded(s.run) && !branchless) await dropWorktree(this.o.dir, this.wd(s.run.id));
  }

  // ------------------------------------------------------------ opening and moving a run

  /** `o.area`: the area the request names (contract 0.79 section 3.2), an id in the project's settings; absent or "app": the whole app. */
  async submit(v: Viewer, title: string, text: string, o: { area?: string; designFirst?: boolean; product?: ProductFrom; fixes?: RunState["fixes"] } = {}): Promise<RunState> {
    if (existsSync(this.killFile)) throw new Error("The kill switch is active: no new run starts.");
    if (this.o.project) {
      const problem = projectProblem(this.o.project);
      if (problem) throw new Error(problem);
    }
    v = this.as(v, "request", null);
    if (v.role !== "Owner") throw new Error(`Only an Owner opens a run. You act as ${v.role}.`);
    const asked = newRun({ id: 0, title, text, requester: v.person, at: 0, ...(o.area ? { area: o.area } : {}) }).areaId;
    if (asked && !(await readProject(this.o.dir)).areas.some((a) => a.id === asked)) throw new Error(`The area ${asked} is not in this project's settings.`);
    const id = this.o.ids ? await this.o.ids() : Math.max(await lastRunOnMain(this.o.dir), ...(await this.store.ids())) + 1;
    // The run starts with its branch to create, the same effect a run made through the API waits for (Option A).
    const run = { ...newRun({ id, title, text, requester: v.person, at: this.o.now(), ...(this.o.agentSettings ? { agentSettings: checkedAgentSettings(this.o.agentSettings) } : { models: this.o.agents.models }), policy: this.o.policy, roles: this.o.roles, ...(asked ? { area: asked } : {}), ...(o.designFirst ? { designFirst: true } : {}), ...(o.fixes ? { fixes: o.fixes } : {}), ...(o.product ? { product: o.product } : {}) }), applying: { kind: "start" as const } };
    const s: State = {
      run, base: "", lockedAt: "", head: "", seq: 0, logged: 0, attempts: {}, open: null, findings: [], lastCi: null, lastQa: null, effort: {},
      exported: null, pending: [], readSeq: 0, fresh: true,
    };
    await this.applyEffect(s);
    return s.run;
  }

  /** Runs agent and system steps until a person is needed, the run ended or a person stopped the work; applies gate SLAs. */
  async advance(id: number): Promise<RunState> {
    for (let guard = 0; guard < 60; guard++) {
      const out = await this.step(id);
      if (!out.more || this.stopped) return out.run;
    }
    throw new Error(`Run ${id} did not settle after 60 steps.`);
  }

  /**
   * One unit of work, saved before it returns: a pending effect, a gate past its SLA, or the stage's next move (WB 5: one
   * worker job runs one step). `more` says whether another step has work; false while the run waits for a person or ended.
   */
  async step(id: number): Promise<{ run: RunState; more: boolean }> {
    const s = await this.state(id);
    const r = s.run, now = this.o.now(), sla = this.o.gateSlaMs;
    // A deploy step under way is never cut off by the kill switch (kontrak G3 section 3): only a readiness check not yet
    // run waits. An ended run still stops its test server, and a live run still rolls back.
    const underWay = isDeployEffect(r.applying) && !(r.applying.kind === "staging" && !r.applying.ready);
    if (isEnded(r) || (this.killed && !underWay)) return { run: r, more: false };
    // Parked, a decision not applied yet waits as well: the person may close the run or ask for a new plan instead.
    if (r.stage === "parked" && !isDeployEffect(r.applying)) return { run: r, more: false };
    // Stopped before anything of it began: nothing starts. A lost save found just now (`recover`) is still written down.
    if (this.stopped && !isDeployEffect(r.applying)) {
      if (r.log.length > s.logged) await this.save(s, r.log.at(-1)!.title);
      return { run: r, more: true };
    }
    if (r.applying) { const moved = await this.applyEffect(s); return { run: s.run, more: moved !== false }; }
    // Resumed at G2 (a G2 timeout parked it and stopped its test server): a new test server for the requester (section 5),
    // once: any outcome logs one of PREVIEW_TITLES. A project without one changes nothing and goes on to the gate's clock.
    const resumed = r.log.findLastIndex((e) => e.title === "Run resumed");
    if (r.stage === "verified" && !r.preview && resumed >= 0 && resumed > r.log.findLastIndex((e) => PREVIEW_TITLES.includes(e.title))) {
      await this.startPreview(s);
      if (s.run !== r) { await this.save(s, s.run.log.at(-1)?.title ?? "test server"); return { run: s.run, more: false }; }
    }
    // A gate past its SLA is escalated to the project Admin, then parked after a second SLA (PRD §4.4).
    const due = r.at + sla * (r.escalated ? 2 : 1);
    if ((r.stage === "g1" || r.stage === "needsInput" || r.stage === "verified") && now >= due) {
      s.run = gateTimeout(r, due);
      await this.save(s, "gate timeout");
      return { run: s.run, more: true };
    }
    if (this.o.agents.planCheck && planCheckDue(r)) {
      const { done, spent } = await this.planCheck(s, this.o.agents.planCheck);
      try { await this.save(s, "plan check"); } catch (e) {
        if (e instanceof StaleWrite) await this.keepCheckCost(id, spent);
        throw e;
      }
      return { run: s.run, more: !done };
    }
    if (r.stage === "intake") {
      if (r.fixes && !r.fixes.looked && this.o.scanners) {
        await this.lookAtFixes(s, r.fixes, this.o.scanners);
        if (this.stopped) return { run: r, more: true };
      }
      if (s.run.fixes) await this.handOver(s, s.run.fixes);
      s.run = intakeDone(s.run, this.o.now());
    }
    else if (r.stage === "triage") s.run = triaged(r, now);
    else if (r.stage === "ci") await this.ci(s);
    else if (r.stage === "planning" && r.product) {
      await this.productStep(s);
      if (this.o.runCapUsd) s.run = costOverCap(s.run, await this.o.runCapUsd(s.run), this.o.now());
    } else if (r.stage === "planning" || r.stage === "building" || r.stage === "qa") {
      await this.agentStep(s);
      // PRD 0.64: past the run's cap the run goes on; the log says so once (the worker tells the Owner and Admin).
      // Stamped after the step's own lines, so the log reads in time order.
      if (this.o.runCapUsd) s.run = costOverCap(s.run, await this.o.runCapUsd(s.run), this.o.now());
    } else return { run: r, more: false };
    await this.save(s, s.run.log.at(-1)?.title ?? s.run.stage);
    return { run: s.run, more: true };
  }

  /**
   * The plan check while the plan waits for its approval (PRD 12.13 item 4). It only suggests: a check that fails, or gives
   * nothing usable, is said once and the approval goes on; whatever it left in the working folder is undone. A person who
   * decides meanwhile wins: the save then meets a newer record, which only gets what the check cost (`keepCheckCost`), and
   * the next step finds nothing left to check. `done` false when it was cut off: it is still to do. `spent` null: nobody
   * knows what it cost.
   */
  private async planCheck(s: State, check: NonNullable<Agents["planCheck"]>): Promise<{ done: boolean; spent: Meter | null }> {
    const r = s.run, wd = this.wd(r.id), base = await head(wd), t0 = performance.now(), kind = await kindOf(wd, r, runDir(r.id), (await readProject(wd)).lockedPaths);
    let out: PlanCheckOut;
    try {
      out = await check.call(this.o.agents, { run: r, dir: wd, runDir: runDir(r.id), ...(kind ? { kind } : {}), attempt: 1, findings: [], ci: null, ports: this.o.ports, signal: this.o.signal });
    } catch (e) {
      const paid = e instanceof CallFailed ? e.meter : null;
      if (this.stopped && (!paid || paid.lost)) {
        await undo(wd, base);
        s.run = stepCutOff(r, this.o.now(), null);
        return { done: false, spent: null };
      }
      out = { meter: paid ?? { cost: 0, ms: 0 }, check: null };
    }
    await undo(wd, base);
    const at = this.o.now(), spent = out.meter.lost ? null : { cost: out.meter.cost, ms: Math.max(out.meter.ms, Math.round(performance.now() - t0)) };
    s.run = planChecked(spent ? r : callFailed(r, at, null, 1, null), out.check, at, spent);
    return { done: true, spent };
  }
  /** The run changed while the plan check was at work: that change stands, and gets what the check cost. The store only; git is left alone. */
  private async keepCheckCost(id: number, spent: Meter | null): Promise<void> {
    for (let tries = 3; tries > 0; tries--) {
      const rec = await this.record(id), run = planCheckDropped(rec.run, this.o.now(), spent);
      if (run === rec.run) return;
      const out = recordWith(rec, run);
      try { return await this.store.save(out.record, out.events, rec.seq); } catch (e) { if (!(e instanceof StaleWrite)) throw e; }
    }
  }

  private async ci(s: State) {
    const base = await head(this.wd(s.run.id)), read = await readProject(this.wd(s.run.id));
    const wd = this.wd(s.run.id), acceptance = await this.acceptance(wd, read), plan = ciPlan(read.ci, acceptance, await names(wd, "ls-files"), scriptsOf(wd));
    // An app in Flutter or Kotlin has tools of its own: what they run is taken out here and follows after the other checks.
    const added = await names(wd, "diff", "--name-only", "--no-renames", "--diff-filter=A", `${s.base}..HEAD`), app = appPlan(await phoneKind(wd, base), read.ci, acceptance, added), rest = app?.rest ?? read.ci, prep = prepOf(wd, rest), cfg = { ...read, ci: app ? withoutApp(plan.commands, app) : plan.commands };
    // What a check of its own ran is only seen in its output: the tests of this change it does not name are told to QA.
    const mine = plan.unsure ? (await names(wd, "diff", "--name-only", "--diff-filter=AM", `${s.base}..HEAD`)).filter((f) => TEST_FILE.test(f) && !isRunFile(f)) : [];
    // What the change looks like as code (PRD 19.4 S-4): tidied once the packages are in, so everything after sees it as it will stand.
    const generated = async (files: string[]) => (await this.generated(wd, s.base, files)).files, looked = { base: s.base, head: base, locked: read.lockedPaths, generated };
    let tidied: Tidied | null | undefined;
    const formats: CiCommand[] = [];
    const ready = async () => {
      if (tidied !== undefined) return;
      tidied = await tidyChange(wd, { ...looked, signal: this.o.signal });
      if (tidied) formats.push(tidied.command);
      if (!app || this.stopped) return;
      const shaped = await formatApp(wd, app.kind, { base: s.base, files: await changedCode(wd, s.base, base, read.lockedPaths, generated), own: app.own, tools: this.o.tools, signal: this.o.signal });
      if (!shaped) return;
      formats.push(shaped.command);
      tidied = { ...shaped, files: new Map([...tidied?.files ?? [], ...shaped.files]) };
    };
    const { ci, stopped } = await (this.o.ciSlot ?? (<T>(f: () => Promise<T>) => f()))(async () => {
      const ci = await runChecks(wd, cfg, prep, { base: s.base, head: base, signal: this.o.signal, watch: mine, locked: acceptance, own: !!this.o.worktrees,
        ci: rest, extra: plan.extra, ...(plan.unrun ? { unrun: plan.unrun } : {}), ready, stopped: (why) => stoppedBefore(why, s.run.log) }), setup = ci.setup ?? [];
      delete ci.setup;
      delete ci.rewrote;
      const last = ci.commands.at(-1);
      if (ci.broken && last && stoppedAgain(ci.broken, s.run.log, await packagesChanged(wd, s.base, "HEAD"))) {
        last.tail = `${last.tail}\n${ci.broken} It did so before on this same version, so it is the change that has to answer for it: ${ci.broken.startsWith("Building ") ? "look for a build that waits or watches" : "look at the packages it adds, for one that is not there or asks for a sign-in"}.`;
        delete ci.broken;
      }
      let broken = ci.broken;
      if (last && ci.pass && ci.unseen?.length) last.tail = `${last.tail}\nNOTE The project's own check decides which tests run, and its output does not name these of this change: ${ci.unseen.slice(0, 20).join(", ")}. A test nobody saw run proves nothing.`;
      if (last && ci.pass && setup.length) last.tail = `${last.tail}\nNOTE This change also changes how the tests are run: ${setup.slice(0, 20).join(", ")}. Check that this skips or replaces nothing the locked acceptance tests look at.`;
      delete ci.unseen;
      delete ci.broken;
      if (app && ci.pass && !broken && !this.stopped) {
        const its = await appChecks(wd, app, { base: s.base, own: !!this.o.worktrees, tools: this.o.tools, locked: acceptance, lockedPaths: read.lockedPaths, signal: this.o.signal,
          changed: await names(wd, "diff", "--name-only", "--no-renames", `${s.base}..HEAD`), added });
        ci.commands.push(...its.commands);
        ci.ms += its.ms;
        ci.pass = its.pass;
        if (its.untried) ci.untried = its.untried;
        if (its.broken && stoppedAgain(its.broken, s.run.log)) ci.commands.at(-1)!.tail += `\n${its.broken} It did so before on this same version, so it is the change that has to answer for it: look for a test or a build that waits.`;
        else broken = its.broken;
      }
      // In the same round as what the tests found, so one try can repair both.
      const code = [await structureCheck(wd, { ...looked, approved: s.lockedAt || s.base, runDir: runDir(s.run.id), ...(tidied ? { tidied: tidied.files } : {}) }), ...formats, await phoneCheck(wd, s.base, "HEAD")].filter((c) => !!c);
      ci.commands.unshift(...code);
      ci.ms += code.reduce((n, c) => n + c.ms, 0);
      ci.pass &&= code.every((c) => c.exit === 0);
      if (!ci.pass) return { ci, stopped: broken ? prepStopped(broken) : null };
      if (tidied) putTidied(wd, tidied.files);
      // The page as a person sees it and new deploy settings, only once the tests are green: a red round already goes back to
      // the Software Engineer. Both in one round, so one try can repair what both found.
      const sha = await withLocks(wd, s.base, base, [...tidied?.files.keys() ?? []]);
      // An app that could not be built here cannot be started here either, and no agent could repair that.
      const stopped = ci.untried ? null : (await this.openPages(s, ci, sha, cfg.browser?.entry)) ?? (await this.tryDeploy(s, ci, sha));
      if (ci.untried) rmSync(screensDir(this.o.home, s.run.id), { recursive: true, force: true });
      else if (app?.kind === "kotlin" && !stopped && ci.pass) await keepPictures(wd, screensDir(this.o.home, s.run.id));
      if (!stopped && ci.pass && this.o.scanners && !this.stopped) {
        await this.scanned(s, ci, base, sha, this.o.scanners, read);
        // It takes minutes, so only where an attack from outside matters; an ordinary request does not wait for it.
        const live = !ci.untried && (Boolean(s.run.fixes) || Boolean(ci.security?.found.some(heavy)) || (await this.touchesRisk(s, cfg)));
        if (live && ci.pass && this.o.scanners.zap && !this.stopped) await this.scannedLive(s, ci, sha, this.o.scanners.zap);
      }
      return { ci, stopped };
    });
    // What the checks left in the folder is no part of the change: it passed no gate.
    await afterChecks(this.wd(s.run.id), s.base, base, ci.pass && !this.stopped);
    if (tidied && !this.stopped) putTidied(wd, tidied.files);
    // Cut off: no round, whatever it says. The checks cost nothing, so all of them run again once the run goes on.
    if (this.stopped) return;
    // The Software Engineer cannot see why a file it wrote is missing: said where it reads what failed.
    const last = ci.commands.at(-1);
    if (!ci.pass && s.leftOut?.length && last) last.tail = `${last.tail}\nThe project's .gitignore leaves these files out, so they are not part of the change and were not there: ${s.leftOut.slice(0, 20).join(", ")}.`.trim();
    this.sync(s);
    for (const c of ci.commands) this.push(s, "CI", "command", `${c.notRun ? "Did not run" : "Ran"} ${c.command}`, c.tail.slice(-2000), { command: c.command, ...(c.notRun ? {} : { exit: c.exit }), ms: c.ms });
    // The result is stamped after the lines that say what ran, so the log reads in time order (not when the step began).
    const done = this.o.now();
    s.lastCi = ci;
    if (stopped) { s.run = systemStop(s.run, "stepFailed", stopped, done); return; }
    if (ci.pass && s.run.roles?.includes("Security")) {
      // The Security Engineer's trigger (PRD §4.5.1): the run's diff touches a high-risk path, read after green CI.
      // So do a new weakness the scanners see, and a request that fixes a security report's findings (PRD 19.9, K-5 and K-7).
      const risky = await this.touchesRisk(s, cfg), fresh = Boolean(ci.security?.found.some(heavy)), fixes = Boolean(s.run.fixes);
      s.run = rosterUpdate(s.run, "Security", risky || fresh || fixes, done, fixes ? "securityFix" : fresh ? "newFinding" : "highRiskPath");
    }
    s.run = ciResult(s.run, ci.pass, done, ci.ms, this.o.policy, ci.untried, this.o.agentSettings?.Builder?.effort);
    // Checked again, and the tools are still missing: it waits for the final approval as before, its test server with it.
    if (s.run.stage === "verified" && !s.run.applying) await this.startPreview(s);
  }

  /**
   * The change's pages in a real browser: what the project's settings name, else the page the change is tried on, and the
   * states its plan names. Adds its line to the round. Not null: why the run stops, when the settings ask for this check and
   * it cannot run here. On a page nobody named the round then stays green, and its line tells QA that nobody opened it.
   * A project with a server of its own has them opened there (`server-pages.ts`), with the example data its start command puts in.
   */
  private async openPages(s: State, ci: CiRun, sha: string, named?: string): Promise<string | null> {
    const wd = this.wd(s.run.id), out = screensDir(this.o.home, s.run.id), to = await pagesToOpen(wd, s.base, named);
    // Against the commit this run is measured by, as the deploy check does: main may have other settings by now.
    const server = await serverSettings(this.o.dir, s.base, sha), said: string[] = [];
    if (server) {
      const plan = await planScreens(wd, runDir(s.run.id), true), guessed = !named;
      const b = await openOnServer({ repo: this.o.dir, home: this.deployHome, id: s.run.id, dir: wd, out, pollMs: this.o.deployPollMs, signal: this.o.signal, check: this.o.browserCheck, sha, settings: server, before: s.base,
        also: [...(to?.entry ? [to.entry] : []), ...(to?.also ?? [])], screens: plan.screens, notes: plan.problems, guessed, phone: await opensAsPhone(this.o.dir, sha) });
      if (!("instead" in b)) {
        if (!b.shots.length) rmSync(out, { recursive: true, force: true });
        ci.commands.push(b.command);
        ci.ms += b.command.ms;
        if (b.broken !== undefined && guessed) return null;
        ci.pass = b.pass;
        return b.broken === undefined ? null : browserStopped(b.broken);
      }
      if (b.instead) said.push(b.instead);
    }
    if (!to?.entry) rmSync(out, { recursive: true, force: true }); // an earlier version's pictures are not this one's
    if (!to) {
      if (said.length) ci.commands.push({ command: `${BROWSER_COMMAND} (the app on its own server)`, exit: 0, ms: 0, tail: said.map((n) => `NOTE ${n}`).join("\n") });
      return null;
    }
    const lost = to.lost && `The project's settings name ${to.lost} for the browser check, ${to.removed ? "and this change took that page away" : "and the project has no such page"}`;
    if (!to.entry) {
      ci.commands.push({ command: `${BROWSER_COMMAND} (${to.lost})`, exit: to.removed ? 1 : 0, ms: 0, tail: to.removed ? `PROBLEM ${lost}: put it back.` : `NOTE ${lost}, so nothing was opened.` });
      ci.pass = !to.removed;
      return null;
    }
    const plan = await planScreens(wd, runDir(s.run.id));
    const b = await this.o.browserCheck(wd, to.entry, out, { also: to.also, screens: plan.screens, guessed: to.guessed, before: s.base, notes: [...said, ...(lost ? [`${lost}: ${to.entry} was opened instead.`] : []), ...plan.problems] }, this.o.signal);
    ci.commands.push(b.command);
    ci.ms += b.command.ms;
    if (b.broken !== undefined && to.guessed) return null;
    ci.pass = b.pass;
    return b.broken === undefined ? null : browserStopped(b.broken);
  }

  /**
   * Pictures of the page as the project has it now, for the UI/UX Designer, who designs before any check of the run: the page
   * the settings name, else the one the plan's files are about. None when there is no page to open, or no browser: they
   * only help the design, so nothing here stops the run or counts against it.
   */
  private async pageNow(id: number, named?: string): Promise<string[]> {
    const wd = this.wd(id), to = await pagesToOpen(wd, "HEAD", named, plannedFiles(this.planHere(id))), sha = await head(wd);
    const server = await serverSettings(this.o.dir, MAIN, sha);
    if (server) {
      const b = await openOnServer({ repo: this.o.dir, home: this.deployHome, id, dir: wd, out: pageNowDir(this.o.home, id), pollMs: this.o.deployPollMs, signal: this.o.signal, check: this.o.browserCheck, sha, settings: server, before: null,
        also: to?.entry ? [to.entry, ...to.also] : [], notes: [], guessed: true, phone: await opensAsPhone(this.o.dir, sha) });
      if ("shots" in b && b.shots.length) return b.shots;
    }
    if (!to?.entry) return [];
    const b = await this.o.browserCheck(wd, to.entry, pageNowDir(this.o.home, id), { also: to.also, guessed: to.guessed }, this.o.signal);
    return b.broken === undefined ? b.shots : [];
  }

  /** Pictures of an app's screens as they are now, beside which its new look is shown (PRD 19.8, D-4): on its own server when it has one, else from its files. */
  private screensNow(id: number): ScreensNow {
    const wd = this.wd(id), { signal, browserCheck: check } = this.o;
    return (screens, out) => takeScreens(screens, out, async (list, to) => {
      const sha = await head(wd), server = await serverSettings(this.o.dir, MAIN, sha);
      if (server) return opened(await openOnServer({ repo: this.o.dir, home: this.deployHome, id, dir: wd, out: to, pollMs: this.o.deployPollMs, signal, check, sha, settings: server, before: null, also: [], screens: list, only: true, notes: [], guessed: true, phone: await opensAsPhone(this.o.dir, sha) }));
      const page = await pagesToOpen(wd, "HEAD", (await readProject(wd)).browser?.entry, list.map((s) => s.page!.replace(/[?#].*$/, "")));
      return page?.entry ? check(wd, page.entry, to, { screens: list, only: true, guessed: page.guessed, ...((await opensAsPhone(this.o.dir, sha)) ? { phone: true } : {}) }, signal) : "its pages do not open by themselves, and the project does not say how its app starts";
    });
  }

  /**
   * New deploy settings, tried before QA and a person read them (`deploy-check.ts`). Adds its line to the round. Not null: why
   * the run stops, when they could not be tried here.
   */
  private async tryDeploy(s: State, ci: CiRun, sha: string): Promise<string | null> {
    const tried = await checkDeploy({ repo: this.o.dir, base: s.base, head: sha, id: s.run.id, home: this.deployHome, ports: this.o.ports, pollMs: this.o.deployPollMs, signal: this.o.signal });
    if (!tried) return null;
    ci.commands.push(tried.command);
    ci.ms += tried.command.ms;
    if (tried.broken !== undefined) return deployStopped(tried.broken);
    if (tried.command.exit !== 0) ci.pass = false;
    return null;
  }

  /** The scanners on this change (`security-change.ts`), as a line of the round. For a request that fixes findings, its own tests on the code before it too. `sha`: `head` with what the checks add to it (`withLocks`), which is what gets merged. */
  private async scanned(s: State, ci: CiRun, head: string, sha: string, use: ChangeScanners, cfg: ProjectConfig): Promise<void> {
    const wd = this.wd(s.run.id), fixes = s.run.fixes;
    const cut = (e: unknown) => { if (!this.stopped) throw e; return null; };
    const x = await scanChange({ repo: this.o.dir, dir: this.scanDir(s.run.id), base: s.base, head: sha, use, may: cfg, judge: Boolean(s.run.roles?.includes("Security")), signal: this.o.signal, ...(fixes ? { fixes } : {}) }).catch(cut);
    if (!x) return;
    const hand = x.security.byHand;
    if (fixes && hand) s.run = { ...s.run, fixes: { ...fixes, findings: fixes.findings.map(({ byHand: _was, ...f }) => (hand.includes(f.id) ? { ...f, byHand: true as const } : f)) } };
    const tests = fixes ? (await names(wd, "diff", "--name-only", "--diff-filter=AM", `${s.base}..HEAD`)).filter((f) => TEST_FILE.test(f) && !isRunFile(f)) : [];
    if (tests.length) {
      const failed = await provenBy(wd, s.base, head, tests, { ci: cfg.ci, own: !!this.o.worktrees, signal: this.o.signal });
      x.command.tail += failed?.length ? `\nTests of this change that fail on the code before it and pass now: ${failed.slice(0, 20).join("; ")}.`
        : failed ? "\nNOTE Every test this change adds or changes also passes on the code before it, so none of them proves that a finding is fixed." : "\nNOTE The tests of this change could not be run on the code before it, so whether they prove a fix is for you to read.";
    } else if (fixes && (await names(wd, "diff", "--name-only", "--diff-filter=AM", `${s.base}..HEAD`)).some((f) => isAppTest("flutter", f) || isAppTest("kotlin", f))) x.command.tail += "\nNOTE The tests of this change could not be run on the code before it, so whether they prove a fix is for you to read.";
    else if (fixes) x.command.tail += "\nNOTE This change adds no test that shows a finding is fixed.";
    ci.commands.push(x.command);
    ci.ms += x.command.ms;
    ci.security = x.security;
    if (x.command.exit !== 0) ci.pass = false;
  }
  /** Whether the change touches a path that counts as high risk (PRD §4.5.1). */
  private async touchesRisk(s: State, cfg: ProjectConfig): Promise<boolean> {
    const list = this.o.highRiskPaths ?? cfg.highRiskPaths;
    return (await names(this.wd(s.run.id), "diff", "--name-only", `${s.base}..HEAD`)).some((f) => !isRunFile(f) && touchesHighRisk(f, list));
  }
  /**
   * The running app of this request from outside (`security-live.ts`, K-8), as another line of the round, where the project has a
   * server of its own. Asked only for a request that fixes a report's findings, a high-risk path, or a new weakness the other
   * scanners see.
   */
  private async scannedLive(s: State, ci: CiRun, sha: string, zap: Zap): Promise<void> {
    const settings = await serverSettings(this.o.dir, s.base, sha);
    if (!settings) return;
    const pages = (await planScreens(this.wd(s.run.id), runDir(s.run.id), true)).screens.flatMap((x) => (x.page && !x.page.startsWith("#") ? [x.page] : []));
    const x = await scanLive({ repo: this.o.dir, home: this.deployHome, id: s.run.id, pollMs: this.o.deployPollMs, signal: this.o.signal, zap, sha, settings, base: s.base, pages,
      back: Boolean(s.run.fixes) && !s.run.roles?.includes("Security"), dir: `${this.scanDir(s.run.id)}-live`, keep: path.join(this.o.home, "scan") }).catch((e: unknown) => { if (!this.stopped) throw e; return null; });
    if (!x) return;
    ci.commands.push(x.command);
    ci.ms += x.command.ms;
    ci.security = { ...(ci.security ?? x.security), found: [...(ci.security?.found ?? []), ...x.security.found] };
    if (x.command.exit !== 0) ci.pass = false;
  }
  private scanDir(id: number) { return path.join(this.o.home, "scan", `run-${id}`); }
  /**
   * Before a request that fixes a report's findings begins (K-6): where the code went on since the report, they are looked at
   * once more, and one a scanner no longer sees is not fixed again. When none is left a person hears that instead of a plan.
   */
  private async lookAtFixes(s: State, fixes: NonNullable<RunState["fixes"]>, use: ChangeScanners): Promise<void> {
    if (fixes.commit === s.base) { s.run = { ...s.run, fixes: { ...fixes, looked: true } }; return; }
    const x = await lookAgain({ repo: this.o.dir, dir: this.scanDir(s.run.id), at: s.base, use, fixes, signal: this.o.signal }).catch((e: unknown) => { if (!this.stopped) throw e; return null; });
    if (this.stopped) return;
    s.run = { ...s.run, fixes: { ...(x?.fixes ?? fixes), looked: true } };
    const named = (l: readonly { id: string; title: string }[]) => l.slice(0, 20).map((f) => `${f.id} ${f.title}`).join("; ");
    this.sync(s);
    this.push(s, "Orchestrator", "step", "Findings looked at again", [
      "The code changed since the report was made.", x?.gone.length ? `Gone already, so not part of this request any more: ${named(x.gone)}.` : "",
      !x ? "The scanners could not look again, so every finding stays part of this request." : x.untold.length ? `No scanner can tell for: ${named(x.untold)}. The agents read the code first.` : "",
      x && !x.gone.length && !x.untold.length ? "Every finding is still there." : "",
    ].filter(Boolean).join(" "));
    if (x && s.run.fixes!.findings.every((f) => f.gone)) s.run = systemStop(s.run, "stepFailed", "Every finding this request was made for is already gone from the code, so there is nothing left to fix. Close the request.", this.o.now());
  }

  /**
   * Findings in files the gate lets no agent change are a person's to close (K-5): marked so everywhere the request is read. When
   * nothing else is left no agent is started for it, also not when somebody sets the request going again.
   */
  private async handOver(s: State, fixes: NonNullable<RunState["fixes"]>): Promise<void> {
    const cfg = await readProject(this.wd(s.run.id));
    const findings = fixes.findings.map((f) => (!f.gone && onlyByHand(f, cfg) ? { ...f, byHand: true as const } : f)), open = findings.filter((f) => !f.gone);
    if (!findings.some((f) => f.byHand)) return;
    s.run = { ...s.run, fixes: { ...fixes, findings } };
    if (open.every((f) => f.byHand)) s.run = systemStop(s.run, "stepFailed", `What is left to fix is in files no agent may change, so a person has to do it: ${open.slice(0, 20).map((f) => `${f.id} ${f.title} (${f.places[0]!.file})`).join("; ")}. Take a file with keys out of git and replace its keys, or change the file yourself. Then close this request.`, this.o.now());
  }

  /** One agent's call, by its role. */
  private call(actor: Agent, i: AgentInput): Promise<AgentOut> {
    const a = this.o.agents;
    if (actor === "Planner") return a.planner(i);
    if (actor === "Builder") return a.builder(i);
    if (actor === "QA") return a.qa(i);
    const fn = (ROLE_FN as Partial<Record<Agent, keyof Agents>>)[actor];
    // Six agents since PRD 1.06: an old run still waiting on a retired role parks with this reason, for a person to restart.
    if (!fn) throw new Error(`No run calls the ${actorName(actor)} since PRD 1.06 (six agents).`);
    const f = a[fn] as ((i: AgentInput) => Promise<AgentOut>) | undefined;
    if (!f) throw new Error(`This engine has no ${actorName(actor)}.`);
    return f.call(a, i);
  }
  /**
   * The handoff event (PRD §4.5.3 point 3): the agent that finished last hands its files to the one starting, each with its
   * sha256 as the version. A role that starts again after itself (a CI retry) hands nothing over.
   */
  private handoff(s: State, to: Agent) {
    const h = s.handed;
    if (!h || h.agent === to) return;
    const artifacts = h.files.filter((f) => existsSync(path.join(this.wd(s.run.id), f))).map((f) => ({ path: f, version: sha256(readFileSync(path.join(this.wd(s.run.id), f))) }));
    this.push(s, "Orchestrator", "step", "Work handed over",
      `${actorName(h.agent)} to ${actorName(to)}. ${artifacts.length ? `Handed over: ${artifacts.map((a) => a.path).join(", ")}.` : "Nothing written to hand over."}`, { handoff: { from: h.agent, to, artifacts } });
    s.handed = null;
  }

  /**
   * The product's plan (PRD 19.2): the whole phase in one step, each piece's cost saved as it comes back. It works in folders
   * of its own beside the project; only the documents come in, through the gate, and wait for one person's approval.
   */
  private async productStep(s: State) {
    const id = s.run.id, wd = this.wd(id), own = path.join(this.o.home, "product", `run-${id}`), at = (f: string) => path.join(own, f);
    const last = at("last"), next = at("next"), parts = at("parts"), code = at("code"), asked = s.run.product!;
    s.run = withModels(s.run, this.o.agents.modelsFor?.(s.run) ?? this.o.agents.models);
    rmSync(next, { recursive: true, force: true });
    // Nothing new was said since that version: it is handed over as it was, whatever lies in the project now.
    if (existsSync(last) && newAnswers(last, asked.answers.length)) takeCurrent(wd, last);
    if (asked.from === "code") await exportCode(wd, code);
    const tell = this.o.onActivity, sent = path.join(wd, runDir(id), "attachments");
    let r: ProductResult;
    try {
      if (!this.o.agents.product) throw new Error("This engine has no agents for a product plan.");
      r = await this.o.agents.product({
        idea: productIdea(s.run, PRODUCT_MAX.idea), answers: asked.answers, ...(s.run.agentSettings ? { settings: s.run.agentSettings } : {}), outDir: next, keep: parts, browser: this.o.browserCheck, screensNow: this.screensNow(id),
        ...(existsSync(last) ? { before: last } : {}), ...(asked.from === "code" ? { code } : {}), ...(existsSync(sent) ? { attachments: sent } : {}), ...(this.o.signal ? { signal: this.o.signal } : {}),
        ...(tell ? { onActivity: (piece: ProductPiece, line: string) => { try { tell(id, pieceAgent(piece), redactActivity(line)); } catch { /* a listener never fails a step */ } } } : {}),
        // Saved before each call, as every agent's: a process that dies during it leaves the mark that its cost is unknown.
        onStart: async (piece, round) => {
          const agent = pieceAgent(piece), attempt = (s.attempts[agent] ?? 0) + 1;
          s.attempts[agent] = attempt;
          s.open = { agent, attempt };
          s.run = productDoing(s.run, piece, round);
          this.sync(s);
          this.push(s, "Orchestrator", "step", "Step started", `${agent}, attempt ${attempt}.`);
          await this.save(s, `${agent} started`);
        },
        onStep: async (step) => {
          s.open = null;
          (s.effort ??= {})[pieceAgent(step.role)] = step.effort;
          const agent = pieceAgent(step.role), m = step.costLowerBound ? null : { cost: step.cost, ms: step.ms };
          (s.effort ??= {})[agent] = step.effort;
          // What broke off is never told as done; its cost counts all the same.
          s.run = step.failed ? callFailed(s.run, this.o.now(), agent, s.attempts[agent] ?? 1, m) : productPiece(s.run, step.role, this.o.now(), m);
          await this.save(s, `${pieceAgent(step.role)} finished`);
        },
      });
    } catch (e) {
      if (e instanceof StaleWrite) throw e;
      s.open = null;
      s.run = gateFailed(s.run, `The product plan could not be made: ${(e as Error).message}`, this.o.now());
      return;
    } finally { rmSync(code, { recursive: true, force: true }); }
    s.open = null;
    if (!r.ok) {
      s.run = r.reason === "stopped" && this.stopped ? stepCutOff(s.run, this.o.now(), null) : gateFailed(s.run, [r.message, ...(r.problems ?? []).slice(0, 5)].join(" "), this.o.now());
      return;
    }
    if (r.state === "asks") { s.run = productAsks(s.run, r.plan.questions.filter((q) => q.blocking), this.o.now()); return; }
    const { proposal, version } = await placeProduct(next, r, wd, runDir(id), (await git(wd, "merge-base", MAIN, "HEAD")).out.trim());
    const base = s.head = await head(wd);
    const g = await gate(wd, { role: "product", runId: id, cfg: await readProject(wd), base, killFile: this.killFile });
    this.sync(s);
    this.push(s, "Orchestrator", "gate", g.ok ? "Gate passed" : "Gate refused", g.ok ? `${g.files.length} files, ${g.lines} lines.` : g.reason);
    if (!g.ok) { s.run = gateFailed(s.run, g.reason, this.o.now()); return; }
    // The version a later change starts from; the parts of this try are no longer needed.
    replaceFolder(next, last);
    rmSync(parts, { recursive: true, force: true });
    s.run = productReady(s.run, proposal, version, this.o.now());
  }

  private async agentStep(s: State) {
    // A run the app created records no models; the agents doing its work name theirs (evidence bundle, event lines).
    s.run = withModels(s.run, this.o.agents.modelsFor?.(s.run) ?? this.o.agents.models);
    let r = s.run;
    const cfg = await readProject(this.wd(r.id));
    const actor: Agent = turnOf(r) ?? "Builder";
    const cause = findsCause(r), role: GateRole = actor === "Planner" && r.replanning ? "replanner" : cause ? "causeFinder" : GATE_ROLE[actor];
    const frame = actor === "Builder" ? await this.flutterFrame(s, cfg) : null;
    if (frame && "failed" in frame) { this.sync(s); s.run = systemStop(r, "stepFailed", `Flutter could not make the folders of the app: ${frame.failed}`, this.o.now()); return; }
    const base = await head(this.wd(s.run.id));
    const attempt = (s.attempts[actor] ?? 0) + 1;
    s.attempts[actor] = attempt;
    // Saved before the call: a process that dies during it leaves this mark, read as "interrupted, cost unknown" on load.
    s.open = { agent: actor, attempt };
    this.sync(s);
    this.handoff(s, actor);
    // The agent's id, not its display name: the web reads this line to tell which step began (detail-model.ts).
    this.push(s, "Orchestrator", "step", "Step started", `${actor}, attempt ${attempt}.`);
    await this.save(s, `${actor} started`);
    const input: AgentInput = { run: r, dir: this.wd(s.run.id), runDir: runDir(r.id), attempt, tries: attempt - (s.lost?.[actor] ?? 0), findings: s.findings, ci: s.lastCi, ports: this.o.ports, signal: this.o.signal };
    if (frame) input.noFrame = true;
    // QA looks at the page itself: the screenshots of the last browser check, when the project has one. So does the Software
    // Engineer who has to repair it.
    const rework = actor === "Builder" && (s.findings.length > 0 || s.lastCi?.pass === false);
    if (actor === "QA" || rework || cause) { const shots = lastShots(this.o.home, r.id); if (shots.length) input.screens = shots; }
    // The UI/UX Designer designs for the page there is, so it sees that page first.
    if (actor === "Designer") { const shots = await this.pageNow(r.id, cfg.browser?.entry); if (shots.length) input.screens = shots; }
    // A design approved with the plan is what is built, and what QA compares the page with.
    if ((actor === "Builder" || actor === "QA") && designsFirst(r) && this.o.approvedDesign) { const d = await this.o.approvedDesign(r.id); if (d.length) input.design = d; }
    // QA checks the Software Engineer's own account of where it left the plan or the design.
    if (actor === "QA") { const d = this.departures(r.id); if (d?.length) input.departures = d; }
    if (actor === "Security" && s.lastCi?.security) input.security = s.lastCi.security;
    // An answer from an earlier round is not this one's.
    if (cause) rmSync(this.file(r.id, ARTIFACTS.rootCause), { force: true });
    // The two reviewers read the change itself, not a guess of which files moved: the diff since the run's base, the project's
    // settings with it (deploy commands run on this computer), the run's own documents not.
    if (actor === "Security" || actor === "QA" || cause) {
      // What `flutter create` made and nobody changed would push the app's own code out of what fits here.
      const made = await untouchedFrame(this.wd(s.run.id), s.base), planned = asPlanned(this.wd(s.run.id), input.runDir);
      const d = (await git(this.wd(s.run.id), attrsAt(s.base), "diff", ...PLAIN, `${s.base}..HEAD`, "--", ".", ":(exclude).aidlc/runs", ...made.map((f) => `:(exclude,literal)${f}`), ...(planned ? [`:(exclude,literal)${STRUCTURE_FILE}`] : []))).out;
      input.diff = `${made.length ? `[left out: ${made.length} files that flutter create made and nobody changed]\n` : ""}${planned ? `[left out: ${STRUCTURE_FILE}, which is what the approved plan brought]\n` : ""}${d.length > DIFF_MAX ? `${d.slice(0, DIFF_MAX)}\n[cut at ${DIFF_MAX} characters; read the remaining files yourself]` : d}`;
    }
    // A plan written again (a change asked at G1, an answer) starts with no short form: one left from the round before
    // would be bound to the new plan's version (review C1), and its screens would hold the Software Engineer to words the new
    // plan may not have. A replan keeps the agreed plan, so it keeps both.
    if (actor === "Planner" && !r.replanning) for (const f of [ARTIFACTS.planSummary, SCREENS_FILE, RUN_STRUCTURE]) rmSync(this.file(r.id, f), { force: true });
    const kind = await kindOf(this.wd(r.id), r, input.runDir, cfg.lockedPaths);
    if (kind) input.kind = kind;
    const tell = this.o.onActivity;
    if (await this.restoreKept(s, actor, base)) input.restored = true;
    // The approved plan's photos (B8), in the project before the Software Engineer starts, so its code can use them.
    const wd = this.wd(s.run.id), planned = actor === "Builder" ? shortPlan(r.planSummary, r.baselineVersion)?.photos ?? [] : [];
    const noPhoto = planned.length ? await photoProblem(wd, input.runDir, planned, cfg) : null;
    if (noPhoto) { s.open = null; await undo(wd, base); s.run = gateFailed(r, noPhoto, this.o.now()); return; }
    const photos = readPhotos(wd, input.runDir, planned), placed = placePhotos(wd, photos);
    if (placed.length) this.push(s, "Orchestrator", "step", "Photos put in the project", `As the approved plan says: ${placed.map((p) => `${p.from} to ${p.to}`).join(", ")}.`);
    if (tell) input.onActivity = (line) => { try { tell(r.id, actor, redactActivity(line)); } catch { /* a listener never fails a step */ } };
    // What git ignores there now: anything more after the step is the agent's, and the gate would not see it.
    const began = this.o.worktrees ? await fileClock() : 0, had = await ignoredIn(wd);
    const t0 = performance.now();
    let out: AgentOut;
    let done: number;
    try {
      out = await this.call(actor, input);
      s.open = null;
      done = this.o.now();
    } catch (e) {
      done = this.o.now();
      await undo(wd, base); // whatever the agent left
      const paid = e instanceof CallFailed ? e.meter : null;
      // Cut off by a person: no failure of the run. What was put back for this try waits for the next one.
      if (this.stopped && (!paid || paid.lost)) {
        Object.assign(s, withoutOpen(s));
        s.run = stepCutOff(r, done, actor, attempt);
        return;
      }
      s.open = null;
      this.dropKept(r.id);
      // Its own dollar limit reached (pesanan A4): parked with that cause and the step's cost, not as a failed run.
      if (e instanceof StepCostLimit) { s.run = stepCostStopped(r, done, e.meter, actor, e.limitUsd); return; }
      // Whatever it cost stays with the run, though nothing came of it.
      s.run = gateFailed(paid ? callFailed(r, done, actor, attempt, paid.lost ? null : paid) : r, `The ${actorName(actor)} failed to run: ${(e as Error).message}`, done);
      return;
    }
    this.dropKept(r.id);
    if (out.effort) (s.effort ??= {})[actor] = out.effort;
    // An answer all the same (QA's INCONCLUSIVE, when its call broke off), but no word of what it cost.
    if (out.meter.lost) r = callFailed(r, done, actor, attempt, null);
    const meter = { cost: out.meter.cost, ms: Math.max(out.meter.ms, Math.round(performance.now() - t0)) };
    if ("question" in out && out.question && actor !== "QA" && actor !== "Security") {
      await git(this.wd(s.run.id), "reset", "-q", "--hard", base);
      await git(this.wd(s.run.id), "clean", "-q", "-fd");
      s.run = askQuestion(r, actor, out.question, done, meter);
      return;
    }
    await holdIgnored(wd, cfg.lockedPaths);
    // Locked tests in Dart are put in Dart's own format before a person approves them: after that nobody may change them.
    if (actor === "Planner" && cfg.lockedPaths.length) await formatApp(wd, "flutter", { base: null, tools: this.o.tools, signal: this.o.signal, files: await names(wd, "ls-files", "--others", "--exclude-standard", "--", ...cfg.lockedPaths) });
    const unseen = await dropIgnored(wd, had, began, !!this.o.worktrees);
    if (actor === "Builder") s.leftOut = unseen;
    placePhotos(wd, photos); // again: what is committed is the attachment itself, whatever the agent wrote there
    // A font is no text, so the agent only names it: the file and its license come from the foundation, where the agent may write.
    const fonts = actor === "Builder" ? bringFonts(wd, [...await names(wd, "diff", "--name-only", base), ...await names(wd, "ls-files", "--others", "--exclude-standard")],
      (f) => builderMay(f, cfg) && (!r.area || under(f, [...writable(r.area, r.alsoAreas).paths, ...cfg.sharedPaths]))) : [];
    let g = await gate(this.wd(s.run.id), { role, runId: r.id, cfg, base, from: s.base, killFile: this.killFile, ...(r.area ? { area: writable(r.area, r.alsoAreas) } : {}) });
    // A plan whose photos cannot be put in the project is refused before a person reads it (B8), never found out after.
    if (g.ok && actor === "Planner" && !r.replanning) {
      const no = (await this.photosRefused(r.id, cfg)) ?? (await this.retiredRefused(s, cfg));
      if (no) { await undo(wd, base); g = { ok: false, reason: no }; }
    }
    // Where its new files go (PRD 19.4 S-3): the plan goes back by itself, before a person reads it.
    const wrote = actor === "Planner" || (actor === "Architect" && g.ok && g.files.includes(`${input.runDir}${RUN_STRUCTURE}`));
    const lost = g.ok && "lacks" in out && out.lacks ? out.lacks : g.ok && wrote ? structureProblem(wd, input.runDir, cfg.lockedPaths, r.replanning ? (await git(wd, "show", `${base}:${input.runDir}${ARTIFACTS.tasks}`)).stdout ?? "" : "") : null;
    const other = !lost && g.ok && actor === "Planner" && !r.replanning ? await choiceProblem(wd, r, input.runDir, cfg.lockedPaths) : null;
    if (lost || other) {
      await undo(wd, base);
      this.sync(s);
      this.push(s, "Orchestrator", "gate", "Gate refused", (lost || other)!);
      s.run = planMisplaced(r, (lost || other)!, done, meter, actor === "Architect" ? "Architect" : "Planner");
      return;
    }
    this.sync(s);
    this.push(s, "Orchestrator", "gate", g.ok ? "Gate passed" : "Gate refused", g.ok ? `${g.files.length} files, ${g.lines} lines.` : g.reason);
    // What the plan that passed builds with is the choice from here on, for the next requests of this new app too. A website that nobody
    // chose is one only once a person approves the plan: until then a note that asks for an app for phones is asked about, not refused.
    const plans = g.ok && actor === "Planner" && !r.replanning ? await plannedKind(wd, input.runDir, cfg.lockedPaths) : undefined;
    if (plans || r.buildDefault) r = plans && chosenKind(r) ? { ...r, buildWith: plans, buildDefault: undefined } : { ...r, buildDefault: plans };
    if (g.ok && actor === "Planner" && !r.replanning) await this.phoneApp(s);
    if (!g.ok && g.kept) this.keep(r.id, actor, base, g.kept);
    // Outside the run's area (section 3.3): back to the Software Engineer with the reason, counted as a rework.
    if (!g.ok && g.outsideArea) { s.findings = [g.reason]; s.run = areaRefused(r, g.reason, done, meter, this.o.policy); return; }
    if (!g.ok) { s.run = gateFailed(r, g.reason, done, meter, actor); return; }
    // PRD 0.59: each edit carries its redacted, capped diff where it may be shown (src/patch.ts), for See the work.
    // Not for the photos and fonts: the engine put them there, not this agent.
    for (const p of await patchesOf(this.wd(s.run.id), base, g.files.filter((f) => !photos.some((x) => x.to === f) && !fonts.includes(f)), cfg, { runId: r.id, actor })) this.push(s, actor, "edit", `Edited ${p.file}`, "", p);
    if (actor === "Planner" || actor === "Builder") await this.logTasks(s);
    // The step's result follows the gate's lines in the log, so it takes the time after them.
    done = this.o.now();
    s.handed = { agent: actor, files: g.files };
    if (actor === "Planner") {
      const defaults = "defaults" in out ? out.defaults ?? [] : [];
      const tasks = this.file(r.id, ARTIFACTS.tasks);
      // The UI/UX Designer's trigger, read from the plan the Owner approves at G1 (PRD §4.5.1).
      const planned = r.replanning ? r : rosterUpdate(r, "Designer", existsSync(tasks) && hasScreenTask(readFileSync(tasks, "utf8")), done);
      s.run = planReady(planned, done, meter, defaults);
      s.run = lockedTestsNamed(s.run, await this.lockedNamed(this.wd(r.id), cfg, base, g.files, defaults), done);
    } else if (cause) {
      const f = this.file(r.id, ARTIFACTS.rootCause);
      s.run = rootCauseReady(r, done, meter, existsSync(f) ? rootCauseOf(readFileSync(f, "utf8")) : null);
    } else if (actor === "Architect") s.run = reviewReady(r, done, meter);
    else if (actor === "Designer") s.run = designReady(r, done, meter);
    else if (actor === "Security") {
      const sec = (out as SecurityOut).findings;
      const file = this.file(r.id, ARTIFACTS.securityReview);
      writeFileSync(file, securityMarkdown(sec));
      s.handed = { agent: actor, files: [`${runDir(r.id)}${ARTIFACTS.securityReview}`] };
      const counts = Object.fromEntries(SEVERITIES.map((l) => [l, sec.filter((x) => x.level === l).length])) as Record<(typeof SEVERITIES)[number], number>;
      const open = sec.filter((x) => x.level !== "Low");
      if (open.length) s.findings = open.map((x) => `Security ${x.level}: ${x.title}${x.file ? ` (${x.file})` : ""}. ${x.advice}`);
      s.run = securityResult(r, counts, done, meter, this.o.policy, sec);
    } else if (actor === "Builder") {
      // Triage layer 2 (PRD §5.2): a light change that touches a high-risk path or is too big moves up to the full path.
      // Shared code written by a run for one area (section 3.3): said once, and a light run moves to the full path.
      const noted = sharedTouched(r, g.shared, done);
      const why = rerouteReason(noted, g.files, g.lines, this.o.highRiskPaths ?? cfg.highRiskPaths, this.o.policy, g.shared, await this.generated(this.wd(r.id), base, g.files));
      if (why) {
        // Keep what was tried (files, lines, patch hash) for the Planner, not the diff itself (design ruling on E5.2c).
        await git(this.wd(s.run.id), "add", "-A");
        const files = (await lineCounts(this.wd(s.run.id), base, "--cached")).map((f) => ({ path: f.path, lines: f.added + f.removed }));
        const patch = (await git(this.wd(s.run.id), "diff", ...PLAIN, "--cached", "--binary", "--no-renames", base)).out;
        await git(this.wd(s.run.id), "reset", "-q", "--hard", base);
        await git(this.wd(s.run.id), "clean", "-q", "-fd");
        s.run = rerouteToFull(noted, why, done, meter, undefined, { files, sha256: createHash("sha256").update(patch).digest("hex") });
      } else {
        // The Builder's account of where it left the plan or design.md: written by the engine, read by QA and at G2.
        const file = `${runDir(r.id)}${DEPARTURES}`;
        writeFileSync(path.join(this.wd(s.run.id), file), departuresMarkdown((out as BuilderOut).departures ?? []));
        s.handed = { agent: actor, files: [...g.files, file] };
        // The kinds of work it changed (pesanan C3): from its files' paths, else the plan's own fields.
        const changed = fieldsOf(g.files);
        s.run = buildReady(noted, done, meter, changed.length ? changed : shortPlan(r.planSummary, r.baselineVersion)?.fields ?? [], out.effort);
      }
    } else {
      const said = out as QaOut, qa: QaOut = { ...said, findings: proofGiven(said.findings, input.screens?.length ?? 0, !!s.lastCi?.untried) };
      s.lastQa = qa;
      s.findings = qa.findings.filter((x) => !x.met).map((x) => `${x.criterion}: ${x.evidence}`);
      if (!s.findings.length && qa.verdict !== "PASS" && qa.note) s.findings = [qa.note];
      writeFileSync(this.file(r.id, ARTIFACTS.qaVerdict), `${JSON.stringify({ verdict: qa.verdict, blockedBy: qa.blockedBy ?? null, findings: qa.findings, notChecked: qa.notChecked ?? null }, null, 2)}\n`);
      s.handed = { agent: actor, files: [`${runDir(r.id)}${ARTIFACTS.qaVerdict}`] };
      s.run = qaResult(r, qa.verdict, done, qa.meter.lost ? null : meter, this.o.policy, qa.blockedBy, qa.note, qaCriteriaOf(qa.findings), qa.notChecked && notCheckedOf(qa.notChecked), qa.whatToTry && whatToTryOf(qa.whatToTry));
      if (s.run.stage === "verified") {
        s.run = withReviewSha(s.run, base); // G2 is bound to the commit QA judged
        // The G2 facts go on the Verified PR event before the log is exported (PRD §12.13 item 2), so the bundle's
        // event log and its sha256 include them.
        const facts = await this.evidenceFacts(s, cfg);
        s.run = withEvidence(s.run, evidenceOf({
          ci: facts.ci ? { pass: facts.ci.pass, round: s.run.totals.ci + 1, ...(facts.ci.untried ? { untried: facts.ci.untried } : {}) } : null,
          qa: facts.qa, lockedUnchanged: facts.lockedUnchanged, configUnchanged: facts.projectConfigUnchanged, killSwitchActive: facts.killSwitchActive,
          security: facts.security ?? null, files: await this.numstat(this.wd(s.run.id), s.base), risk: s.run.triage?.risk ?? "Medium",
        }));
        await this.exportEvents(s);
        writeFileSync(this.file(s.run.id, ARTIFACTS.evidence), evidenceMarkdown(s.run, { ...facts, eventLog: s.exported }));
        // Re-checked after a sync: merged on the approval already given, or the final approval asked again (PRD section 7).
        s.run = mergeAfterSync(s.run, this.o.now());
        if (s.run.again) {
          const { sha } = s.run.again, moved = sha ? (await names(this.wd(s.run.id), "diff", "--name-only", "--no-renames", sha, base)).filter((f) => !isRunFile(f)) : ["?"];
          s.run = settleAgain(s.run, this.o.now(), !moved.length);
        }
        // Waiting at G2 (not merging after a sync): its own test server, for the requester to try (section 5).
        if (s.run.stage === "verified" && !s.run.applying) await this.startPreview(s);
      }
    }
    // G1 is bound to the Goal Baseline it is asked on, whichever agent finished last before it (PRD §4.5.2).
    const gb = this.file(r.id, ARTIFACTS.goalBaseline);
    if (s.run.stage === "g1" && r.stage !== "g1") {
      if (existsSync(gb)) s.run = withBaseline(s.run, sha256(readFileSync(gb)));
      // The plan in short form, bound to the same version (pesanan C1); one that fails its schema is none, never a failed run.
      s.run = withPlanSummary(s.run, existsSync(gb) ? await this.planSummary(r.id, s.base) : null);
    }
    // Other areas this plan's tasks change (PRD 1.10): approving it lets the run write there, as a run for the whole app.
    if (s.run.stage === "g1" && r.stage !== "g1" && s.run.area) {
      // The plan's photos are changes too, also when tasks.md forgot one: approving the plan opens their folder as well.
      const file = this.file(r.id, ARTIFACTS.tasks), to = s.run.planSummary?.photos?.map((p) => p.to) ?? [], tasks = [existsSync(file) ? readFileSync(file, "utf8") : "", ...to].join("\n");
      s.run = planAlsoChanges(s.run, plannedFiles(tasks), cfg.areas, this.o.now(), looseFiles(tasks, cfg));
      s.run = planOnlyNames(s.run, plannedFiles(this.planHere(r.id)), cfg.areas);
    }
    // The early clash warning (kontrak-agent-0.79 section 4): files this plan names that another active run plans or changed.
    if (s.run.stage === "g1" && r.stage !== "g1") s.run = clashWarning(s.run, await this.clashes(s.run.id), this.o.now());
  }

  /**
   * The run's own test server (kontrak-agent-0.79 section 5, pesanan B4), from the commit QA judged (`serveRun`). Never
   * parks: the G2 card shows whether it answers.
   */
  private async startPreview(s: State) {
    const sha = s.run.reviewSha;
    if (!sha || s.run.untried) return;
    // Main's settings only, the owner's (command, health, timeout and the sign-in name in one read): a request's change to
    // them takes effect once it is merged. Not a sandbox: main's command still runs the code of the commit QA judged.
    const id = s.run.id, home = this.deployHome;
    let read = await readPreview(this.o.dir, MAIN);
    if (!read) {
      if ((await readPreview(this.o.dir, sha))?.ok) { s.run = previewDeferred(s.run, this.o.now()); return; }
      // No settings anywhere: a plain HTML page needs none to be tried (`static-page.ts`); anything else has no test server.
      const page = await staticPageOf(this.o.dir, s.base, sha);
      if (!page) return;
      read = staticPreview(page, previewFolder(home, id));
    }
    if (!read.ok) { s.run = previewChecked(s.run, null, false, read.problem, this.o.now()); return; }
    await this.stopPreview(s);
    const left = readPreviewSlot(home, id);
    if (left) {
      s.run = previewChecked(s.run, null, false, `An earlier test server of this run (process ${left.pid}) did not stop, so no new one starts. Stop it by hand.`, this.o.now());
      return;
    }
    // Never a lost QA step: anything that fails while starting it (a folder, a port, git) is said in the log instead.
    let out: Served;
    try {
      out = await serveRun({ repo: this.o.dir, home, id, sha, ...read.preview, timeoutSec: read.healthTimeoutSec, pollMs: this.o.deployPollMs });
    } catch (e) {
      const stopped = await stopRunPreview(this.o.dir, home, id).catch(() => false);
      const msg = (e instanceof Error ? e.message : String(e)).replace(/\.$/, "");
      s.run = previewChecked(s.run, null, false, `The test server could not start: ${msg}.${stopped ? "" : " Its process did not stop: stop it by hand."}`, this.o.now());
      return;
    }
    s.run = previewChecked(s.run, out.url, out.healthy, out.why, this.o.now(), read.preview.account);
  }
  /** Stops the run's test server by its own PID, drops its folder and its record; one that will not stop stays recorded. */
  private async stopPreview(s: State) {
    s.run = previewStopped(s.run, await stopRunPreview(this.o.dir, this.deployHome, s.run.id), this.o.now());
  }

  /**
   * The System Analyst's plan-summary.json when it passes its schema (pesanan C1) and lists as many criteria as the plan
   * numbers (AC-1, AC-2 ... in goal-baseline.md), else null. A file over 64 KB is not read. `base`: main, whose old tests a
   * whole retired file is spelled out with.
   */
  private async planSummary(id: number, base?: string): Promise<PlanSummary | null> {
    const { plan, numbered } = this.planRead(id);
    if (!plan || (numbered > 0 && plan.criteria.length !== numbered)) return null;
    return plan.retiredTests && base ? { ...plan, retiredTests: await spelledOut(this.wd(id), base, plan.retiredTests) } : plan;
  }
  /** plan-summary.json as it reads, and how many criteria goal-baseline.md numbers beside it, the names of the old tests it retires left out. */
  private planRead(id: number): { plan: PlanSummary | null; numbered: number } {
    const f = this.file(id, ARTIFACTS.planSummary), gb = this.file(id, ARTIFACTS.goalBaseline);
    if (!existsSync(f) || statSync(f).size > 64 * 1024) return { plan: null, numbered: 0 };
    let plan: PlanSummary | null;
    try { plan = planSummaryOf(JSON.parse(readFileSync(f, "utf8"))); } catch { return { plan: null, numbered: 0 }; }
    let text = existsSync(gb) ? readFileSync(gb, "utf8") : "";
    for (const r of plan?.retiredTests ?? []) if (r.test) text = text.replaceAll(r.test, "");
    return { plan, numbered: new Set(text.match(/\bAC-\d+\b/g) ?? []).size };
  }

  /**
   * Why the plan just written cannot have its photos (B8), or null. A short form that lists photos and does not pass its
   * schema would drop them without a word, so it is refused too.
   */
  private async photosRefused(id: number, cfg: ProjectConfig): Promise<string | null> {
    const f = this.file(id, ARTIFACTS.planSummary);
    if (!existsSync(f) || !/"photos"\s*:\s*\[\s*[^\s\]]/.test(readFileSync(f, "utf8"))) return null;
    const p = await this.planSummary(id);
    return p ? photoProblem(this.wd(id), runDir(id), p.photos ?? [], cfg) : "The plan lists photos, but plan-summary.json is not in its format, so they cannot be copied.";
  }

  /** Why the plan's list of old tests to retire cannot be carried out (PRD 19.3 M-1); null when it can, or there is none. */
  private async retiredRefused(s: State, cfg: ProjectConfig): Promise<string | null> {
    const f = this.file(s.run.id, ARTIFACTS.planSummary);
    if (!existsSync(f) || !/"retiredTests"\s*:\s*\[\s*[^\s\]]/.test(readFileSync(f, "utf8"))) return null;
    const { plan: p, numbered } = this.planRead(s.run.id);
    if (p && numbered && p.criteria.length !== numbered) return `The plan lists old tests to retire, but goal-baseline.md numbers ${numbered} criteria and plan-summary.json lists ${p.criteria.length}, so nobody could approve them.`;
    return p ? retiredProblem(this.wd(s.run.id), s.base, p.retiredTests ?? [], cfg.lockedPaths, cfg.ci) : "The plan lists old tests to retire, but plan-summary.json is not in its format, so nobody could approve them.";
  }
  /**
   * The old tests of the plan a person approved, as that person read them, go out of the checks and nothing else does (PRD 19.3 M-1).
   * By the engine alone, after the approval and before anyone builds; also undoes what an earlier plan of this run had retired.
   */
  private async retireTests(s: State, by: string): Promise<void> {
    const wd = this.wd(s.run.id), cfg = await readProject(wd), list = shortPlan(s.run.planSummary, s.run.baselineVersion)?.retiredTests ?? [], was = await head(wd);
    await retire(wd, s.base, list, cfg.lockedPaths);
    if ((await apply(wd, `Run ${s.run.id}: old tests of the approved plan`)) !== was && list.length) this.push(s, "Orchestrator", "step", "Old tests retired", `As ${by} approved with the plan: ${list.map((r) => (r.test === undefined ? r.file : `"${r.test}" in ${r.file}`)).join(", ")}.`);
  }

  /** The code structure of the plan a person approved, in the project as docs/structure.md (PRD 19.4 S-2): by the engine alone, before anyone builds. */
  private async recordStructure(s: State, by: string): Promise<void> {
    const wd = this.wd(s.run.id);
    if (!recordStructure(wd, runDir(s.run.id))) return;
    await apply(wd, `Run ${s.run.id}: code structure of the approved plan`);
    this.push(s, "Orchestrator", "step", "Code structure recorded", `docs/structure.md says where the code of this project lies, as ${by} approved with the plan.`);
  }

  /**
   * The folders of an app in Flutter, before the Software Engineer starts (`flutterFrame`). Returns why there are none: Flutter is not
   * here, which is told once and stops nothing, or it failed, which no agent can repair.
   */
  private async flutterFrame(s: State, cfg: ProjectConfig): Promise<{ missing: string[] } | { failed: string } | null> {
    const wd = this.wd(s.run.id), added = await names(wd, "diff", "--name-only", "--no-renames", "--diff-filter=A", `${s.base}..HEAD`), locked = await this.acceptance(wd, cfg);
    const made = await flutterFrame(wd, { runId: s.run.id, tests: locked.filter((f) => added.includes(f)), folder: path.basename(this.o.dir), tools: this.o.tools, signal: this.o.signal });
    if (!made || "failed" in made) return made;
    const told = "files" in made ? `Flutter made the folders of the app: ${made.files} files. Its id is ${made.id}; whoever puts it in a store picks another one first.`
      : s.attempts.Builder ? null : `The app's folders for Android and the browser could not be made without ${made.missing.join(", ")}, and nobody can build it until they are there. They are made with the next step of work on the app once that is here.`;
    this.sync(s);
    if (told) this.push(s, "Orchestrator", "step", "App for phones", told);
    if (!("files" in made)) return made;
    s.head = await head(wd);
    return null;
  }

  /** What this computer can do with an app for phones, with each new plan and before a person reads it (PRD 19.5 A-4). */
  private async phoneApp(s: State): Promise<void> {
    const own = this.file(s.run.id, RUN_STRUCTURE);
    const before = await phoneKind(this.o.dir, s.base), was = before === "mobile", kind = plansPhoneKind(existsSync(own) ? readFileSync(own, "utf8") : null) ?? before;
    if (!kind) return;
    if (kind !== "mobile") {
      const wd = this.wd(s.run.id);
      this.push(s, "Orchestrator", "step", "App for phones", toolsLine(kind, look(kind, wd, await names(wd, "ls-files"), [], this.o.tools).missing));
      return;
    }
    // A new one gets its preview with the plan: CI holds it to that. An older one may have none.
    const opens = !was || (await readPreview(this.o.dir, s.base))?.ok === true || this.planHere(s.run.id).includes(PROJECT_FILE);
    for (const line of phoneTools(await this.o.docker(), opens)) this.push(s, "Orchestrator", "step", "App for phones", line);
  }

  /** This run's plan as its folder holds it now (PLAN_DOCS), for the files it names. */
  private planHere(id: number): string {
    return PLAN_DOCS.map((name) => { try { return readFileSync(this.file(id, name), "utf8"); } catch { return ""; } }).join("\n");
  }
  /** A run's plan as git holds it on its branch (PLAN_DOCS), for the files it names. */
  private async planText(id: number): Promise<string> {
    // A document the run has not written yet reads as nothing (git's error text is no plan).
    const show = async (name: string) => { const r = await gitRun(["show", `refs/heads/${branch(id)}:${runDir(id)}${name}`], this.o.dir); return r.exit === 0 ? r.out : ""; };
    return (await Promise.all(PLAN_DOCS.map(show))).join("\n");
  }
  /**
   * The other active runs of this project that share a file with this run's plan: one each run plans (read from its branch)
   * or already changed since its base. The plan is read from this run's folder, where the step just wrote it.
   */
  private async clashes(id: number): Promise<Clash[]> {
    const mine = plannedFiles(this.planHere(id));
    if (!mine.length) return [];
    const out: Clash[] = [];
    for (const other of await this.store.ids()) {
      if (other === id) continue;
      const rec = await this.store.load(other);
      // Ended, or merged already and in the deploy (its change is in main now): no other run's change to warn about.
      if (!rec?.base || isEnded(rec.run) || DEPLOY_STAGES.includes(rec.run.stage)) continue;
      const tip = `refs/heads/${branch(other)}`;
      if ((await gitRun(["rev-parse", "--verify", "--quiet", tip], this.o.dir)).exit !== 0) continue;
      const changed = (await names(this.o.dir, "diff", "--name-only", "--no-renames", rec.base, tip)).filter((f) => !isRunFile(f));
      const theirs = new Set([...changed, ...plannedFiles(await this.planText(other))]);
      const files = mine.filter((f) => theirs.has(f));
      if (files.length) out.push({ run: other, files });
    }
    return out;
  }

  /**
   * The G1 backstop: existing locked tests (at `base`, so not the Planner's own new ones) whose path or file name appears in
   * the Planner's artifacts or default answers. Plain text matching: deterministic, and it may over-flag, never under-flag a path.
   */
  private async lockedNamed(dir: string, cfg: ProjectConfig, base: string, own: string[], defaults: string[]): Promise<string[]> {
    if (!cfg.lockedPaths.length) return [];
    const existing = (await names(dir, "ls-tree", "-r", "--name-only", base, "--", ...cfg.lockedPaths)).filter((f) => !own.includes(f));
    const texts = [...defaults, ...own.filter((f) => !cfg.lockedPaths.some((l) => f.startsWith(l))).map((f) => { try { return readFileSync(path.join(dir, f), "utf8"); } catch { return ""; } })].join("\n");
    return existing.filter((f) => texts.includes(f) || texts.includes(path.posix.basename(f)));
  }

  /**
   * The plan's checklist into the log (See the work): after the Planner (replans too) and each Software Engineer step,
   * tasks.md is read and its list logged only when it differs from the last one logged. Redacted and capped (tasks.ts).
   */
  private async logTasks(s: State) {
    const f = this.file(s.run.id, ARTIFACTS.tasks);
    const tasks = existsSync(f) ? taskList(readFileSync(f, "utf8")) : [];
    if (!tasks.length) return;
    this.sync(s);
    const last = [...(await this.store.events(s.run.id)).events, ...s.pending].findLast((e) => e.tasks)?.tasks;
    if (sameTasks(tasks, last)) return;
    this.push(s, "Orchestrator", "step", "Task list updated", `${tasks.filter((t) => t.done).length} of ${tasks.length} done.`, { tasks });
  }

  /** The event log as the store holds it plus this step's events, written beside the evidence bundle with its sha256 (G2). */
  private async exportEvents(s: State) {
    this.sync(s);
    const all = [...(await this.store.events(s.run.id)).events, ...s.pending];
    const text = all.map((e) => `${JSON.stringify(e)}\n`).join("");
    writeFileSync(this.file(s.run.id, ARTIFACTS.events), text);
    s.exported = { seq: s.seq, sha256: createHash("sha256").update(text).digest("hex") };
  }
  /**
   * The files of a change that do not count towards the light path's limits (PRD 5.2 layer 2: lockfiles and generated
   * files), with their lines. Generated = git's `linguist-generated`, the mark GitHub reads to fold generated files in a pull
   * request, read from `.gitattributes` as it stands at `base`, the commit before the agent's change, so an agent that
   * writes its own `.gitattributes` cannot mark its code generated. Called after the gate staged the change (it is
   * committed later, by `apply`), so the lines come from the staged diff against `base`.
   */
  private async generated(dir: string, base: string, files: readonly string[]): Promise<{ files: string[]; lines: number }> {
    if (!files.length) return { files: [], lines: 0 };
    // Three words per file: its name, the attribute and what it is set to.
    const said = ((await git(dir, "check-attr", "-z", `--source=${base}`, "linguist-generated", "--", ...files)).stdout ?? "").split("\0");
    const marked = new Set(said.filter((_, i) => i % 3 === 0 && ["set", "true"].includes(said[i + 2]!)));
    const gen = files.filter((f) => marked.has(f) || LOCKFILES.includes(f.split("/").at(-1)!));
    if (!gen.length) return { files: [], lines: 0 };
    const lines = (await lineCounts(dir, base, "--cached")).reduce((n, f) => (gen.includes(f.path) ? n + f.added + f.removed : n), 0);
    return { files: gen, lines };
  }
  /** Lines added and removed per file of the run's change (code only: no run files under .aidlc/, the settings file counts); a binary file counts 0. */
  private async numstat(dir: string, base: string) {
    return (await lineCounts(dir, base, "HEAD")).filter((f) => !isRunFile(f.path));
  }
  private keptFile(id: number) { return path.join(this.o.home, "kept", `run-${id}.json`); }
  /** A refused change's allowed files, in the engine home (never in git) until the same agent has tried again. */
  private keep(id: number, actor: Agent, base: string, patch: string) {
    mkdirSync(path.dirname(this.keptFile(id)), { recursive: true });
    writeFileSync(this.keptFile(id), JSON.stringify({ actor, base, patch }));
  }
  /**
   * Puts them back before that agent's next try, on the same commit. They stay kept until that try has ended by itself
   * (`dropKept`): one cut off, or lost with its process, is no try. Another agent's step in between (a new plan), a moved
   * branch or a patch that no longer applies starts clean, as before.
   */
  private async restoreKept(s: State, actor: Agent, base: string): Promise<boolean> {
    const f = this.keptFile(s.run.id);
    if (!existsSync(f)) return false;
    try {
      const k = JSON.parse(readFileSync(f, "utf8")) as { actor: string; base: string; patch: string };
      if (k.actor === actor && k.base === base) {
        const file = `${f}.patch`;
        writeFileSync(file, k.patch.endsWith("\n") ? k.patch : `${k.patch}\n`);
        const r = await git(this.wd(s.run.id), "apply", "--whitespace=nowarn", file).catch(() => null);
        rmSync(file, { force: true });
        if (r?.exit === 0) return true;
      }
    } catch { /* unreadable: as if none was kept */ }
    this.dropKept(s.run.id);
    return false;
  }
  private dropKept(id: number) { rmSync(this.keptFile(id), { force: true }); }
  /** The locked acceptance tests the branch tracks. */
  private async acceptance(dir: string, cfg: ProjectConfig): Promise<string[]> {
    return cfg.lockedPaths.length ? names(dir, "ls-files", "--", ...cfg.lockedPaths) : [];
  }
  /** What the Orchestrator measured for the evidence bundle and the G2 card, all from git, CI and the run. */
  private async evidenceFacts(s: State, cfg: ProjectConfig): Promise<EvidenceFacts> {
    const d = this.wd(s.run.id), diff = (...a: string[]) => names(d, "diff", "--name-only", ...a);
    const changed = (await diff(`${s.base}..HEAD`)).filter((f) => !isRunFile(f));
    const gb = this.file(s.run.id, ARTIFACTS.goalBaseline);
    const acceptance = await this.acceptance(d, cfg), retired = shortPlan(s.run.planSummary, s.run.baselineVersion)?.retiredTests ?? [];
    const old = cfg.lockedPaths.length ? await diff("--no-renames", "--diff-filter=a", `${s.base}..HEAD`, "--", ...cfg.lockedPaths) : [];
    const kept = await Promise.all(old.map((f) => asApproved(d, s.base, "HEAD", f, retired)));
    return {
      goalBaseline: existsSync(gb) ? readFileSync(gb, "utf8") : null,
      ci: s.lastCi,
      acceptanceTests: acceptance,
      retired: retiredLines(retired),
      // None since they were locked, and none that main already held (this run's own are new files) but as the approved plan says.
      lockedUnchanged: !cfg.lockedPaths.length || ((await diff(`${s.lockedAt}..HEAD`, "--", ...cfg.lockedPaths)).length === 0
        && kept.every(Boolean)),
      changedFiles: changed,
      testsChanged: changed.filter((f) => /(^|\/)test\/|\.test\.ts$/.test(f)),
      builderTests: changed.filter((f) => /(^|\/)test\/|\.test\.ts$/.test(f) && !cfg.lockedPaths.some((l) => f.startsWith(l))),
      projectConfigUnchanged: (await diff(`${s.base}..HEAD`, "--", ".aidlc/project.json")).length === 0,
      killSwitchActive: existsSync(this.killFile),
      qa: s.lastQa,
      security: this.readSecurity(s.run.id),
      architectureReview: existsSync(this.file(s.run.id, ARTIFACTS.architectureReview)) ? readFileSync(this.file(s.run.id, ARTIFACTS.architectureReview), "utf8") : null,
      departures: this.departures(s.run.id),
      designDiffers: existsSync(this.file(s.run.id, ARTIFACTS.design)) ? designDiffers(readFileSync(this.file(s.run.id, ARTIFACTS.design), "utf8")) : null,
    };
  }
  /** The Software Engineer's last departures as the engine wrote them beside the run; null when none was written. */
  private departures(id: number): string[] | null {
    const f = this.file(id, DEPARTURES);
    return existsSync(f) ? readDepartures(readFileSync(f, "utf8")) : null;
  }
  /** The Security Engineer's last findings as written beside the run, or null when it did not review this run. */
  private readSecurity(id: number): SecurityFinding[] | null {
    const f = this.file(id, ARTIFACTS.securityReview);
    if (!existsSync(f)) return null;
    const m = readFileSync(f, "utf8").match(/<!-- findings: (.*) -->/);
    try { return m ? (JSON.parse(m[1]!) as SecurityFinding[]) : null; } catch { return null; }
  }

  // ------------------------------------------------------------ decisions' git effects (design ruling on WB 4, Option A)

  /**
   * Applies the run's pending effect to git and records it as its own event, in one save. A person decided on the version
   * recorded in the store; git is compared with what the decision stored, not with whatever the record holds by then, and a
   * mismatch is never applied: the run parks, "Changed after the decision". Every effect checks git before acting, so a
   * job retried after a crash never creates a branch twice or merges twice: it finds the effect done and only records it.
   */
  /** Applies the pending effect; false when it cannot go on now (waiting for the project's test server). */
  private async applyEffect(s: State): Promise<boolean | void> {
    const a = s.run.applying, id = s.run.id, now = this.o.now();
    if (!a) return;
    if (isDeployEffect(a)) return this.deployEffect(s, a);
    if (a.kind === "start") {
      // The run's area, as main holds it now (section 3.2): kept on the run to its end. One the settings no longer hold
      // refuses the run before its branch exists.
      if (s.run.areaId && !s.run.area) {
        const area = (await readProject(this.o.dir)).areas.find((x) => x.id === s.run.areaId);
        if (!area) {
          s.run = areaMissing(s.run, now);
          return this.save(s, "area not found");
        }
        s.run = areaResolved(s.run, area);
      }
      const exists = (await gitRun(["rev-parse", "--verify", "--quiet", `refs/heads/${branch(id)}`], this.o.dir)).exit === 0;
      if (!exists) await git(this.o.dir, "branch", branch(id), MAIN);
      await this.prepare(id);
      const base = (await git(this.wd(s.run.id), "merge-base", MAIN, "HEAD")).out.trim();
      s.base = s.lockedAt = base;
      s.head = await head(this.wd(s.run.id));
      const request = this.file(id, ARTIFACTS.request);
      if (!existsSync(request)) {
        mkdirSync(path.dirname(request), { recursive: true });
        writeFileSync(request, `# ${visibleText(s.run.title)}\n\n${visibleText(s.run.text)}\n\nRequested by ${s.run.requester}.\n`);
      }
      s.run = effectApplied(s.run, { kind: "start", sha: base }, now);
      return this.save(s, "request");
    }
    if (a.kind === "rebase") {
      // After a merge conflict (PRD 0.17 section 7): the branch starts again from the latest main, with the run's own files
      // (its .aidlc folder and the acceptance tests it added) carried over; the change itself is built again.
      const ref = `refs/heads/${branch(id)}`;
      const old = (await gitRun(["rev-parse", "--verify", "--quiet", ref], this.wd(s.run.id))).out.trim();
      const main = (await git(this.wd(s.run.id), "rev-parse", MAIN)).out.trim();
      let planAgain: boolean | "tests" = false;
      if (old && (await git(this.wd(s.run.id), "merge-base", MAIN, old)).out.trim() !== main) {
        const cfg = await readProject(this.wd(s.run.id));
        const from = (await git(this.wd(s.run.id), "merge-base", MAIN, old)).out.trim();
        const files = (filter: string, ...paths: string[]) => names(this.wd(s.run.id), "diff", "--name-only", "--no-renames", `--diff-filter=${filter}`, from, old, "--", ...paths);
        const own = [...await files("AM", runDir(id)), ...(cfg.lockedPaths.length ? await files("A", ...cfg.lockedPaths) : [])];
        // Made beside the branch, which moves in one step once the files are in: cut off before that, it still has its plan.
        await git(this.wd(s.run.id), "checkout", "-q", "--detach", MAIN);
        if (own.length) await git(this.wd(s.run.id), "checkout", old, "--", ...own.map((f) => `:(literal)${f}`));
        // The product's rules this request changes were approved with its plan: they come along, beside what main changed in
        // them. When both changed the same lines, the plan is written again and a person approves it again.
        const rules = !s.run.product && (await files("M", PRODUCT_PRD)).length > 0;
        if (rules) planAgain = !(await this.keepRules(this.wd(id), from, old));
        if (own.length || rules) {
          await git(this.wd(s.run.id), ...ORCHESTRATOR, "commit", "-q", "-m", `Run ${id}: restarted from main`, "--allow-empty");
        }
        await git(this.wd(s.run.id), "checkout", "-q", "-B", branch(id));
        // Main got another structure meanwhile: this plan's own would write over it, so it is planned and approved again.
        const meets = await structureMeets(this.wd(id), runDir(id), from, main);
        if (meets === "plan") planAgain = true;
        else if (meets === "main") {
          rmSync(this.file(id, RUN_STRUCTURE));
          await apply(this.wd(id), `Run ${id}: keeps the code structure of main`);
        }
        // What a person approved to leave out is what they read: main has it otherwise now, so they read it again.
        if (!planAgain && (await changedSince(this.wd(id), from, main, shortPlan(s.run.planSummary, s.run.baselineVersion)?.retiredTests ?? []))) planAgain = "tests";
      }
      s.base = main;
      const approved = planAgain ? undefined : s.run.log.findLast((e) => e.title === "G1 approved" && e.person)?.person;
      if (approved) { await this.retireTests(s, approved); await this.recordStructure(s, approved); }
      s.head = s.lockedAt = await head(this.wd(s.run.id));
      s.run = effectApplied(s.run, { kind: "rebase", sha: main }, now, { planAgain });
      return this.save(s, "branch restarted");
    }
    if (a.kind === "lock") {
      const gb = this.file(id, ARTIFACTS.goalBaseline);
      const inGit = existsSync(gb) ? sha256(readFileSync(gb)) : "missing";
      if (a.version && inGit !== a.version) {
        s.run = effectRefused(s.run, `The Goal Baseline in git is not the approved one (approved ${a.version.slice(0, 12)}, now ${inGit.slice(0, 12)}).`, now,
          inGit === "missing" ? {} : { baselineVersion: inGit });
        // Read again for the plan now in git, so the next plan approval shows its own short form or none (review C1).
        s.run = withPlanSummary(s.run, inGit === "missing" ? null : await this.planSummary(id, s.base));
        return this.save(s, "G1 approval not applied");
      }
      await this.retireTests(s, a.by);
      await this.recordStructure(s, a.by);
      s.lockedAt = await head(this.wd(s.run.id));
      s.run = effectApplied(s.run, { kind: "lock", sha: s.lockedAt }, now);
      return this.save(s, "acceptance tests locked");
    }
    if (s.run.product) {
      const wd = this.wd(id), moved = await productMoved(wd, (await git(wd, "merge-base", MAIN, "HEAD")).out.trim(), runDir(id), s.run.baselineVersion);
      if (moved.length) { s.run = effectRefused(s.run, `These files are not what was approved: ${moved.join(", ")}.`, now); return this.save(s, "G1 approval not applied"); }
    }
    // One merge at a time per repository (kontrak-agent-0.79 section 2): a second run's merge waits for the first.
    return withMergeLock(this.wd(s.run.id), () => this.mergeRun(s, a, now));
  }

  /** Puts a run's change of the product's PRD on the one main has now, staged; false, and main's stays, when they don't go together. */
  private async keepRules(wd: string, from: string, old: string): Promise<boolean> {
    const dir = mkdtempSync(path.join(tmpdir(), "aidlc-rules-"));
    try {
      const at = await Promise.all((["HEAD", from, old] as const).map(async (commit, i) => {
        const r = await gitRun(["show", `${commit}:${PRODUCT_PRD}`], wd), file = path.join(dir, `${i}.md`);
        if (r.exit === 0) writeFileSync(file, r.stdout ?? "");
        return r.exit === 0 ? file : null;
      }));
      if (at.includes(null)) return false; // main has none any more
      const merged = await gitRun(["merge-file", "-p", ...(at as string[])], wd);
      if (merged.exit !== 0) return false;
      writeFileSync(path.join(wd, PRODUCT_PRD), merged.stdout ?? "");
      await git(wd, "add", "--", PRODUCT_PRD);
      return true;
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }

  /**
   * Whether a run goes on to deploy after its merge: main's settings from before it; `added` when it brings the first ones.
   * Settings main could not read and this run repaired (or took out) end it too: it would only ever read the broken ones,
   * so it parked for good. Broken ones it left broken still park, so someone hears of them.
   */
  private async deployAfter(id: number, merged: string): Promise<{ deploy: boolean; added?: boolean; fixed?: boolean; phone?: boolean }> {
    const before = await readOwnerDeploy(this.wd(id), merged);
    if (before?.ok) return { deploy: true };
    const after = await readDeploy(this.wd(id), merged);
    if (!before) return { deploy: false, added: after !== null, ...(after === null && (await phoneKind(this.wd(id), merged)) === "mobile" ? { phone: true } : {}) };
    return after && !after.ok ? { deploy: true } : { deploy: false, fixed: after !== null };
  }
  /** The merge effect, under the repository's merge lock: recorded if done, refused if git moved, synced if main moved. */
  private async mergeRun(s: State, a: { kind: "merge"; sha: string | null; by: string }, now: number) {
    const id = s.run.id;
    let tip = await head(this.wd(s.run.id));
    if ((await gitRun(["merge-base", "--is-ancestor", tip, MAIN], this.wd(s.run.id))).exit === 0) {
      // Merged before its event was saved (a crash): record it, never merge again. Defence in depth: git also refuses a
      // second merge ("Already up to date"), so the green crash test does not prove this check on its own.
      // The version is this run's own merge commit (the one whose second parent is the run's tip), never main's head, which
      // may be a later run's merge by now.
      const merges = (await git(this.wd(s.run.id), "log", "--merges", "--ancestry-path", "--format=%H %P", `${tip}..${MAIN}`)).out.trim().split(/\r?\n/);
      const own = merges.map((l) => l.split(" ")).filter((p) => p[2] === tip).at(-1)?.[0];
      const main = own ?? (await git(this.wd(s.run.id), "rev-parse", MAIN)).out.trim();
      s.run = effectApplied(s.run, { kind: "merge", sha: main }, now, s.run.product ? {} : await this.deployAfter(s.run.id, main));
      await this.save(s, "merge recorded");
      // The push the crash cut short; pushing main again is harmless when it went through.
      if (this.o.pushTo) await this.pushMain(s, this.o.pushTo);
      return;
    }
    const changed = async (from: string, to: string) => (await names(this.wd(s.run.id), "diff", "--name-only", "--no-renames", from, to)).filter((f) => !isRunFile(f));
    // Synced before its event was saved (a crash between the sync's merge and the save): the tip is this run's own sync
    // commit, so the sync is recorded from it, never read as commits made after the approval.
    const [subject, parents] = (await git(this.wd(s.run.id), "log", "-1", "--format=%s%x00%P", tip)).out.trim().split("\0") as [string, string];
    const [own, mainAt] = parents.split(" ");
    if (subject === `Run ${id}: synced with main` && own && mainAt) {
      const fork = (await git(this.wd(s.run.id), "merge-base", own, mainAt)).out.trim();
      const onMain = await changed(fork, mainAt);
      s.base = mainAt;
      s.head = s.lockedAt = tip;
      s.run = syncedWithMain(s.run, mainAt, (await changed(fork, own)).filter((f) => onMain.includes(f)), now);
      return this.save(s, "sync recorded");
    }
    // Two runs that both only wrote down how the project is laid out: main's stands, and nobody has to approve anything again for it.
    const latest = (await git(this.wd(s.run.id), "rev-parse", MAIN)).out.trim(), since = (await git(this.wd(s.run.id), "merge-base", latest, tip)).out.trim();
    const ofMain = (await structureMeets(this.wd(id), runDir(id), since, latest)) === "main";
    const moved = a.sha ? (await changed(a.sha, tip)).filter((f) => !(ofMain && f === STRUCTURE_FILE)) : [];
    if (moved.length) {
      s.run = effectRefused(s.run, `Commits after the approved one (${a.sha!.slice(0, 7)}..${tip.slice(0, 7)}) changed ${moved.join(", ")}.`, now);
      return this.save(s, "G2 approval not applied");
    }
    // A change that no longer fits main (another run merged the same lines first) is never half merged: merge-tree tries
    // the merge without touching main or the working copy, and a conflict parks the run (PRD 0.17 section 7).
    if (ofMain && (await changed(latest, tip)).includes(STRUCTURE_FILE)) {
      await git(this.wd(id), "checkout", latest, "--", STRUCTURE_FILE);
      await git(this.wd(id), ...ORCHESTRATOR, "commit", "-q", "-m", `Run ${id}: keeps the code structure of main`);
      tip = await head(this.wd(id));
    }
    const trial = await gitRun(["merge-tree", "--write-tree", "-z", "--name-only", "--no-messages", latest, tip], this.wd(s.run.id));
    const [tree, ...clashing] = (trial.stdout ?? "").split("\0") as [string, ...string[]];
    if (trial.exit === 1) {
      const files = clashing.filter(Boolean);
      s.run = mergeConflicted(s.run, files, now);
      return this.save(s, "merge conflict");
    }
    if (trial.exit !== 0) throw new Error(`git merge-tree failed (${trial.exit}).`);
    // Sync before merge (PRD section 7): main moved since this run was checked, so its approval was given on code never
    // tested with what reached main meanwhile. The branch takes the latest main and the checks run again before any merge.
    const fork = (await git(this.wd(s.run.id), "merge-base", latest, tip)).out.trim();
    if (fork !== latest) {
      const onMain = await changed(fork, latest);
      const overlap = (await changed(fork, tip)).filter((f) => onMain.includes(f));
      // Documents need no checks again: they go in beside what reached main, unless main changed the same ones.
      if (s.run.product && overlap.length) { s.run = mergeConflicted(s.run, overlap, now); return this.save(s, "merge conflict"); }
    }
    // Main changed a test the approved plan takes out: nobody read what would go now, so no sync does it. As for two changes of the
    // same lines, a person decides, and a restart from main asks for the plan's approval again.
    const list = shortPlan(s.run.planSummary, s.run.baselineVersion)?.retiredTests ?? [], other: string[] = [];
    for (const r of fork === latest ? [] : list) if (!other.includes(r.file) && (await changedSince(this.wd(id), fork, latest, [r]))) other.push(r.file);
    if (other.length) { s.run = mergeConflicted(s.run, other, now); return this.save(s, "merge conflict"); }
    if (fork !== latest && !s.run.product) {
      const onMain = await changed(fork, latest);
      const overlap = (await changed(fork, tip)).filter((f) => onMain.includes(f));
      await git(this.wd(s.run.id), ...ORCHESTRATOR, "merge", "-q", "--no-ff", "-m", `Run ${id}: synced with main`, latest);
      // From here the run's own change is measured against the latest main (QA's diff, the evidence, the Security trigger).
      s.base = latest;
      s.head = s.lockedAt = await head(this.wd(s.run.id));
      s.run = syncedWithMain(s.run, latest, overlap, now);
      return this.save(s, "synced with main");
    }
    // The merge commit is made from the tree merge-tree wrote, without checking main out (other runs work in their own
    // folders meanwhile), and main moves only from the commit it was built on: a main that moved since is never overwritten.
    const merged = (await git(this.wd(s.run.id), ...ORCHESTRATOR, "commit-tree", tree, "-p", latest, "-p", tip, "-m", `Merge run ${id}: ${s.run.title}`)).out.trim();
    await git(this.wd(s.run.id), "update-ref", "-m", `Merge run ${id}`, "refs/heads/main", merged, latest);
    await this.mainMoved(latest, merged);
    // With deploy settings on main the run goes on to the test server (kontrak G3 section 1); without, it ends merged.
    s.run = effectApplied(s.run, { kind: "merge", sha: merged }, now, s.run.product ? {} : await this.deployAfter(s.run.id, merged));
    await this.save(s, "merged");
    // G2 approved means merged and pushed (owner, 17 Dec 2026), also for a merge reached after a sync.
    if (this.o.pushTo) await this.pushMain(s, this.o.pushTo);
  }

  // ------------------------------------------------------------ deploy, G3 and rollback (kontrak G3, PRD 8.6 step 2)

  private secretValues(names: readonly string[]): Record<string, string> {
    return Object.fromEntries(names.flatMap((n) => { const v = this.o.secrets(n); return v ? [[n, v]] : []; }));
  }
  /** One deploy command on the run's log: an Orchestrator `command` event, its deploy step, its last lines (keys masked). */
  private logRun(s: State, r: DeployRun, version?: string | null) {
    this.push(s, "Orchestrator", "command", `Ran ${r.command}`, r.tail.slice(-2000) || (r.exit == null ? "Running as the server." : "No output."),
      { command: r.command, ms: r.ms, deploy: r.step, ...(r.exit != null ? { exit: r.exit } : {}), ...(version ? { version } : {}) });
  }
  private launchOpts(target: "staging" | "production", id: number, step: string) {
    return { logFile: path.join(deployDir(this.deployHome), `${step}-run-${id}.log`), homeDir: path.join(deployDir(this.deployHome), `home-${target}`), pollMs: this.o.deployPollMs };
  }
  /**
   * Production's folder brought to `sha` (`liveTree`). What gave way in it, or came back, is saved in the log at once: a
   * step that dies after this would lose it.
   */
  private async liveFolder(s: State, sha: string, had: string | null): Promise<string> {
    const at = new Date(this.o.now()).toISOString().slice(0, 19).replaceAll(":", "-");
    const { dir, notes } = await liveTree(this.o.dir, this.deployHome, sha, had, `${at}-run-${s.run.id}`);
    if (!notes.length) return dir;
    this.sync(s);
    for (const n of notes) {
      const files = n.files.slice(0, 10).join(", ") + (n.files.length > 10 ? ` and ${n.files.length - 10} more` : "");
      if (n.what === "aside") this.push(s, "Orchestrator", "step", "Live app's own files set aside", `This version brings files with these names, so the live app's own were set aside: ${files}. They are kept in the project's deploy folder, in ${n.folder}.`);
      else if (n.what === "back") this.push(s, "Orchestrator", "step", "Live app's own files put back", `These files are again as the live app left them when this version was last live: ${files}.`);
      else this.push(s, "Orchestrator", "step", "Live app's own files left in place", `This version does not have these files, but the live app changed them, so they stay where they are: ${files}.`);
    }
    await this.save(s, "the live app's own files");
    liveTold(this.deployHome);
    return dir;
  }
  /** Whether a run still needs the test server it holds: at G3 or starting it, stopping it, or parked from there. */
  private needsTestServer(r: RunState): boolean {
    if (isEnded(r)) return false;
    if (r.stage === "g3" || r.stage === "staging" || r.applying?.kind === "stopStaging") return true;
    return r.stage === "parked" && (r.from === "g3" || r.from === "staging");
  }
  /**
   * Takes the project's one test server for this run (kontrak G3 section 7): null when it is this run's now, else the run
   * that holds it. A slot left by a run that no longer needs it has its server stopped and is freed first.
   */
  private async claimStaging(id: number, sha: string): Promise<number | null> {
    for (let i = 0; i < 3; i++) {
      if (takeSlot(this.deployHome, "staging", { run: id, sha, pid: null, startedAt: null, dir: null, at: this.o.now() })) return null;
      const slot = readSlot(this.deployHome, "staging");
      if (slot?.run === id) return null;
      const other = slot ? await this.store.load(slot.run) : null;
      if (slot && other && this.needsTestServer(other.run)) return slot.run;
      // A server no run needs any more that will not stop would hold the queue for good: the step fails and says so.
      if (slot && !(await stopOwn(slot))) throw new Error(`The test server of run ${slot.run} (process ${slot.pid}) did not stop, and that run no longer needs it. Stop it by hand, then resume.`);
      await dropWorktree(this.o.dir, slot?.dir ?? null);
      writeSlot(this.deployHome, "staging", null);
    }
    throw new Error("The test server's slot could not be taken.");
  }
  /** Stops this run's test server and frees the slot; the problem in words when its process did not stop. */
  private async stopStagingOf(id: number): Promise<string | null> {
    const slot = readSlot(this.deployHome, "staging");
    if (!slot || slot.run !== id) return null;
    if (!(await stopOwn(slot))) return `The test server (process ${slot.pid}) did not stop.`;
    await dropWorktree(this.o.dir, slot.dir);
    writeSlot(this.deployHome, "staging", null);
    return null;
  }
  /**
   * A deploy step. Whatever goes wrong inside it (git, the file system) becomes the step's own failure, never an error
   * that would leave the run where no one can move it: a readiness check not ready, a command failed, a rollback failed.
   */
  private async deployEffect(s: State, a: DeployEffect): Promise<boolean> {
    try {
      return await this.deployStep(s, a);
    } catch (e) {
      const why = `The deploy step stopped: ${(e as Error).message}`.slice(0, 280);
      // A test server this step started is stopped by its PID (the slot has it from the moment it started).
      if (a.kind === "staging") await this.stopStagingOf(s.run.id).catch(() => null);
      if (a.kind === "staging" && !a.ready) {
        s.run = deployReadiness(s.run, { config: false, secrets: [], problem: why }, this.o.now());
      } else if (a.kind === "rollback") s.run = rollbackFailed(s.run, why, this.o.now());
      else s.run = deployCommandFailed(s.run, why, this.o.now());
      await this.save(s, "deploy step failed");
      return true;
    }
  }
  private async deployStep(s: State, a: DeployEffect): Promise<boolean> {
    const id = s.run.id, now = () => this.o.now();
    if (a.kind === "staging" && !a.ready) {
      const holder = a.sha ? await this.claimStaging(id, a.sha) : null;
      if (holder != null) {
        // Waits its turn, said once; the step stops until the other run is released or cancelled.
        const said = (await this.store.events(id)).events.filter((e) => e.kind !== "apply").at(-1)?.title === "Queued";
        if (!said) {
          this.sync(s);
          this.push(s, "Orchestrator", "queue", "Queued", `Waiting for the project's test server: run ${holder} is using it until it is released or cancelled.`);
          await this.save(s, "queued for the test server");
        }
        return false;
      }
      const read = a.sha ? await readOwnerDeploy(this.o.dir, a.sha) : null;
      const readiness: Readiness = read ? readinessOf(read, (n) => !!this.o.secrets(n))
        : { config: false, secrets: [], problem: "The deploy settings are not in .aidlc/project.json on main as it was before this run was merged" };
      s.run = deployReadiness(s.run, readiness, now());
      // Not ready: the run parks and lets the test server go, so a queued run is not held up by a missing key.
      if (!s.run.applying) await this.stopStagingOf(id);
      await this.save(s, "deploy readiness checked");
      return true;
    }
    if (a.kind === "staging") {
      const read = a.sha ? await readOwnerDeploy(this.o.dir, a.sha) : null;
      if (!read?.ok || !a.sha) { s.run = deployCommandFailed(s.run, "The deploy settings could not be read.", now()); await this.save(s, "test server not started"); return true; }
      // The slot was taken at the readiness check; taken again here in case it was freed meanwhile.
      if ((await this.claimStaging(id, a.sha)) != null) { s.run = deployCommandFailed(s.run, "Another run holds the project's test server.", now()); await this.save(s, "test server not started"); return true; }
      // A step tried again (a crash during the health check, a resume) first stops the server its last try started.
      const last = readSlot(this.deployHome, "staging");
      if (last?.run === id && last.pid != null && !(await stopOwn(last))) {
        s.run = deployCommandFailed(s.run, `The test server from the last try (process ${last.pid}) did not stop.`, now());
        await this.save(s, "test server not started");
        return true;
      }
      const d = read.deploy, dir = await worktree(this.o.dir, this.deployHome, "staging", a.sha), sha = a.sha;
      const base: Slot = { run: id, sha, pid: null, startedAt: null, dir, at: now() };
      writeSlot(this.deployHome, "staging", base);
      const out = await launch({ cwd: dir, command: d.staging.command, url: d.staging.health, target: "staging", step: "staging", timeoutSec: d.healthTimeoutSec,
        extraEnv: { AIDLC_DEPLOY_SHA: sha }, secrets: [], checkFree: true, ...this.launchOpts("staging", id, "staging"),
        onStart: (pid, startedAt) => writeSlot(this.deployHome, "staging", { ...base, pid, startedAt }) });
      this.sync(s);
      this.logRun(s, out.run);
      s.run = out.failed ? deployCommandFailed(s.run, out.failed, now()) : stagingChecked(s.run, out.health, now());
      if (s.run.stage === "g3") writeSlot(this.deployHome, "staging", { ...base, pid: out.pid, startedAt: out.startedAt });
      else await this.stopStagingOf(id);
      await this.save(s, s.run.stage === "g3" ? "test server healthy" : "test server not healthy");
      return true;
    }
    if (a.kind === "stopStaging") {
      const slot = readSlot(this.deployHome, "staging"), t0 = performance.now();
      const problem = await this.stopStagingOf(id);
      // Each deploy step is a command event (kontrak G3 section 5), the stop included.
      if (slot?.run === id && slot.pid != null) {
        this.sync(s);
        this.logRun(s, { step: "stop", command: `stop process ${slot.pid}`, exit: problem ? 1 : 0, ms: Math.max(1, Math.round(performance.now() - t0)), tail: problem ?? "Stopped." });
      }
      s.run = problem ? deployCommandFailed(s.run, problem, now()) : effectApplied(s.run, { kind: "stopStaging", sha: "" }, now());
      await this.save(s, "test server stopped");
      return true;
    }
    if (a.kind === "release") return this.release(s, a.sha);
    // Once live a person asked for it; before that it follows a release that failed, also when a person resumes it.
    return this.rollback(s, s.run.stage === "releasing");
  }
  /**
   * Puts the tested commit in production (kontrak G3 section 3). The version live now stops first; if it does not, nothing
   * in production changed and the release fails. The production slot is this run's from then on, with the releases before
   * it (`history`, newest last), so a rollback knows what to put back, also after several rollbacks. A release tried again
   * (its save was lost) keeps the history it had, never itself as the version before. Its folder stays from release to
   * release, with what the app wrote there.
   */
  private async release(s: State, sha: string | null): Promise<boolean> {
    const id = s.run.id, now = () => this.o.now();
    const read = sha ? await readOwnerDeploy(this.o.dir, sha) : null;
    if (!read?.ok || !sha) { s.run = deployCommandFailed(s.run, "The deploy settings could not be read.", now()); await this.save(s, "release failed"); return true; }
    const d = read.deploy, before = readSlot(this.deployHome, "production"), mine = before?.run === id;
    // Tried again after its save was lost: the slot is from this very release, not from an earlier one that was never put back.
    const again = mine && before.at >= (s.run.log.findLast((e) => e.title === "G3 released")?.at ?? 0);
    const missing = d.production.secrets.filter((n) => !this.o.secrets(n));
    // What would make it fail is looked for while production is as it was: then a person decides again, and nothing is put back.
    const block = again ? null : missing.length ? { kind: "keys" as const, keys: missing } : await this.addressTaken(d.production.health, before);
    if (block) { s.run = releaseBlocked(s.run, block, now()); await this.save(s, "release not started"); return true; }
    if (!again) await this.o.onRelease?.();
    // A release tried again had begun already: without its keys it fails, and the version before goes back.
    if (missing.length) {
      s.run = deployCommandFailed(s.run, `The deploy key ${missing.join(", ")} is not set any more. Production is not touched.`, now());
      await this.save(s, "release failed");
      return true;
    }
    // A version with no commit (production stopped by an earlier rollback) is nothing to go back to.
    const history: Release[] = mine ? before.history ?? [] : before?.sha ? [...(before.history ?? []), { run: before.run, sha: before.sha }] : before?.history ?? [];
    const kept = await this.stopStagingOf(id);
    if (kept) { s.run = deployCommandFailed(s.run, `${kept} Production is not touched.`, now()); await this.save(s, "release failed"); return true; }
    if (before && !again && !(await stopOwn(before))) {
      s.run = deployCommandFailed(s.run, `The version live now (process ${before.pid}) did not stop, so nothing in production changed.`, now());
      await this.save(s, "release failed");
      return true;
    }
    // A release tried again stops its last try's server first; until it has, the slot keeps that PID.
    if (again && !(await stopOwn(before!))) {
      s.run = deployCommandFailed(s.run, `The server of the last try (process ${before!.pid}) did not stop.`, now());
      await this.save(s, "release failed");
      return true;
    }
    // From here production is this run's: whatever fails next, the automatic rollback puts the version before back.
    const slot: Slot = { run: id, sha, pid: null, startedAt: null, dir: before?.dir ?? null, at: now(), history, unbegun: again ? before!.unbegun : true, script: again ? before!.script : scriptLive(before) };
    writeSlot(this.deployHome, "production", slot);
    const dir = slot.dir = await this.liveFolder(s, sha, slot.dir);
    writeSlot(this.deployHome, "production", slot);
    const keys = this.secretValues(d.production.secrets);
    const out = await launch({ cwd: dir, command: d.production.command, url: d.production.health, target: "production", step: "production", timeoutSec: d.healthTimeoutSec,
      // A production on this computer is checked free first, like the test server; one elsewhere (a deploy script to a
      // host) answers all along, and its health after the command is the check. So does a local version a deploy script
      // put live: no process of the engine's runs it, so the script itself replaces it.
      extraEnv: { ...keys, AIDLC_DEPLOY_SHA: sha }, secrets: Object.values(keys), checkFree: isLoopback(d.production.health) && !slot.script, ...this.launchOpts("production", id, "production"),
      onStart: (pid, startedAt) => { slot.unbegun = false; writeSlot(this.deployHome, "production", { ...slot, pid, startedAt }); } });
    writeSlot(this.deployHome, "production", { ...slot, pid: out.pid, startedAt: out.startedAt, script: slot.script || out.run.exit === 0 });
    this.sync(s);
    this.logRun(s, out.run, history.at(-1)?.sha ?? null);
    s.run = out.failed ? deployCommandFailed(s.run, out.failed, now()) : productionChecked(s.run, out.health, now());
    await this.save(s, s.run.stage === "live" ? "live" : "production not healthy");
    return true;
  }
  /**
   * Who has production's address on this computer when it is not the version live now, which stops and makes room (PRD 19.6
   * R-1). An address elsewhere answers all along, and so does one a deploy script serves: the release itself replaces that.
   */
  private async addressTaken(url: string, before: Slot | null): Promise<ReleaseBlock | null> {
    if (!isLoopback(url) || scriptLive(before) || before?.script) return null;
    const port = portOf(url);
    if (before?.sha && (await isOwn(before))) {
      const was = await readReleaseDeploy(this.o.dir, before.sha);
      // Settings that cannot be read any more say nothing of its address: taken as the same one, as before this check.
      if (!was?.ok || (isLoopback(was.deploy.production.health) && portOf(was.deploy.production.health) === port)) return null;
    }
    if ((await answers(url)) === null && (await answersOn(port)) !== true) return null;
    // Only a name for the card: whatever goes wrong while it is looked up, the address is taken all the same.
    const project = (await this.o.projectOnPort?.(port).catch(() => null)) ?? null;
    return { kind: "address", address: new URL(url).href, ...(project ? { project } : {}) };
  }
  /**
   * Puts the version before this run's back (kontrak G3 section 3): this release's rollback command when it has one, else
   * the previous commit started again with its own production settings (the ones that released it, so a broken command
   * in this release cannot break its rollback too); with neither an earlier version nor a rollback command, this run's
   * version is stopped, as production was before its first release. It puts the code back, never what the app wrote:
   * that stays in production's folder. `auto`: after a failed release; when that release
   * never reached production (the slot is not this run's), there is nothing to undo and production stays as it was. One
   * already done, its save lost in a crash, is only recorded.
   */
  private async rollback(s: State, auto: boolean): Promise<boolean> {
    const id = s.run.id, now = () => this.o.now(), slot = readSlot(this.deployHome, "production");
    const fail = async (why: string) => { s.run = rollbackFailed(s.run, why, now()); await this.save(s, "rollback failed"); return true; };
    if (!slot || slot.run !== id) {
      if (slot?.undone?.run === id) {
        s.run = effectApplied(s.run, { kind: "rollback", sha: slot.sha }, now(), { nothingBefore: slot.undone.nothingBefore });
        await this.save(s, "rolled back");
        return true;
      }
      if (auto) {
        s.run = effectApplied(s.run, { kind: "rollback", sha: slot?.sha ?? "" }, now(), { nothingBefore: !slot?.sha });
        await this.save(s, "nothing to roll back");
        return true;
      }
      return fail(slot?.sha ? `Only the latest release can be rolled back: run ${slot.run} is live now.` : "The engine has no record of a release in production.");
    }
    const history = slot.history ?? [], target = history.at(-1) ?? null;
    // The rollback uses the settings in force when each release went live, never ones the run rolled back could change.
    const read = await readReleaseDeploy(this.o.dir, slot.sha);
    // A release whose command never ran has nothing its own rollback command could undo: the version before starts again.
    const own = read?.ok && !slot.unbegun ? read.deploy : null;
    if (!(await stopOwn(slot))) return fail(`This release's server (process ${slot.pid}) did not stop.`);
    writeSlot(this.deployHome, "production", { ...slot, pid: null, startedAt: null });
    if (!own?.rollback && !target) {
      writeSlot(this.deployHome, "production", { run: 0, sha: "", pid: null, startedAt: null, dir: slot.dir, at: now(), history: [], undone: { run: id, nothingBefore: true } });
      s.run = effectApplied(s.run, { kind: "rollback", sha: "" }, now(), { nothingBefore: true });
      await this.save(s, "rolled back");
      return true;
    }
    let was = own;
    if (!own?.rollback) {
      const prev = await readReleaseDeploy(this.o.dir, target!.sha);
      if (!prev?.ok) return fail("The deploy settings of the previous version could not be read.");
      was = prev.deploy;
    }
    const keys = this.secretValues(was!.production.secrets), script = slot.script ?? scriptLive(slot);
    // A rollback command runs in this release's checkout.
    const dir = await this.liveFolder(s, own?.rollback ? slot.sha : target!.sha, slot.dir);
    const out = await launch({ cwd: dir, command: own?.rollback ? own.rollback.command : was!.production.command, url: was!.production.health, target: "production",
      step: "rollback", timeoutSec: was!.healthTimeoutSec, extraEnv: { ...keys, AIDLC_DEPLOY_SHA: target?.sha ?? "" }, secrets: Object.values(keys), checkFree: isLoopback(was!.production.health) && !script,
      ...this.launchOpts("production", id, "rollback"),
      onStart: (pid, startedAt) => writeSlot(this.deployHome, "production", { ...slot, pid, startedAt }) });
    this.sync(s);
    this.logRun(s, out.run, target?.sha ?? null);
    if (out.failed || !out.health.ok) return fail(out.failed ?? `Production did not answer as healthy after the rollback (${out.health.status ?? "no answer"}).`);
    // Production is the version before now, with the history before it; a rollback command with no earlier version leaves
    // whatever it started, kept by its PID.
    writeSlot(this.deployHome, "production", { run: target?.run ?? 0, sha: target?.sha ?? "", pid: out.pid, startedAt: out.startedAt, dir, at: now(), history: history.slice(0, -1), undone: { run: id, nothingBefore: false }, script: script || out.run.exit === 0 });
    s.run = effectApplied(s.run, { kind: "rollback", sha: target?.sha ?? "" }, now());
    await this.save(s, "rolled back");
    return true;
  }

  /** `git push <remote> main` after a merge, logged either way; the run stays merged when the push fails. */
  private async pushMain(s: State, remote: string): Promise<void> {
    const main = (await git(this.o.dir, "rev-parse", MAIN)).out.trim();
    const r = await gitRun(["push", remote, `${MAIN}:${MAIN}`], this.o.dir, 300_000, { ...scrubbedEnv(), GIT_TERMINAL_PROMPT: "0" });
    if (r.exit === 0) this.push(s, "Orchestrator", "apply", "Pushed to the remote", `main at ${main.slice(0, 7)} pushed to ${remote}.`);
    else this.push(s, "Orchestrator", "apply", "Push failed", `git push ${remote} main failed (${r.exit}): ${r.out.trim().slice(-500)} The merge stays on the local main.`);
    await this.save(s, r.exit === 0 ? "pushed" : "push failed");
  }

  // ------------------------------------------------------------ people

  /** The viewer a person acts as: from the project's members when there is a project, else as the caller says. */
  private as(v: Viewer, act: Act, r: RunState | null): Viewer {
    if (!this.o.project) return v;
    const w = viewerFor(this.o.project, v.person, act, r ?? newRun({ id: 0, title: "-", text: "-", requester: "-", at: 0 }), this.o.now());
    if (typeof w === "string") throw new Error(w);
    return w;
  }
  private async decide(id: number, d: "g1" | "g2" | "answer" | "parked" | "g3" | "rollback", v0: Viewer, choice: string, reason: string, version: string | undefined,
    f: (r: RunState, v: Viewer) => RunState | null, message: string, untriedRead = false): Promise<State> {
    const s = await this.state(id);
    const v = this.as(v0, d, s.run);
    await this.checkGit(s, d);
    const nr = f(s.run, v);
    if (!nr) throw new Error(decisionProblem(v, s.run, d, choice, reason, version, this.o.policy, untriedRead) ?? "This decision is not possible on this run now.");
    s.run = nr;
    await this.save(s, `${message} by ${v.person}`);
    return s;
  }
  /** G1 and G2 are checked against git when decided: what is on the run branch must still be what the decision is bound to. */
  private async checkGit(s: State, d: "g1" | "g2" | "answer" | "parked" | "g3" | "rollback") {
    const r = s.run;
    if (d === "g1" && r.stage === "g1" && r.baselineVersion) {
      const gb = this.file(r.id, ARTIFACTS.goalBaseline);
      const now = r.product ? (await blobHash(this.wd(r.id), `HEAD:${runDir(r.id)}${ARTIFACTS.product}`)) ?? "missing" : existsSync(gb) ? sha256(readFileSync(gb)) : "missing";
      if (now !== r.baselineVersion) throw new Error(`The Goal Baseline in git changed since it was bound (${r.baselineVersion}, now ${now}). G1 is refused; the Planner's baseline must be read again.`);
    }
    if (d === "g2" && r.stage === "verified" && r.reviewSha) {
      const moved = (await names(this.wd(s.run.id), "diff", "--name-only", r.reviewSha, "HEAD")).filter((f) => !isRunFile(f));
      if (moved.length) throw new Error(`The code changed after QA judged it (${moved.join(", ")}). G2 is refused; the change must go through CI and QA again.`);
    }
  }
  /** `version`: the Goal Baseline version the person read (refused when it changed since). */
  async decideG1(id: number, v: Viewer, d: "approve" | "change" | "reject", reason: string, version?: string): Promise<RunState> {
    const s = await this.decide(id, "g1", v, d, reason, version, (r, w) => decideG1(r, w, d, reason, this.o.now(), version), `G1 ${d}`);
    if (s.run.applying) await this.applyEffect(s);
    return s.run;
  }
  /** `sha`: the commit the person read (refused when the change moved on). A high-risk run merges after enough approvals. */
  async decideG2(id: number, v: Viewer, d: "approve" | "rework" | "reject", reason: string, sha?: string, untriedRead = false): Promise<RunState> {
    const s = await this.decide(id, "g2", v, d, reason, sha, (r, w) => decideG2(r, w, d, reason, this.o.now(), this.o.policy, sha, untriedRead), `G2 ${d}`, untriedRead);
    // A merge is pushed where it happens (mergeRun), so a merge reached later, after a sync, is pushed too.
    if (s.run.applying) await this.applyEffect(s);
    return s.run;
  }
  /**
   * G3 (kontrak G3 section 2): release puts the tested version in production and checks its health; hold keeps the test
   * server; cancel stops it and ends the run merged. The requester, a Product Owner or an Admin (PRD 0.78, 1.09).
   */
  async decideG3(id: number, v: Viewer, d: "release" | "hold" | "cancel", reason: string): Promise<RunState> {
    if (d === "release") await this.notOlder(id);
    const s = await this.decide(id, "g3", v, d, reason, undefined, (r, w) => decideG3(r, w, d, reason, this.o.now(), this.o.policy), `G3 ${d}`);
    if (s.run.applying) await this.applyEffect(s);
    return s.run;
  }
  /** Refuses to bring a version towards production while one merged after it is live there, or on its way. */
  private async notOlder(id: number): Promise<void> {
    const newer = newerLive(await this.everyRun(), await this.peek(id));
    if (newer) throw new Error(blockText({ code: "newerLive", run: newer.id }));
  }
  private async everyRun(): Promise<{ id: number; run: RunState }[]> {
    const all: { id: number; run: RunState }[] = [];
    for (const n of await this.store.ids()) all.push({ id: n, run: await this.peek(n) });
    return all;
  }
  /** A rollback once live: only the project's latest live run, so a newer release is never taken out unseen. */
  async decideRollback(id: number, v: Viewer, reason: string): Promise<RunState> {
    const live = readSlot(this.deployHome, "production");
    if ((await this.peek(id)).stage === "live" && live?.run !== id) {
      throw new Error(live?.sha ? `Only the latest release can be rolled back: run ${live.run} is live now.` : "The engine has no record of a release in production.");
    }
    const s = await this.decide(id, "rollback", v, "rollback", reason, undefined, (r, w) => decideRollback(r, w, reason, this.o.now(), this.o.policy), "rollback asked");
    if (s.run.applying) await this.applyEffect(s);
    return s.run;
  }
  /**
   * The version in main that is not live is released again (PRD 19.6 R-3): the readiness check and the test server, then G3 as
   * always, with no agent called. Only the version merged last: main holds every earlier change too. Who may release may ask it.
   */
  async decideReleaseAgain(id: number, v: Viewer, reason: string): Promise<RunState> {
    const newest = versionInMain(await this.everyRun()), problem = releaseAgainProblem(await this.peek(id));
    if (problem) throw new Error(problem);
    if (newest && newest.id !== id) throw new Error(`Run ${newest.id} brought a newer version to main, so only that one can be released.`);
    // Whoever could release it: asked of the seat, since the run itself is over and would only say who ended it.
    const seat = releaseSeat(await this.peek(id)), no = blockReason(this.as(v, "g3", seat), seat, "g3");
    if (no) throw new Error(no);
    return (await this.decide(id, "g3", v, "again", reason, undefined, (r, w) => decideReleaseAgain(r, w, reason, this.o.now()), "release asked again")).run;
  }
  /** The checks once more on a version nobody had tried, also when it is in main already (`checkAgain`). */
  async checkAgain(id: number, v: Viewer, reason: string): Promise<RunState> {
    const now = await this.peek(id), seat = checkAgainSeat(now), no = checkAgainProblem(now) ?? blockReason(this.as(v, "g2", seat), seat, "g2");
    if (no) throw new Error(no);
    return (await this.decide(id, "g2", v, "again", reason, undefined, (r, w) => checkAgain(r, w, reason, this.o.now()), "app checked again")).run;
  }
  /** `note`: what the person adds to the option they picked; the log keeps the option, the agent gets both. */
  async answer(id: number, v: Viewer, answer: string, note = ""): Promise<RunState> {
    const answered = (r: RunState, w: Viewer) => {
      const at = this.o.now(), nr = answerQuestion(r, w, answer, at);
      return nr && withNote(nr, { gate: "answer", person: w.person, at, text: note });
    };
    return (await this.decide(id, "answer", v, "answer", note, undefined, answered, "question answered")).run;
  }
  async decideParked(id: number, v: Viewer, d: "resume" | "replan" | "close", reason: string): Promise<RunState> {
    if (d === "resume" && resumesRelease(await this.peek(id))) await this.notOlder(id);
    return (await this.decide(id, "parked", v, d, reason, undefined, (r, w) => decideParked(r, w, d, reason, this.o.now()), `parked run: ${d}`)).run;
  }
  /**
   * A human review after QA judged the change (PRD §11.1): the label False PASS QA and the AC gap rate are measured against,
   * bound to the verdict event it judged (`verdictSeq`, else the last verdict in the store), blind as the reviewer declares.
   */
  async humanReview(id: number, v0: Viewer, o: { label: ReviewLabel; blind: boolean; note: string; verdictSeq?: number }): Promise<RunState> {
    const s = await this.state(id);
    const v = this.as(v0, "g2", s.run);
    const evs = (await this.store.events(id)).events, isVerdict = (e: { title: string }) => e.title.startsWith("QA verdict: ");
    const judged = o.verdictSeq == null ? evs.findLast(isVerdict) : evs.find((e) => e.seq === o.verdictSeq);
    if (o.verdictSeq != null && (!judged || !isVerdict(judged))) throw new Error(`Event ${o.verdictSeq} of run ${id} is not a QA verdict.`);
    const nr = judged ? humanReview(s.run, v, { ...o, verdictSeq: judged.seq }, this.o.now()) : null;
    if (!nr) throw new Error("A review is an Approver's, after QA judged the change.");
    s.run = nr;
    await this.save(s, `review by ${v.person}`);
    return s.run;
  }
  /** Every run's event log, for the metrics of PRD §11.1 (`computeMetrics`); `project` names this engine's project. */
  async logs(project: string): Promise<RunLog[]> {
    const out: RunLog[] = [];
    for (const id of await this.store.ids()) {
      const rec = await this.record(id);
      out.push({ project, run: id, task: rec.run.title, events: (await this.store.events(id)).events });
    }
    return out;
  }
  /** An Owner moves a light run up to the full path (Planner, then G1). Nobody moves a run down; that throws with the reason. */
  async changePath(id: number, v0: Viewer, to: "light" | "full", reason: string): Promise<RunState> {
    const s = await this.state(id);
    const v = to === "full" ? this.as(v0, "g1", s.run) : v0;
    const problem = pathChangeProblem(v, s.run, to);
    if (problem) throw new Error(problem);
    s.run = upgradeToFull(s.run, v, reason, this.o.now())!;
    await this.save(s, `moved to the full path by ${v.person}`);
    return s.run;
  }
  /** The kill switch (FR-UI-13, FR-PL-07): an Admin stops every run that has not ended; no step and no new run follow. */
  async killAll(v: Viewer, reason: string): Promise<void> {
    v = this.as(v, "kill", null);
    if (v.role !== "Admin") throw new Error(`The kill switch is for an Admin. You act as ${v.role}.`);
    writeFileSync(this.killFile, `${v.person}: ${reason}\n`);
    for (const id of await this.store.ids()) {
      // An ended run has nothing to stop (kill refuses it): its folder is not made again just to be read.
      if (ENDED_STAGES.includes((await this.record(id)).run.stage)) continue;
      const s = await this.state(id);
      const nr = kill(s.run, v, reason, this.o.now());
      if (nr) { s.run = nr; await this.save(s, `killed by ${v.person}`); }
    }
  }
}
