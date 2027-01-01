import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq, inArray, isNull, ne, notInArray } from "drizzle-orm";
import { z } from "zod";
import { AGENT_MODEL, type AgentSettings } from "@starterkit/shared/aidlc/model";
import type { PortClash } from "@starterkit/shared/aidlc/own-ports";
import { callFailed, ENDED_STAGES, isDeployEffect, isEnded, previewStopped, systemStop, type RunState, type SystemStop } from "@starterkit/shared/aidlc/run";
import { recordWith, StaleWrite, withoutOpen, type RunRecord } from "@starterkit/shared/aidlc/store";
import type { Agents, QaOut } from "@starterkit/engine/src/agents";
import type { CiRun } from "@starterkit/engine/src/ci";
import { dropWorktree, homeSecrets, livePort, portClash, previewTree, readPreviewSlot, type Secrets, stopRunPreview } from "@starterkit/engine/src/deploy";
import { drawDesign } from "@starterkit/engine/src/figma";
import { download } from "@starterkit/engine/src/figma-pictures";
import { changedScreens } from "@starterkit/engine/src/figma-screens";
import { Engine } from "@starterkit/engine/src/engine";
import { checkLive } from "@starterkit/engine/src/live-watch";
import { withMergeLock } from "@starterkit/engine/src/lock";
import { claudeAgents, claudeCli, cliVersion } from "@starterkit/engine/src/claude";
import type { ChangeScanners } from "@starterkit/engine/src/security-change";
import { checkRepository } from "@starterkit/engine/src/security-check";
import { osvDev } from "@starterkit/engine/src/security-libraries";
import { realZap } from "@starterkit/engine/src/security-live";
import { realScanners } from "@starterkit/engine/src/security-scan";
import { readProject } from "@starterkit/engine/src/project";
import { stubAgents } from "@starterkit/engine/src/stub";
import { aidlcLive } from "../../kernel/config";
import { log } from "../../kernel/log";
import type { db } from "../../kernel/db";
import { boss, enqueue, type JobHandler, QUEUES } from "../../kernel/jobs";
import { trySessionLock } from "../../kernel/locks";
import { withSpace } from "../spaces";
import { notifyStepFailed } from "./notifications";
import { resolveRepo } from "./repos";
import { aidlcProjects as p, aidlcRuns as r } from "./schema";
import { spaces } from "../spaces";
import { AI_STOPPED_QUEUED, holdersOf, mayWorkIn, PARTS_WAIT_QUEUED, queuedForAi, slaDue, type SlotRun, stepNeeds, wakeable, WHOLE_APP, working } from "./rules";
import { areasFor, orgPoliciesOf, policyFor } from "./org-policy";
import { conditionalAgents } from "./rules";
import { APP_ROOT, deployHome, orgKilled, reposRoot, setSlot, slotRuns, slotsOf, wakeWaiting } from "./service";
import { PgRunStore } from "./store";
import { allProjectSpaces } from "./app-admin";
import { watchFor } from "./watch";
import { liveHandlers, liveWatch, type Look } from "./live-watch";
import { activitySink } from "./activity";
import { deployKeyValues } from "./deploy-keys";
import { writePartsJob } from "./parts";
import { setupHandlers, setupSweep } from "./new-project";
import { enqueuePushIfDue, guardSyncedSettings, noteTaken, pushHandlers, pushSweep, takeSource, targetOf } from "./source-push";
import { approvedPictures } from "./designs";
import { designAfterMerge, designBeforePlan, designSweep, figmaHandlers, type FigmaTools } from "./figma-job";
import { securityHandlers, securitySweep, type SecurityTools } from "./security-job";
import { copyRunAttachments, missingFilesText, runAttachments } from "./attachments";

/**
 * The aidlc.advance worker (DEC-066 option (a), WB 5): the only file in src/ that imports @starterkit/engine. One job runs
 * one engine step (`Engine.step`) through PgRunStore and queues the next while more follows. A live run runs on Claude
 * Code only with the AIDLC_LIVE switch on (never in production), else it parks with liveOff; a project that is not live
 * runs on stub agents only when the caller hands them over (a test), else it parks with projectNotLive.
 * The worker never pushes: the engine gets no `pushTo`, so an approved G2 merges in the project's repository only. No
 * cost, time or turn limit stops a run (PRD 1.27); what each step cost stays in the run's log.
 */
const Job = z.object({ spaceId: z.uuid(), runId: z.uuid() });
type Deps = {
  agents?: () => Agents; now?: () => number;
  /** The AIDLC_LIVE switch (kernel/config.ts `aidlcLive`); tests pass it. */
  live?: boolean;
  /** The agents of a live run, made for its repository; tests pass the stub runner, never a real call. */
  liveAgents?: (dir: string, settings?: AgentSettings) => Promise<Agents>;
  /** The scanners each change goes through after its automatic checks (PRD 19.9, K-7); none when not given. */
  scanners?: ChangeScanners;
  /** The Admins' step_failed notice (Q65); tests pass one that fails. */
  notifyFailed?: typeof notifyStepFailed;
};
/**
 * The options of a live run's agents: Claude Code headless on the owner's own sign-in, as real-cli.ts (decision 9), on
 * what an Admin set for each (PRD 19.7, else the shared model), and with no limit (PRD 1.27, Alvien 22 Dec 2026): `noLimits` leaves out `--max-turns`,
 * `--max-budget-usd` and the kill timer, so no cost, time or turn stops a step; what each step cost stays in the log.
 */
