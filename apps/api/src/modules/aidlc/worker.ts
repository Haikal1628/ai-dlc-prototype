import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq, inArray, ne, notInArray } from "drizzle-orm";
import { z } from "zod";
import { capsOf } from "@starterkit/shared/aidlc/caps";
import { AGENT_MODEL } from "@starterkit/shared/aidlc/model";
import { ENDED_STAGES, isDeployEffect, isEnded, previewStopped, runCost, systemStop, type Actor, type RunState, type SystemStop } from "@starterkit/shared/aidlc/run";
import { recordWith, type RunRecord } from "@starterkit/shared/aidlc/store";
import { actorName } from "@starterkit/shared/aidlc/names";
import type { Agents, QaOut } from "@starterkit/engine/src/agents";
import type { CiRun } from "@starterkit/engine/src/ci";
import { readPreviewSlot, stopRunPreview } from "@starterkit/engine/src/deploy";
import { Engine } from "@starterkit/engine/src/engine";
import { claudeAgents, claudeCli, cliVersion, LIMITS } from "@starterkit/engine/src/claude";
import { readProject } from "@starterkit/engine/src/project";
import { stubAgents } from "@starterkit/engine/src/stub";
import { aidlcLive } from "../../kernel/config";
import { log } from "../../kernel/log";
import type { db } from "../../kernel/db";
import { boss, enqueue, type JobHandler, QUEUES } from "../../kernel/jobs";
import { trySessionLock } from "../../kernel/locks";
import { withSpace } from "../spaces";
import { notifyCostOverCap, notifyGateOverdue, notifyStepFailed, notifyStepOverUsual } from "./notifications";
import { resolveRepo } from "./repos";
import { aidlcProjects as p, aidlcRuns as r } from "./schema";
import { spaces } from "../spaces";
import { holdersOf, mayWorkIn, slaDue, type SlotRun, stepNeeds, wakeable, WHOLE_APP, working } from "./rules";
import { agentSettings, budgetStop, engineSettings, overUsual, stepLimits, type StepLimits } from "./rules";
import { APP_ROOT, orgKilled, reposRoot, setSlot, slotRuns, slotsOf } from "./service";
import { PgRunStore } from "./store";
import { partsHandlers } from "./parts";

/**
 * The aidlc.advance worker (DEC-066 option (a), WB 5): the only file in src/ that imports @starterkit/engine. One job runs
 * one engine step (`Engine.step`) through PgRunStore and queues the next while more follows. A simulation runs on stub
 * agents; a live run on Claude Code only with the AIDLC_LIVE switch on (never in production), else it parks with liveOff.
 * The worker never pushes: the engine gets no `pushTo`, so an approved G2 merges in the project's repository only. The run's cost cap only warns (PRD 0.64): past it the run goes on, and its Owner and Admin
 * are told once.
 */
const Job = z.object({ spaceId: z.uuid(), runId: z.uuid() });
type Deps = {
  agents?: () => Agents; now?: () => number;
  /** The AIDLC_LIVE switch (kernel/config.ts `aidlcLive`); tests pass it. */
  live?: boolean;
  /** The agents of a live run, made for its repository with the project's raised limits; tests pass the stub runner, never a real call. */
  liveAgents?: (dir: string, limits: StepLimits) => Promise<Agents>;
};
/**
 * A live run's agents: Claude Code headless on the owner's own sign-in, as real-cli.ts (decision 9), on the one shared
 * model, made again for every step with that step's safety (the terminal's `--max-turns` and the like; it only raises
 * each role's own limits, claude.ts LIMITS, which stay the usual cost and time).
 */
const claudeFor = async (dir: string, limits: StepLimits): Promise<Agents> =>
  claudeAgents({ runner: claudeCli, model: AGENT_MODEL, version: await cliVersion(dir), paths: await readProject(dir), limits });
