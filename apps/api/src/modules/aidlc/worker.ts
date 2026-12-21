import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { capsOf } from "@starterkit/shared/aidlc/caps";
import { ENDED_STAGES, isDeployEffect, isEnded, runCost, systemStop, type RunState, type SystemStop } from "@starterkit/shared/aidlc/run";
import { recordWith, type RunRecord } from "@starterkit/shared/aidlc/store";
import type { Agents, QaOut } from "@starterkit/engine/src/agents";
import type { CiRun } from "@starterkit/engine/src/ci";
import { Engine } from "@starterkit/engine/src/engine";
import { claudeAgents, claudeCli, cliVersion } from "@starterkit/engine/src/claude";
import { readProject } from "@starterkit/engine/src/project";
import { stubAgents } from "@starterkit/engine/src/stub";
import { aidlcLive } from "../../kernel/config";
import type { db } from "../../kernel/db";
import { enqueue, type JobHandler, QUEUES } from "../../kernel/jobs";
import { trySessionLock } from "../../kernel/locks";
import { withSpace } from "../spaces";
import { notifyCostOverCap } from "./notifications";
import { resolveRepo } from "./repos";
import { aidlcProjects as p, aidlcRuns as r } from "./schema";
import { engineSettings } from "./rules";
import { APP_ROOT, reposRoot } from "./service";
import { PgRunStore } from "./store";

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
/** A live run's agents: Claude Code headless on the owner's own sign-in, as real-cli.ts (decision 9). */
const claudeFor = async (dir: string): Promise<Agents> =>
  claudeAgents({ runner: claudeCli, model: "sonnet", version: await cliVersion(dir), paths: await readProject(dir) });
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

export const aidlcHandlers = (on: typeof db): Record<typeof QUEUES.aidlcAdvance, JobHandler> => ({
  [QUEUES.aidlcAdvance]: async (job) => { await advanceRun(on, job.data); },
});

/** One job: under the run's session lock (one active job per run, past pg-boss too), one step; then the next job. */
export async function advanceRun(on: typeof db, data: unknown, deps: Deps = {}): Promise<Advanced> {
  const { spaceId, runId } = Job.parse(data);
  const out = await trySessionLock(on.$client, "aidlcRun", runId, () => stepOnce(on, spaceId, runId, deps));
  if (!out.held) {
    await enqueue(QUEUES.aidlcAdvance, { spaceId, runId }, { key: runId, startAfter: new Date(Date.now() + BUSY_RETRY_MS) });
    return { stepped: false, more: false, why: "Another job is working on this run." };
  }
  if (out.value.more) await enqueue(QUEUES.aidlcAdvance, { spaceId, runId }, { key: runId });
  return out.value;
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
  if ((ENDED_STAGES as readonly string[]).includes(run.stage) && !isDeployEffect(held.applying)) return skip("The run has ended.");
  const store = new PgRunStore<CiRun, QaOut>({ spaceId, projectId: project.id, on });
  // A run that could still move never sits silently (design ruling on WB 5, principle 11): it parks for the project Admin.
  const stop = async (cause: SystemStop, why: string): Promise<Advanced> => {
    const rec = await store.load(run.number);
    const parked = rec && systemStop(rec.run, cause, why, now());
    if (rec && parked !== rec.run) {
      const out = recordWith(rec, parked!);
      await store.save(out.record, out.events, rec.seq);
    }
    return skip(why);
  };
  const applying = held.applying;
  // A deploy step under way is finished whatever the kill switch says (kontrak G3 section 3): a release or a rollback cut
  // off half done would leave production unknown. Only a readiness check not yet run waits.
  const underWay = isDeployEffect(applying) && !(applying.kind === "staging" && !applying.ready);
  if (project.killedAt && !underWay) return stop("killSwitch", project.killReason || "The project's kill switch is on.");
  const isLive = project.live || run.source === "live", liveOn = deps.live ?? aidlcLive();
  // Only an agent step needs the live switch (design ruling A after real runs 1 and 2): the effect of a person's decision
  // (an approved merge, a rebase, a lock, a deploy step) is work the engine applies before any agent, so it runs with the
  // switch off on agents that refuse to be called. A new run's start is not a decision: it still parks.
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
    dir: repo.path, home, deployHome: deployHome(project.id), agents: isLive ? (liveOn ? await (deps.liveAgents ?? claudeFor)(repo.path) : noAgents()) : (deps.agents ?? stubAgents)(), runCapUsd,
    store, policy: settings.policy, gateSlaMs: project.slaHours * 3_600_000, now,
    ...(settings.highRiskPaths ? { highRiskPaths: settings.highRiskPaths } : {}),
  });
  const out = await engine.step(run.number);
  // The step that logged "Over the cost cap" (the engine adds it last, once per run) tells the Owner and Admin.
  const before = (run.record as { run?: { log?: unknown[] } }).run?.log?.length ?? 0;
  if (out.run.log.length > before && out.run.log.at(-1)?.title === "Over the cost cap") {
    await withSpace(at, (tx) => notifyCostOverCap(tx, spaceId, { runId, number: run.number, title: run.title, costUsd: Math.round(runCost(out.run) * 100) / 100, capUsd }), on);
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