export const liveAgentOptions = (version: string, paths: Awaited<ReturnType<typeof readProject>>, settings: AgentSettings = {}) =>
  ({ runner: claudeCli, model: AGENT_MODEL, settings, version, paths, noLimits: true }) as const;
const claudeFor = async (dir: string, settings?: AgentSettings): Promise<Agents> => claudeAgents(liveAgentOptions(await cliVersion(dir), await readProject(dir), settings));
export type Advanced = { stepped: boolean; more: boolean; why?: string };
/** A job that finds its run locked tries again after this long. */
const BUSY_RETRY_MS = 10_000;
const LIVE_OFF = "This project is set to live, and this worker runs simulations only.";
const NOT_LIVE = "This project is not live, and this worker runs live projects only.";
/** A live run's agents while the switch is off: an effect step never calls one, and any call fails loudly. */
function noAgents(): ReturnType<typeof stubAgents> {
  const s = stubAgents();
  const refuse = () => { throw new Error("Live mode is off: no agent may run."); };
  return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, typeof v === "function" ? refuse : v])) as ReturnType<typeof stubAgents>;
}

/**
 * The engine's home for one run: scratch only, never state (the run lives in PgRunStore, the code in the project's
 * repository; the engine keeps only a kill-switch path here, which the worker never uses: the database's kill switch is
 * the one it reads). Removed when the run ends.
 */
export const engineHome = (projectId: string, number: number) => path.join(tmpdir(), "aidlc-worker", projectId, String(number));
export { deployHome };
/** Where a project's runs work, one git worktree per run (kontrak-agent-0.79 section 4), kept between jobs beside the deploy folder. */
export const workHome = (projectId: string) => path.join(deployHome(projectId), "work");
/** The deploy keys as the engine asks for them: what an Admin filled in (`deploy-keys.ts`), else the file on this computer. */
const secretsOf = (home: string, keys: Map<string, string>): Secrets => (name) => keys.get(name) ?? homeSecrets(home)(name);
/** Which two ports of this computer each project's app has: one folder for all of them, beside the projects' own. */
export const portsHome = (projectId: string) => ({ dir: path.join(path.dirname(deployHome(projectId)), "ports"), project: projectId });

/** What the design job asks of the engine: real agent calls on the owner's sign-ins, only with AIDLC_LIVE on (`drawNext`). */
const FIGMA_TOOLS: FigmaTools = {
  checkout: previewTree, release: dropWorktree,
  screens: (j) => changedScreens({ runner: claudeCli, ...j }), draw: (j) => drawDesign({ runner: claudeCli, download, ...j }),
};

/** The scanners on this computer, for a whole repository and for one request's change. */
const SCANNERS: ChangeScanners = { scanners: realScanners, osv: osvDev, zap: realZap };
/** What a security check asks of the engine: the scanners on this computer, and the Security Engineer when it may be called. */
const SECURITY_TOOLS: SecurityTools = { check: ({ agent, ...j }) => checkRepository({ ...j, ...SCANNERS, runner: agent ? claudeCli : null }) };

export const aidlcHandlers = (on: typeof db): Record<typeof QUEUES.aidlcAdvance | typeof QUEUES.aidlcPartsWrite | typeof QUEUES.aidlcSla | typeof QUEUES.aidlcStart | typeof QUEUES.aidlcSetup | typeof QUEUES.aidlcPush | typeof QUEUES.aidlcLive | typeof QUEUES.aidlcFigma | typeof QUEUES.aidlcSecurity, JobHandler> => ({
  [QUEUES.aidlcAdvance]: async (job) => { await advanceRun(on, job.data, { scanners: SCANNERS }, job.final ?? false, job.id); },
  [QUEUES.aidlcSla]: async () => { await slaSweep(on); },
  // Each sweep runs whatever another one threw (review M10); the first failure is still the job's.
  [QUEUES.aidlcStart]: async () => {
    const out = await Promise.allSettled([startSweep(on), setupSweep(on), pushSweep(on), designSweep(on), securitySweep(on)]);
    const failed = out.find((x) => x.status === "rejected");
    if (failed) throw failed.reason;
  },
  [QUEUES.aidlcPartsWrite]: async (job) => {
    await writePartsJob(on, job.data);
    // Requests sent while the parts were being saved start now.
    await wakeWaiting(on, { projectId: z.object({ projectId: z.uuid() }).parse(job.data).projectId });
  },
  ...setupHandlers(on, (x) => portClashOf(on, x)),
  ...pushHandlers(on),
  ...liveHandlers(on, look),
  ...figmaHandlers(on, FIGMA_TOOLS),
  ...securityHandlers(on, SECURITY_TOOLS),
});

/**
 * The gate clock (Q2): every run waiting on a person past its due time (`slaDue`) gets a step, in which the engine
 * escalates it, then parks it (`gateTimeout`); the step tells the Admin. Runs in every space; returns the runs woken.
 */