/** Each agent's usual cost and time (the engine's LIMITS, by its log actor); null for an actor that is not an agent. */
const ROLE_OF: Record<string, keyof typeof LIMITS> = { Planner: "planner", Builder: "builder", QA: "qa", Architect: "architect", Designer: "designer", Security: "security" };
const usualOf = (actor: string) => (ROLE_OF[actor] ? LIMITS[ROLE_OF[actor]] : null);
/** The agents a step at this stage may call (PRD 4.5): its usual cost is the highest of theirs; elsewhere, of every agent. */
const AT_STAGE: Partial<Record<RunState["stage"], string[]>> = { planning: ["Planner", "Architect"], building: ["Builder", "Designer"], ci: ["Security"], qa: ["QA"] };
const nextUsualUsd = (stage: RunState["stage"]) => Math.max(...(AT_STAGE[stage] ?? Object.keys(ROLE_OF)).map((x) => usualOf(x)!.usd));
export type Advanced = { stepped: boolean; more: boolean; why?: string };
/** A job that finds its run locked tries again after this long. */
const BUSY_RETRY_MS = 10_000;
const LIVE_OFF = "This project is set to live, and this worker runs simulations only.";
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
/**
 * The project's deploy state (kontrak G3, PRD 8.6 step 3): the PIDs and checkouts of its test and production servers and
 * its `secrets.json`, one folder per project beside the repositories, kept when a run ends, since a release outlives its
 * run. Local only for now (owner, 18 Dec 2026); without a repositories root it is a temporary folder.
 */
export const deployHome = (projectId: string) => path.join(reposRoot() ?? path.join(tmpdir(), "aidlc-worker"), ".aidlc-deploy", projectId);
/** Where a project's runs work, one git worktree per run (kontrak-agent-0.79 section 4), kept between jobs beside the deploy folder. */
export const workHome = (projectId: string) => path.join(deployHome(projectId), "work");

