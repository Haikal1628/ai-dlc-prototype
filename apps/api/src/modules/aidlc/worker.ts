import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq, inArray, ne, notInArray } from "drizzle-orm";
import { z } from "zod";
import { capsOf } from "@starterkit/shared/aidlc/caps";
import { AGENT_MODEL } from "@starterkit/shared/aidlc/model";
import { runCost, systemStop, type SystemStop } from "@starterkit/shared/aidlc/run";
import { recordWith } from "@starterkit/shared/aidlc/store";
import type { Agents, QaOut } from "@starterkit/engine/src/agents";
import type { CiRun } from "@starterkit/engine/src/ci";
import { Engine } from "@starterkit/engine/src/engine";
import { claudeAgents, claudeCli, cliVersion } from "@starterkit/engine/src/claude";
import { readProject } from "@starterkit/engine/src/project";
import { stubAgents } from "@starterkit/engine/src/stub";
import { aidlcLive } from "../../kernel/config";
import { log } from "../../kernel/log";
import type { db } from "../../kernel/db";
import { boss, enqueue, type JobHandler, QUEUES } from "../../kernel/jobs";
import { trySessionLock } from "../../kernel/locks";
import { withSpace } from "../spaces";
import { notifyCostOverCap, notifyGateOverdue, notifyStepFailed } from "./notifications";
import { resolveRepo } from "./repos";
import { aidlcProjects as p, aidlcRuns as r } from "./schema";
import { spaces } from "../spaces";
import { mayWork, nextInQueue, slaDue, slotHolder, type SlotRun, stepNeeds, working } from "./rules";
import { engineSettings } from "./rules";
import { APP_ROOT, orgKilled, reposRoot, slotRuns } from "./service";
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
  /** The agents of a live run, made for its repository; tests pass the stub runner, never a real call. */
  liveAgents?: (dir: string) => Promise<Agents>;
};
/** A live run's agents: Claude Code headless on the owner's own sign-in, as real-cli.ts (decision 9), on the one shared model. */
const claudeFor = async (dir: string): Promise<Agents> =>
  claudeAgents({ runner: claudeCli, model: AGENT_MODEL, version: await cliVersion(dir), paths: await readProject(dir) });
export type Advanced = { stepped: boolean; more: boolean; why?: string };
/** A job that finds its run locked tries again after this long. */
const BUSY_RETRY_MS = 10_000;
const ENDED = ["merged", "rejected", "killed"];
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
 * One job: under the run's session lock (one active job per run, past pg-boss too), then its project's (one step at a time
 * per working copy), its turn (Q1: one run works per project, the others wait in order) and the global limits (2 agent
 * steps, 1 CI), one step; then the next job. A job that finds a lock taken tries again shortly.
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
    const [x] = await tx.select({ slot: p.slotRunId }).from(p).where(eq(p.id, run.projectId)).for("update");
    if (x?.slot === runId) await tx.update(p).set({ slotRunId: null }).where(eq(p.id, run.projectId));
    const next = nextInQueue((await slotRuns(tx, run.projectId)).filter((y) => y.id !== runId));
    if (next) await enqueue(QUEUES.aidlcAdvance, { spaceId, runId: next }, { key: next, tx });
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
    .where(and(ne(r.source, "recorded"), notInArray(r.stage, [...ENDED, "parked"]))), on);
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
const SLOT_BUSY = { agent: "Two agent steps are already running; this one tries again shortly.", ci: "Another project's checks are running; this one tries again shortly." };
type Turn = Advanced & { retry?: boolean };

async function inTurn(on: typeof db, spaceId: string, runId: string, deps: Deps): Promise<Turn> {
  const at = { spaceIds: [spaceId], userId: null };
  const [row] = await withSpace(at, (tx) => tx.select({ projectId: r.projectId }).from(r).where(eq(r.id, runId)), on);
  if (!row) return stepOnce(on, spaceId, runId, deps);
  const projectId = row.projectId;
  const out = await trySessionLock(on.$client, "aidlcProject", projectId, async (): Promise<Turn> => {
    const read = () => withSpace(at, async (tx) => {
      const [x] = await tx.select({ slot: p.slotRunId }).from(p).where(eq(p.id, projectId));
      const [me] = await tx.select({ number: r.number, record: r.record, source: r.source }).from(r).where(eq(r.id, runId));
      return { slot: x?.slot ?? null, runs: await slotRuns(tx, projectId), me };
    }, on);
    const setSlot = (id: string | null) => withSpace(at, (tx) => tx.update(p).set({ slotRunId: id }).where(eq(p.id, projectId)), on);
    const before = await read();
    const me = before.runs.find((x) => x.id === runId);
    // Ended or recorded: not in the list; stepOnce skips it.
    if (!me) return stepOnce(on, spaceId, runId, deps);
    const holder = slotHolder(before.slot, before.runs);
    if (!mayWork(me, holder, before.runs)) {
      if (me.queuedAt === null) await logQueued(on, spaceId, projectId, before.me!.number, before.runs.find((x) => x.id === holder)?.number ?? null, deps);
      return { stepped: false, more: false, why: WAITS };
    }
    const run = (before.me!.record as { run: { stage: SlotRun["stage"]; applying?: { kind: string } | null } }).run;
    const need = stepNeeds(run);
    const step = async (): Promise<Turn> => {
      if (working(me) && holder !== me.id) await setSlot(me.id);
      const done = await stepOnce(on, spaceId, runId, deps);
      // After the step: a turn nobody holds goes to the first in line, who is woken.
      const after = await read();
      if (!slotHolder(after.slot, after.runs)) {
        if (after.slot) await setSlot(null);
        const next = nextInQueue(after.runs);
        if (next && next !== runId) await enqueue(QUEUES.aidlcAdvance, { spaceId, runId: next }, { key: next });
      }
      return done;
    };
    if (!need) return step();
    const slots = need === "agent" ? ["0", "1"] : ["ci"];
    for (const key of slots) {
      const held = await trySessionLock(on.$client, need === "agent" ? "aidlcAgent" : "aidlcCi", key, step);
      if (held.held) return held.value;
    }
    return { stepped: false, more: false, why: SLOT_BUSY[need], retry: true };
  });
  return out.held ? out.value : { stepped: false, more: false, why: "Another run of this project is stepping; this one tries again shortly.", retry: true };
}