export async function slaSweep(on: typeof db, now: () => number = Date.now): Promise<string[]> {
  const ids = (await on.select({ id: spaces.id }).from(spaces)).map((x) => x.id);
  if (!ids.length) return [];
  const due = await withSpace({ spaceIds: ids, userId: null }, async (tx) => {
    const rows = await tx.select({ id: r.id, spaceId: r.spaceId, record: r.record, sla: p.slaHours }).from(r).innerJoin(p, eq(p.id, r.projectId))
      .where(and(inArray(r.stage, ["g1", "needsInput", "verified"]), ne(r.source, "recorded")));
    return rows.filter((x) => {
      const t = slaDue((x.record as { run: Parameters<typeof slaDue>[0] }).run, x.sla);
      return t !== null && now() >= t;
    });
  }, on);
  for (const x of due) await enqueue(QUEUES.aidlcAdvance, { spaceId: x.spaceId, runId: x.id }, { key: x.id });
  return due.map((x) => x.id);
}

/**
 * One job: under the run's session lock (one active job per run, past pg-boss too), its turn (PRD 1.08: one run works per
 * part of the app, the others wait in order; a change to the whole app goes alone) and the global limits (2 agent steps,
 * 1 CI), one step in the run's own working folder; then the next job. A job that finds a lock taken tries again shortly.
 */
export async function advanceRun(on: typeof db, data: unknown, deps: Deps = {}, final = false, jobId?: string): Promise<Advanced> {
  const { spaceId, runId } = Job.parse(data);
  let out: Awaited<ReturnType<typeof trySessionLock<Turn>>>;
  try {
    out = await trySessionLock(on.$client, "aidlcRun", runId, () => inTurn(on, spaceId, runId, deps));
  } catch (e) {
    // Q65: on the last attempt the run must not keep its project's turn; pg-boss still records the job as failed.
    if (final) await letGo(on, spaceId, runId, jobId ?? String((deps.now ?? Date.now)()), e, deps.notifyFailed);
    throw e;
  }
  const later = () => enqueue(QUEUES.aidlcAdvance, { spaceId, runId }, { key: runId, startAfter: new Date(Date.now() + BUSY_RETRY_MS) });
  if (!out.held) {
    await later();
    return { stepped: false, more: false, why: "Another job is working on this run." };
  }
  const { retry, ...done } = out.value;
  if (retry) await later();
  else if (done.more) await enqueue(QUEUES.aidlcAdvance, { spaceId, runId }, { key: runId });
  return done;
}

/**
 * Q65: a run whose step failed for good. Its project's turn is freed and the next run in line woken, so one broken run
 * never blocks the others, and the app's Admins are told once per failed job (`key`). The cause goes to the server log
 * only. The turn is freed in its own transaction first, so a notice that cannot be sent never keeps it (logged, not thrown).
 * The run itself parks with the cause `stepFailed` for the project Admin, who resumes it at the same step or closes it. A
 * deploy step has failed instead (`systemStop`): after a release the version before is put back, a step of its own queued
 * here. A park that cannot be saved never keeps the turn either.
 */
async function letGo(on: typeof db, spaceId: string, runId: string, key: string, cause?: unknown, notify: typeof notifyStepFailed = notifyStepFailed) {
  const at = { spaceIds: [spaceId], userId: null };
  log.warn({ runId, error: cause instanceof Error ? cause.name : "unknown", message: cause instanceof Error ? cause.message : undefined }, "aidlc: a step failed for good");
  await parkFailed(on, spaceId, runId)
    .then((more) => (more ? enqueue(QUEUES.aidlcAdvance, { spaceId, runId }, { key: runId }) : null))
    .catch((e: unknown) => log.error({ runId, error: e instanceof Error ? e.name : "unknown" }, "aidlc: a failed run could not be parked"));
  const run = await withSpace(at, async (tx) => {
    const [run] = await tx.select({ projectId: r.projectId, number: r.number, title: r.title }).from(r).where(eq(r.id, runId));
    if (!run) return null;
    // Every turn it holds (the whole app's or its part's, PRD 1.08) is freed under the project row's lock (`setSlot`).
    const slots = await slotsOf(tx, run.projectId);
    for (const [lane, id] of Object.entries(slots)) if (id === runId) await setSlot(tx, run.projectId, lane, null);
    const runs = (await slotRuns(tx, run.projectId)).filter((y) => y.id !== runId);
    const free = Object.fromEntries(Object.entries(slots).map(([lane, id]) => [lane, id === runId ? null : id]));
    for (const next of wakeable(free, runs)) await enqueue(QUEUES.aidlcAdvance, { spaceId, runId: next }, { key: next, tx });
    return run;
  }, on);
  if (!run) return;
  await withSpace(at, (tx) => notify(tx, spaceId, key, { runId, number: run.number, title: run.title.slice(0, 200) }), on)
    .catch((e: unknown) => log.error({ runId, error: e instanceof Error ? e.name : "unknown" }, "aidlc: the step_failed notice could not be sent"));
}

const STEP_FAILED = "It was tried several times and failed each time. The details are in the server log.";
/** What a run stopped by the system still does by itself: put the version before back. A parked one waits for a person. */
const goesOn = (r: RunState): boolean => isDeployEffect(r.applying);
/**
 * The record of a run the system stops (`systemStop`), null when there is nothing to stop. An agent's step still open in it
 * died with its worker: that its cost is unknown is said now, since a person may close the run before the engine reads it.
 */