export const aidlcHandlers = (on: typeof db): Record<typeof QUEUES.aidlcAdvance | typeof QUEUES.aidlcPartsWrite | typeof QUEUES.aidlcSla, JobHandler> => ({
  [QUEUES.aidlcAdvance]: async (job) => { await advanceRun(on, job.data, {}, job.final ?? false, job.id); },
  [QUEUES.aidlcSla]: async () => { await slaSweep(on); },
  ...partsHandlers(on),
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
    if (final) await letGo(on, spaceId, runId, jobId ?? String((deps.now ?? Date.now)()), e);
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
 * only. Parking the run itself ("The system could not apply this step") waits for the stepFailed cause in run.ts.
 */
async function letGo(on: typeof db, spaceId: string, runId: string, key: string, cause?: unknown) {
  const at = { spaceIds: [spaceId], userId: null };
  log.warn({ runId, error: cause instanceof Error ? cause.name : "unknown", message: cause instanceof Error ? cause.message : undefined }, "aidlc: a step failed for good");
  await withSpace(at, async (tx) => {
    const [run] = await tx.select({ projectId: r.projectId, number: r.number, title: r.title }).from(r).where(eq(r.id, runId));
    if (!run) return;
    // Every turn it holds (the whole app's or its part's, PRD 1.08) is freed under the project row's lock (`setSlot`).
    const slots = await slotsOf(tx, run.projectId);
    for (const [lane, id] of Object.entries(slots)) if (id === runId) await setSlot(tx, run.projectId, lane, null);
    const runs = (await slotRuns(tx, run.projectId)).filter((y) => y.id !== runId);
    const free = Object.fromEntries(Object.entries(slots).map(([lane, id]) => [lane, id === runId ? null : id]));
    for (const next of wakeable(free, runs)) await enqueue(QUEUES.aidlcAdvance, { spaceId, runId: next }, { key: next, tx });
    await notifyStepFailed(tx, spaceId, key, { runId, number: run.number, title: run.title.slice(0, 200) });
  }, on);
}

/**
 * Q65, on worker start: every run still under way whose last job already failed for good (before this fix, or while no
 * worker ran this code) is let go once (`letGo`, keyed by that job). Returns the runs found.
 */
export async function stuckSweep(on: typeof db): Promise<string[]> {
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
    await letGo(on, x.spaceId, x.id, last.id);
    found.push(x.id);
  }
  return found;
}

const WAITS = "Another run of this project is working; this one waits its turn.";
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
      if (me.queuedAt === null) {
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
  // What the holder does, in its own lane's words: a part run behind a whole-app change is told so.
  const doing = !holder ? null : lane === WHOLE_APP ? (holder.whole ? "is working in this project" : "is working on a part of the app")
    : holder.whole ? "is changing the whole app" : "is working on this part of the app";
  const text = holder ? `Waiting for its turn: #${holder.number} ${doing}. ${rule}` : `Waiting for its turn behind earlier requests ${where}. ${rule}`;
  const out = recordWith(rec, { ...rec.run, log: [...rec.run.log, { actor: "Orchestrator", title: "Queued", text, at: (deps.now ?? Date.now)() }] });
  await store.save(out.record, out.events, rec.seq);
}

async function stepOnce(on: typeof db, spaceId: string, runId: string, deps: Deps): Promise<Advanced> {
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
  if (run.source === "recorded") return skip("A recorded run is read-only.");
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
  // A run that could still move never sits silently (design ruling on WB 5, principle 11): it parks for the Product Owner and the Admin.
  const stop = async (cause: SystemStop, why: string): Promise<Advanced> => {
    const rec = await store.load(run.number);
    const parked = rec && systemStop(rec.run, cause, why, now());
    if (rec && parked !== rec.run) {
      const out = recordWith(rec, parked!);
      await store.save(out.record, out.events, rec.seq);
    }
    if (parked) await endPreview(parked);
    return skip(why);
  };
  const applying = held.applying;
  // A deploy step under way is finished whatever the kill switch says (kontrak G3 section 3): a release or a rollback cut
  // off half done would leave production unknown. Only a readiness check not yet run waits.
  const underWay = isDeployEffect(applying) && !(applying.kind === "staging" && !applying.ready);
  if (project.killedAt && !underWay) return stop("killSwitch", project.killReason || "The project's kill switch is on.");
  // The organisation's kill switch (Q4) stops every project the same way, with the Admin's reason.
  const all = underWay ? null : await on.transaction((tx) => orgKilled(tx));
  if (all) return stop("killSwitch", all.reason || "AI is stopped in every project.");
  const isLive = project.live || run.source === "live", liveOn = deps.live ?? aidlcLive();
  // Only an agent step needs the live switch (design ruling A after real runs 1 and 2): the effect of a person's decision
  // (an approved merge, a rebase, a lock, a deploy step) is work the engine applies before any agent, so it runs with the
  // switch off on agents that refuse to be called. A new run's start is not a decision: it still parks.
  const effectOnly = Boolean(applying && applying.kind !== "start");
  if (isLive && !liveOn && !effectOnly) return stop("liveOff", LIVE_OFF);
  // The project's hard run limit (owner, 22 Dec 2026), before an agent step: what is left must cover the next agent's
  // usual cost, and the step's own dollars are cut to what is left. The cap below only warns.
  const agents = agentSettings(project), spent = runCost(held);
  const overLimit = isLive && !effectOnly ? budgetStop(spent, nextUsualUsd(held.stage), agents.runLimitUsd) : null;
  if (overLimit) return stop("budget", overLimit);
  // Resolved again before every step: the folder may have moved or become a link since the project was saved.
  const repo = resolveRepo(project.repoPath, reposRoot(), APP_ROOT);
  if ("problem" in repo) return stop("repoMissing", repo.problem);

  // The run's cap, read fresh after each agent step: a warning only (PRD 0.64). The day's cap is a status on Home, never a
  // stop (Alvien's ruling, 2026-12-17).
  let capUsd = 0;
  const runCapUsd = async () => (capUsd = await withSpace(at, async (tx) => {
    const [x] = await tx.select({ runCapCents: p.runCapCents, dayCapCents: p.dayCapCents }).from(p).where(eq(p.id, project.id));
    return capsOf(x!).runUsd;
  }, on));
  const home = engineHome(project.id, run.number);
  // The project's triage settings from the app (PRD 12.4): its policy, and its high-risk paths over the repository's file.
  const settings = engineSettings(project);
  const engine = new Engine({
    // Each run in its own working folder (PRD 1.08, pesanan B3): runs of different parts step at the same time.
    dir: repo.path, home, deployHome: deployHome(project.id), worktrees: workHome(project.id), agents: isLive ? (liveOn ? await (deps.liveAgents ?? claudeFor)(repo.path, stepLimits(agents.safety, spent, agents.runLimitUsd)) : noAgents()) : (deps.agents ?? stubAgents)(), runCapUsd,
    // The conditional agents the project calls (the terminal's `--roles`); none unless it sets them.
    roles: agents.roles,
    store, policy: settings.policy, gateSlaMs: project.slaHours * 3_600_000, now,
    ...(settings.highRiskPaths ? { highRiskPaths: settings.highRiskPaths } : {}),
  });
  const out = await engine.step(run.number);
  // The step that logged "Over the cost cap" (the engine adds it last, once per run) tells the Owner and Admin.
  const before = (run.record as { run?: { log?: unknown[] } }).run?.log?.length ?? 0;
  if (out.run.log.length > before && out.run.log.at(-1)?.title === "Over the cost cap") {
    await withSpace(at, (tx) => notifyCostOverCap(tx, spaceId, { runId, number: run.number, title: run.title, costUsd: Math.round(runCost(out.run) * 100) / 100, capUsd }), on);
  }
  // A step past its agent's usual cost or time went on (owner, 22 Dec 2026): logged, and the PO and Admin told, once each.
  const over = overUsual(out.run.log.slice(before), usualOf);
  if (over.length) {
    const rec = await store.load(run.number);
    if (rec) {
      const said = (o: (typeof over)[number]) => {
        const name = actorName(o.actor as Actor);
        return o.kind === "cost"
          ? { title: "Step went over its usual cost", text: `The ${name}'s step cost $${o.value.toFixed(2)}, over its usual $${o.usual.toFixed(2)}. It went on.` }
          : { title: "Step went over its usual time", text: `The ${name}'s step took ${Math.round(o.value / 60_000)} minutes, over its usual ${Math.round(o.usual / 60_000)}. It went on.` };
      };
      const saved = recordWith(rec, { ...rec.run, log: [...rec.run.log, ...over.map((o) => ({ actor: "Orchestrator" as const, ...said(o), at: now() }))] });
      await store.save(saved.record, saved.events, rec.seq);
    }
    await withSpace(at, async (tx) => {
      for (const o of over) await notifyStepOverUsual(tx, spaceId, String(before), { runId, number: run.number, title: run.title.slice(0, 200), agent: actorName(o.actor as Actor), kind: o.kind, value: o.value, usual: o.usual });
    }, on);
  }
  // The gate clock (Q2): an escalation or a park for time tells the Admin, once each.
  const gate = run.stage as "g1" | "needsInput" | "verified";
  const timedOut = ["g1Timeout", "questionTimeout", "g2Timeout"];
  const fresh = out.run.log.slice(before);
  const kind = fresh.some((e) => / escalated$/.test(e.title)) ? "escalated" : out.run.stage === "parked" && run.stage !== "parked" && timedOut.includes(out.run.parkCause ?? "") ? "parked" : null;
  if (kind && ["g1", "needsInput", "verified"].includes(gate)) {
    await withSpace(at, (tx) => notifyGateOverdue(tx, spaceId, now(), { runId, number: run.number, title: run.title, gate, kind }), on);
  }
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