/** The run waits its turn: one "Queued" line in its log (the Home's dots read it), written once, no git touched. */
async function logQueued(on: typeof db, spaceId: string, projectId: string, number: number, holder: number | null, deps: Deps) {
  const store = new PgRunStore<CiRun, QaOut>({ spaceId, projectId, on });
  const rec = await store.load(number);
  if (!rec) return;
  const text = holder !== null
    ? `Waiting for its turn: #${holder} is working in this project. Runs here go one at a time, in the order they came.`
    : "Waiting for its turn behind earlier requests of this project. Runs here go one at a time, in the order they came.";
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
  if (ENDED.includes(run.stage)) return skip("The run has ended.");
  const store = new PgRunStore<CiRun, QaOut>({ spaceId, projectId: project.id, on });
  // A run that could still move never sits silently (design ruling on WB 5, principle 11): it parks for the Product Owner and the Admin.
  const stop = async (cause: SystemStop, why: string): Promise<Advanced> => {
    const rec = await store.load(run.number);
    const parked = rec && systemStop(rec.run, cause, why, now());
    if (rec && parked !== rec.run) {
      const out = recordWith(rec, parked!);
      await store.save(out.record, out.events, rec.seq);
    }
    return skip(why);
  };
  if (project.killedAt) return stop("killSwitch", project.killReason || "The project's kill switch is on.");
  // The organisation's kill switch (Q4) stops every project the same way, with the Admin's reason.
  const all = await on.transaction((tx) => orgKilled(tx));
  if (all) return stop("killSwitch", all.reason || "AI is stopped in every project.");
  const isLive = project.live || run.source === "live", liveOn = deps.live ?? aidlcLive();
  // Only an agent step needs the live switch (design ruling A after real runs 1 and 2): the effect of a person's decision
  // (an approved merge, a rebase, a lock) is git work the engine applies before any agent, so it runs with the switch off
  // on agents that refuse to be called. A new run's start is not a decision: it still parks.
  const applying = (run.record as { run?: { applying?: { kind: string } | null } }).run?.applying;
  const effectOnly = Boolean(applying && applying.kind !== "start");
  if (isLive && !liveOn && !effectOnly) return stop("liveOff", LIVE_OFF);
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
    dir: repo.path, home, agents: isLive ? (liveOn ? await (deps.liveAgents ?? claudeFor)(repo.path) : noAgents()) : (deps.agents ?? stubAgents)(), runCapUsd,
    store, policy: settings.policy, gateSlaMs: project.slaHours * 3_600_000, now,
    ...(settings.highRiskPaths ? { highRiskPaths: settings.highRiskPaths } : {}),
  });
  const out = await engine.step(run.number);
  // The step that logged "Over the cost cap" (the engine adds it last, once per run) tells the Owner and Admin.
  const before = (run.record as { run?: { log?: unknown[] } }).run?.log?.length ?? 0;
  if (out.run.log.length > before && out.run.log.at(-1)?.title === "Over the cost cap") {
    await withSpace(at, (tx) => notifyCostOverCap(tx, spaceId, { runId, number: run.number, title: run.title, costUsd: Math.round(runCost(out.run) * 100) / 100, capUsd }), on);
  }
  // The gate clock (Q2): an escalation or a park for time tells the Admin, once each.
  const gate = run.stage as "g1" | "needsInput" | "verified";
  const timedOut = ["g1Timeout", "questionTimeout", "g2Timeout"];
  const fresh = out.run.log.slice(before);
  const kind = fresh.some((e) => / escalated$/.test(e.title)) ? "escalated" : out.run.stage === "parked" && run.stage !== "parked" && timedOut.includes(out.run.parkCause ?? "") ? "parked" : null;
  if (kind && ["g1", "needsInput", "verified"].includes(gate)) {
    await withSpace(at, (tx) => notifyGateOverdue(tx, spaceId, now(), { runId, number: run.number, title: run.title, gate, kind }), on);
  }
  if (ENDED.includes(out.run.stage)) rmSync(home, { recursive: true, force: true });
  return { stepped: true, more: out.more };
}