function stopRecord<Ci, Qa>(rec: RunRecord<Ci, Qa>, cause: SystemStop, why: string, at: number, projectOnly = false) {
  const stop = (run: RunState) => systemStop(run, cause, why, at, projectOnly);
  if (stop(rec.run) === rec.run) return null;
  const { open } = rec;
  return recordWith({ ...rec, ...withoutOpen(rec) }, stop(open ? callFailed(rec.run, at, open.agent, open.attempt, null) : rec.run));
}
/** True when the run has a next step of its own all the same (`goesOn`). */
async function parkFailed(on: typeof db, spaceId: string, runId: string): Promise<boolean> {
  const [run] = await withSpace({ spaceIds: [spaceId], userId: null }, (tx) => tx.select({ projectId: r.projectId, number: r.number }).from(r).where(eq(r.id, runId)), on);
  if (!run) return false;
  const store = new PgRunStore<CiRun, QaOut>({ spaceId, projectId: run.projectId, on });
  const rec = await store.load(run.number);
  const out = rec && stopRecord(rec, "stepFailed", STEP_FAILED, Date.now());
  if (!out) return false;
  await store.save(out.record, out.events, rec.seq);
  return goesOn(out.record.run);
}

/**
 * Q65, on worker start: every run still under way whose last job already failed for good (before this fix, or while no
 * worker ran this code) is let go once (`letGo`, keyed by that job). Returns the runs found.
 */
export async function stuckSweep(on: typeof db, deps: Pick<Deps, "notifyFailed"> = {}): Promise<string[]> {
  const ids = (await on.select({ id: spaces.id }).from(spaces)).map((x) => x.id);
  if (!ids.length) return [];
  const runs = await withSpace({ spaceIds: ids, userId: null }, (tx) => tx.select({ id: r.id, spaceId: r.spaceId }).from(r)
    .where(and(ne(r.source, "recorded"), notInArray(r.stage, [...ENDED_STAGES, "parked"]))), on);
  const q = await boss();
  const found: string[] = [];
  for (const x of runs) {
    const jobs = await q.findJobs(QUEUES.aidlcAdvance, { key: x.id });
    const last = jobs.at(-1);
    if (!last || last.state !== "failed" || jobs.some((j) => ["created", "retry", "active"].includes(j.state))) continue;
    // One run that cannot be let go never stops the sweep for the others.
    const done = await letGo(on, x.spaceId, x.id, last.id, undefined, deps.notifyFailed).then(() => true, (e: unknown) => {
      log.error({ runId: x.id, error: e instanceof Error ? e.name : "unknown" }, "aidlc: a stuck run could not be let go");
      return false;
    });
    if (done) found.push(x.id);
  }
  return found;
}

const WAITS = "Another run of this project is working; this one waits its turn.";
const WAITS_FOR_AI = "AI is stopped; this run starts once it is turned on again.";
const WAITS_PART = "Another run of this part of the app is working; this one waits its turn.";
const SLOT_BUSY = { agent: "Two agent steps are already running; this one tries again shortly.", ci: "Another project's checks are running; this one tries again shortly." };
type Turn = Advanced & { retry?: boolean };

/**
 * The turn (PRD 1.08): decided under the project's lock, so two jobs never both take one lane, and given back the same way
 * after the step; the step itself runs outside it, in the run's own working folder, so runs of different parts work at once.
 */
async function inTurn(on: typeof db, spaceId: string, runId: string, deps: Deps): Promise<Turn> {
  const at = { spaceIds: [spaceId], userId: null };
  const [row] = await withSpace(at, (tx) => tx.select({ projectId: r.projectId }).from(r).where(eq(r.id, runId)), on);
  if (!row) return stepOnce(on, spaceId, runId, deps);
  const projectId = row.projectId;
  const read = () => withSpace(at, async (tx) => {
    const [me] = await tx.select({ number: r.number, record: r.record }).from(r).where(eq(r.id, runId));
    return { slots: await slotsOf(tx, projectId), runs: await slotRuns(tx, projectId), me };
  }, on);
  // A turn nobody holds any more is freed, and the runs that may work now are woken (under the project's lock).
  const freeAndWake = async () => {
    const after = await read(), holders = holdersOf(after.slots, after.runs);
    for (const [lane, id] of Object.entries(after.slots)) if (id && !holders.has(lane)) await withSpace(at, (tx) => setSlot(tx, projectId, lane, null), on);
    const free = Object.fromEntries([...holders.entries()]);
    for (const next of wakeable(free, after.runs)) if (next !== runId) await enqueue(QUEUES.aidlcAdvance, { spaceId, runId: next }, { key: next });
  };
  const decided = await trySessionLock(on.$client, "aidlcProject", projectId, async (): Promise<Turn | null> => {
    const before = await read();
    const me = before.runs.find((x) => x.id === runId);
    // Ended or recorded: not in the list; stepOnce skips it.
    if (!me) return null;
    if (!mayWorkIn(me, before.slots, before.runs)) {
      // A run that held a turn and now waits (it touched shared code) gives its turns up, and the ones behind it are
      // woken, before its "Queued" line: a retry after a failure in between does all of it again.
      for (const [lane, id] of Object.entries(before.slots)) if (id === me.id) await withSpace(at, (tx) => setSlot(tx, projectId, lane, null), on);
      await freeAndWake();
      // A run Queued only because AI was stopped gets the usual line once AI is on and another run is ahead.
      const stopped = await withSpace(at, async (tx) => Boolean((await tx.select({ k: p.killedAt }).from(p).where(eq(p.id, projectId)))[0]?.k) || Boolean(await orgKilled(tx)), on);
      if (me.queuedAt === null || (!stopped && queuedForAi((before.me!.record as RunRecord).run))) {
        // The run it waits for is another one, in its own lane or the whole app's; a whole-app run waits for any part.
        const h = new Map([...holdersOf(before.slots, before.runs)].filter(([, id]) => id !== me.id));
        const lane = h.has(me.lane) ? me.lane : h.has(WHOLE_APP) ? WHOLE_APP : me.lane === WHOLE_APP ? [...h.keys()][0] : undefined;
        const by = lane ? before.runs.find((x) => x.id === h.get(lane)) : undefined;
        await logQueued(on, spaceId, projectId, before.me!.number, me.lane, by ? { number: by.number, whole: lane === WHOLE_APP } : null, deps);
      }
      return { stepped: false, more: false, why: me.lane === WHOLE_APP ? WAITS : WAITS_PART };
    }
    if (working(me) && holdersOf(before.slots, before.runs).get(me.lane) !== me.id && !(await withSpace(at, (tx) => setSlot(tx, projectId, me.lane, me.id), on))) {
      return { stepped: false, more: false, why: "This run's part of the app changed; its turn is decided again shortly.", retry: true };
    }
    return null;
  });
  if (!decided.held) return { stepped: false, more: false, why: "Another run of this project is taking its turn; this one tries again shortly.", retry: true };
  if (decided.value) return decided.value;
  const step = async (): Promise<Turn> => {
    const done = await stepOnce(on, spaceId, runId, deps);
    // After the step: a turn nobody holds any more is freed, and the runs that may work now are woken. The project's lock
    // is held only to decide a turn, so this waits for it a little rather than leave a run asleep in the queue.
    await underProject(on, projectId, freeAndWake);
    return done;
  };
  const [me] = await withSpace(at, (tx) => tx.select({ record: r.record }).from(r).where(eq(r.id, runId)), on);
  const need = me ? stepNeeds((me.record as { run: { stage: SlotRun["stage"]; applying?: { kind: string } | null } }).run) : null;
  if (!need) return step();
  const slots = need === "agent" ? ["0", "1"] : ["ci"];
  for (const key of slots) {
    const held = await trySessionLock(on.$client, need === "agent" ? "aidlcAgent" : "aidlcCi", key, step);
    if (held.held) return held.value;
  }
  return { stepped: false, more: false, why: SLOT_BUSY[need], retry: true };
}

/** Runs `f` under the project's lock, trying again for up to 10 s: another job holds it only while it decides a turn. */
async function underProject(on: typeof db, projectId: string, f: () => Promise<void>): Promise<void> {
  for (let i = 0; i < 100; i++) {
    if ((await trySessionLock(on.$client, "aidlcProject", projectId, f)).held) return;
    await new Promise((x) => setTimeout(x, 100));
  }
  throw new Error("The project's turn lock stayed taken for 10 s.");
}

/** The run waits its turn: one "Queued" line in its log (the Home's dots read it), written once, no git touched. */
async function logQueued(on: typeof db, spaceId: string, projectId: string, number: number, lane: string, holder: { number: number; whole: boolean } | null, deps: Deps) {
  const store = new PgRunStore<CiRun, QaOut>({ spaceId, projectId, on });
  const rec = await store.load(number);
  if (!rec) return;
  const where = lane === WHOLE_APP ? "in this project" : "on this part of the app";
  const rule = lane === WHOLE_APP ? "A change to the whole app goes alone, once every part is free, in the order requests came." : "Runs of one part go one at a time, in the order they came.";
  // "Ahead of it", not "working": true while AI is stopped too, when the run ahead waits as well (design, 23 Dec 2026).
  const text = holder ? `Waiting for its turn: #${holder.number} is ahead of it. ${rule}` : `Waiting for its turn behind earlier requests ${where}. ${rule}`;
  const out = recordWith(rec, { ...rec.run, log: [...rec.run.log, { actor: "Orchestrator", title: "Queued", text, at: (deps.now ?? Date.now)() }] });
  await store.save(out.record, out.events, rec.seq);
}

/** How often the worker looks whether a person stopped the step under way. */
const LOOK_MS = 2_000;
const CHANGED = "A person changed this run while it was at work.";

const LOOKED_AT = "The worker is looking at the project's live app; this step goes on in a moment.";

async function stepOnce(on: typeof db, spaceId: string, runId: string, deps: Deps): Promise<Turn> {
  const at = { spaceIds: [spaceId], userId: null };
  const now = deps.now ?? Date.now;
  const found = await withSpace(at, async (tx) => {
    const [run] = await tx.select().from(r).where(eq(r.id, runId));
    const [project] = run ? await tx.select().from(p).where(eq(p.id, run.projectId)) : [];
    return run && project ? { run, project } : null;
  }, on);
  const skip = (why: string): Advanced => ({ stepped: false, more: false, why });
  if (!found) return skip("The run does not exist.");
  const { run, project } = found;
  // Nothing waits on a recorded or ended run: a silent skip.
  if (run.source === "recorded") return skip("A recorded request is read-only.");
  // Ended means nothing left to apply: a run killed at G3 still stops its test server (kontrak G3). Nothing else is applied
  // to an ended run.
  const held = (run.record as RunRecord).run as RunState;
  const store = new PgRunStore<CiRun, QaOut>({ spaceId, projectId: project.id, on });
  // The run's own test server lives while it waits at G2 (kontrak-agent-0.79 section 5). A decision stored by the route
  // (reject, close) and the kill switch's park never reach the engine's save, so the worker stops it here, by its PID.
  const endPreview = async (now0: RunState) => {
    const home = deployHome(project.id), left = readPreviewSlot(home, run.number);
    if (now0.stage === "verified" || (!now0.preview && (!left || left.stuck))) return;
    const rec = await store.load(run.number);
    if (!rec || rec.run.stage === "verified") return;
    const repo = resolveRepo(project.repoPath, reposRoot(), APP_ROOT);
    const next = previewStopped(rec.run, await stopRunPreview("problem" in repo ? null : repo.path, home, run.number), now());
    if (next !== rec.run) {
      const out = recordWith(rec, next);
      await store.save(out.record, out.events, rec.seq);
    }
  };
  if ((ENDED_STAGES as readonly string[]).includes(run.stage) && !isDeployEffect(held.applying)) {
    await endPreview(held);
    return skip("The run has ended.");
  }
  // Parked, it waits for a person, and so does a decision not applied yet (an approved merge): no switch, source or git is
  // touched for it, only its own test server is stopped.
  if (run.stage === "parked" && !isDeployEffect(held.applying)) {
    await endPreview(held);
    return skip("The run is parked: a person decides what happens next.");
  }
  // A run that could still move never sits silently (design ruling on WB 5, principle 11): it parks for the Product Owner and the Admin.
  const stop = async (cause: SystemStop, why: string, projectOnly = false): Promise<Advanced> => {
    const rec = await store.load(run.number);
    const out = rec && stopRecord(rec, cause, why, now(), projectOnly);
    if (out) await store.save(out.record, out.events, rec.seq);
    if (rec) await endPreview((out?.record ?? rec).run);
    // A release that could not run at all: the version before is put back next, a step of its own.
    return { ...skip(why), more: Boolean(out && goesOn(out.record.run)) };
  };
  const applying = held.applying;
  // A deploy step under way is finished whatever the kill switch says (kontrak G3 section 3): a release or a rollback cut
  // off half done would leave production unknown. Only a readiness check not yet run waits.
  const underWay = isDeployEffect(applying) && !(applying.kind === "staging" && !applying.ready);
  // A run not started yet is not parked: it waits, and starts once both switches are off (`wakeWaiting`).
  const notStarted = applying?.kind === "start";
  // It reads Queued meanwhile: a run stopped between its send and its first step gets the line now (review minor 4).
  const waitQueued = async (line: string, why: string): Promise<Advanced> => {
    const rec = await store.load(run.number);
    if (rec && rec.run.log.at(-1)?.title !== "Queued") {
      const out = recordWith(rec, { ...rec.run, log: [...rec.run.log, { actor: "Orchestrator", title: "Queued", text: line, at: now() }] });
      await store.save(out.record, out.events, rec.seq);
    }
    return skip(why);
  };
  // A plan sent with its new project (PRD 1.53) waits for the project's folder; the setup job wakes it.
  if (notStarted && project.setup !== "ready") return skip("The project's folder is not made yet.");
  const waitForAi = () => waitQueued(AI_STOPPED_QUEUED, WAITS_FOR_AI);
  // The organisation's kill switch (Q4) stops every project the same way, with the Admin's reason. A run stopped by its
  // project alone may be resumed by its Product Owner; with the organisation's switch on too, only by the Admin.
  const all = underWay ? null : await on.transaction((tx) => orgKilled(tx));
  if (project.killedAt && !underWay) return notStarted ? waitForAi() : stop("killSwitch", project.killReason || "The project's kill switch is on.", !all);
  if (all) return notStarted ? waitForAi() : stop("killSwitch", all.reason || "AI is stopped in every project.");
  // The engine reads a run's part from the project's settings on main: a request sent before the save reached main would be
  // rejected ("Area not found"), so it waits for the write; its job wakes it, and the minute's sweep after that.
  if (notStarted && held.areaId && ["pending", "failed"].includes(project.partsWrite)) return waitQueued(PARTS_WAIT_QUEUED, "The project's parts are not saved to main yet.");
  const isLive = project.live || run.source === "live", liveOn = deps.live ?? aidlcLive();
  // Only an agent step needs the live switch (design ruling A after real runs 1 and 2): the effect of a person's decision
  // (an approved merge, a rebase, a lock, a deploy step) is work the engine applies before any agent, so it runs with the
  // switch off on agents that refuse to be called. A new run's start is not a decision: it still parks.
  const effectOnly = Boolean(applying && applying.kind !== "start");
  if (isLive && !liveOn && !effectOnly) return stop("liveOff", LIVE_OFF);
  // Every project runs live (Alvien, 22 Dec 2026): the stub agents run only when the caller hands them over (a test), never
  // by default, so a project that is not live parks instead of being simulated.
  if (!isLive && !deps.agents && !effectOnly) return stop("projectNotLive", NOT_LIVE);
  // Resolved again before every step: the folder may have moved or become a link since the project was saved.
  const repo = resolveRepo(project.repoPath, reposRoot(), APP_ROOT);
  if ("problem" in repo) return stop("repoMissing", repo.problem);

  // The source's own changes first (F-A5): at a run's start and before an approved merge, main takes the source's main when
  // it is a fast-forward, under the engine's merge lock; a merge waiting then syncs and is checked again by the engine.
  const point = applying?.kind === "start" ? "start" : applying?.kind === "merge" ? "merge" : null;
  const taken = point && targetOf(project.setupSource)
    ? await takeSource(repo.path, project.setupSource, { lock: (f) => withMergeLock(repo.path, f), starter: point === "start" }).catch(() => null)
    : null;
  if (taken && point) await noteTaken(store, run.number, taken, point, project.setupSource, now());
  // A sync saved by an earlier step that ended before this check (a crash, a throw) is checked before this one merges.
  await guardSyncedSettings(store, run.number, repo.path);
  const home = engineHome(project.id, run.number);
  // The rules the run was created under (Q12: the organisation's version, else the built-in ones) with the project's own
  // settings (PRD 12.4), and its careful areas: the organisation's with the repository's and the project's added.
  const ruledBy = (run.record as { run?: { policyVersion?: string } }).run?.policyVersion;
  const org = (await on.transaction((tx) => orgPoliciesOf(tx, [ruledBy])))(ruledBy);
  const areas = areasFor(project.highRiskPaths, org, (await readProject(repo.path)).highRiskPaths);
  // Closed when the step ends, also when it throws, so its last blocks are written. A worker that shuts down waits for
  // its active jobs only STOP_GRACE_MS (kernel/jobs.ts); a live step that outlasts it loses up to its last half second of
  // blocks (the run log keeps the step whole).
  const sink = activitySink({ spaceId, runId }, on);
  // The request's attached files (F-A7), written again into the run's own working folder each time the engine makes it
  // ready in a step (made again too), before anything reads it, so an agent's change there never stands. A copy that
  // fails fails the step.
  // A deploy step reads none of them: the change is in main already.
  const { files: attached, missing } = underWay ? { files: [], missing: [] } : await runAttachments(on, spaceId, runId);
  if (missing.length) {
    const rec = await store.load(run.number);
    const out = rec && !isEnded(rec.run) ? stopRecord(rec, "stepFailed", missingFilesText(missing), now()) : null;
    if (rec && out) await store.save(out.record, out.events, rec.seq);
    // Like any step that failed for good: its turn freed, the next run woken, the app's Admins told once.
    await letGo(on, spaceId, runId, `missing-attachment:${runId}:${rec?.seq ?? 0}`, undefined, deps.notifyFailed);
    return { stepped: true, more: false };
  }
  const copyAttached = async (n: number, wd: string) => {
    if (n === run.number && attached.length) await copyRunAttachments(wd, n, attached, (f) => withMergeLock(repo.path, f));
  };
  // A person may stop the work while the step runs, and an agent's step has no limit of its own: Stop AI here or everywhere,
  // or an act on the run itself, which would refuse the step's save anyway. A deploy step is finished whatever they do.
  const cut = new AbortController();
  const stopped = () => withSpace(at, async (tx) => {
    const [x] = await tx.select({ seq: r.seq, killedAt: p.killedAt }).from(r).innerJoin(p, eq(p.id, r.projectId)).where(eq(r.id, runId));
    return !x || Boolean(x.killedAt) || store.movedOn(run.number, x.seq) || Boolean(await orgKilled(tx));
  }, on);
  // Read for a deploy step only: no agent's step has a key anywhere near it.
  const keys = isDeployEffect(applying) ? await withSpace(at, (tx) => deployKeyValues(tx, project.id), on) : new Map<string, string>();
  const engine = new Engine({
    // Each run in its own working folder (PRD 1.08, pesanan B3): runs of different parts step at the same time.
    dir: repo.path, home, deployHome: deployHome(project.id), worktrees: workHome(project.id), ports: portsHome(project.id), agents: isLive ? (liveOn ? await (deps.liveAgents ?? claudeFor)(repo.path, org?.agentModels) : noAgents()) : (deps.agents ?? noAgents)(), ...(deps.scanners ? { scanners: deps.scanners } : {}),
    // The conditional agents the project calls (the terminal's `--roles`); none unless it sets them.
    roles: conditionalAgents(project),
    store, policy: policyFor(project, org), ...(isLive && org && Object.keys(org.agentModels).length ? { agentSettings: org.agentModels } : {}), gateSlaMs: project.slaHours * 3_600_000, now,
    highRiskPaths: areas,
    // Live activity (PRD 12.11): each block, censored by the engine, goes to the Terminal's store. The plan check never
    // reports activity (design ruling, 23 Dec 2026).
    onActivity: (_n, actor, line) => sink.push(actor, line),
    onPrepared: copyAttached, approvedDesign: () => approvedPictures(on, spaceId, runId), signal: cut.signal, secrets: secretsOf(deployHome(project.id), keys),
    projectOnPort: (port) => projectOnPort(on, project.id, port),
    // The version released is to run, also when a person had turned the live app off before (`switchLive`).
    onRelease: async () => { await withSpace(at, (tx) => tx.update(p).set({ liveOff: null }).where(eq(p.id, project.id)), on); },
  });
  const endWatch = underWay ? () => {} : watchFor(stopped, () => cut.abort(), LOOK_MS);
  // A release or a rollback has production to itself: the watch may be starting the version that goes (`live-watch.ts`).
  const step = () => engine.step(run.number), alone = applying?.kind === "release" || applying?.kind === "rollback";
  let out: Awaited<ReturnType<Engine["step"]>>;
  try {
    const did = alone ? await trySessionLock(on.$client, "aidlcProduction", project.id, step) : { held: true as const, value: await step() };
    if (!did.held) return { ...skip(LOOKED_AT), retry: true };
    out = did.value;
  } catch (e) {
    // What the person did stands. A change this step already put on the run's branch is undone, and told, by the next one.
    if (e instanceof StaleWrite) return { stepped: false, more: true, why: CHANGED };
    throw e;
  } finally {
    endWatch();
    await sink.close();
  }
  // An approved merge goes on to the project's source (F-A5): its own job, under this run's lock once this step lets go.
  await enqueuePushIfDue(spaceId, runId, out.run.log, project.setupSource);
  // And its screens to the project's design in Figma. The merge stands whatever comes of it, so a failure here only waits
  // for the minute's sweep.
  // A new app's design is drawn while its plan waits for the approval of both.
  if (run.figma) await (out.run.stage === "g1" ? designBeforePlan : designAfterMerge)(on, spaceId, runId).catch((e: unknown) => log.error({ runId, error: e instanceof Error ? e.name : "unknown" }, "aidlc: a design could not be asked for"));
  // Main brought settings changes into this run's sync (a take, another run): the re-check runs under them, so the final
  // approval is asked again once it passes, never kept silently.
  await guardSyncedSettings(store, run.number, repo.path);
  if (isEnded(out.run)) rmSync(home, { recursive: true, force: true });
  // One test server per project (kontrak G3 section 7): a run that let it go wakes the runs queued for it, also one that
  // parked while starting it. A queued run that is still queued holds nothing new, so it wakes no one.
  const holds = (x: RunState) => x.stage === "staging" || x.stage === "g3" || x.applying?.kind === "stopStaging" || x.applying?.kind === "release";
  if (holds({ ...held, stage: run.stage as RunState["stage"] }) && !holds(out.run)) {
    const queued = await withSpace(at, (tx) => tx.select({ id: r.id }).from(r).where(and(eq(r.projectId, project.id), eq(r.stage, "staging"), ne(r.id, runId))), on);
    for (const q of queued) await enqueue(QUEUES.aidlcAdvance, { spaceId, runId: q.id }, { key: q.id });
  }
  return { stepped: true, more: out.more };
}

/** The other project of this computer whose live app has a port (PRD 19.6 R-2), for a release that finds its address taken. */
async function projectOnPort(on: typeof db, own: string, port: number): Promise<{ id: string; name: string } | null> {
  const spaceIds = await allProjectSpaces(on);
  if (!spaceIds.length) return null;
  const others = await withSpace({ spaceIds, userId: null }, (tx) => tx.select({ id: p.id, name: p.name, repoPath: p.repoPath }).from(p)
    .where(and(inArray(p.spaceId, spaceIds), ne(p.id, own), isNull(p.liveOff))), on);
  for (const x of others) {
    const repo = resolveRepo(x.repoPath, reposRoot(), APP_ROOT);
    if (!("problem" in repo) && (await livePort(repo.path, deployHome(x.id))) === port) return { id: x.id, name: x.name };
  }
  return null;
}

/** A new project's ports against every other project's here (PRD 19.6 R-4), once its folder is made. */
export async function portClashOf(on: typeof db, x: { id: string; repoPath: string }): Promise<PortClash | null> {
  const mine = resolveRepo(x.repoPath, reposRoot(), APP_ROOT), spaceIds = await allProjectSpaces(on);
  if ("problem" in mine || !spaceIds.length) return null;
  const rows = await withSpace({ spaceIds, userId: null }, (tx) => tx.select({ id: p.id, name: p.name, repoPath: p.repoPath }).from(p).where(and(inArray(p.spaceId, spaceIds), ne(p.id, x.id))), on);
  const others = rows.flatMap((o) => { const repo = resolveRepo(o.repoPath, reposRoot(), APP_ROOT); return "problem" in repo ? [] : [{ id: o.id, name: o.name, repo: repo.path }]; });
  return portClash(mine.path, portsHome(x.id), others);
}

/** The worker's loop over the live apps (`live-watch.ts`), with the engine's look; returns stop. */
const look: Look = ({ keys, ...x }) => checkLive({ ...x, secrets: secretsOf(x.home, keys), now: Date.now });
export const startLiveWatch = (on: typeof db) => liveWatch(on, look);

/** The minute's sweep (`aidlc.start`): the runs sent while AI was stopped start once both switches are off (`wakeWaiting`). */
export const startSweep = (on: typeof db): Promise<string[]> => wakeWaiting(on);
