import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq, gte } from "drizzle-orm";
import { z } from "zod";
import { capsOf, jakartaDayStart, remaining } from "@starterkit/shared/aidlc/caps";
import { systemStop, type RunState, type SystemStop } from "@starterkit/shared/aidlc/run";
import { recordWith, type RunRecord } from "@starterkit/shared/aidlc/store";
import { capped, type AgentInput, type Agents, type QaOut } from "@starterkit/engine/src/agents";
import type { CiRun } from "@starterkit/engine/src/ci";
import { Engine } from "@starterkit/engine/src/engine";
import { stubAgents } from "@starterkit/engine/src/stub";
import type { db } from "../../kernel/db";
import { enqueue, type JobHandler, QUEUES } from "../../kernel/jobs";
import { trySessionLock } from "../../kernel/locks";
import { withSpace } from "../spaces";
import { resolveRepo } from "./repos";
import { aidlcProjects as p, aidlcRuns as r } from "./schema";
import { APP_ROOT, policyOf, reposRoot } from "./service";
import { PgRunStore } from "./store";

/**
 * The aidlc.advance worker (DEC-066 option (a), WB 5): the only file in src/ that imports @starterkit/engine. One job runs
 * one engine step (`Engine.step`) through PgRunStore and queues the next while more follows. Live is off: every run is a
 * simulation on stub agents, under the project's spend caps.
 */
const Job = z.object({ spaceId: z.uuid(), runId: z.uuid() });
type Deps = { agents?: () => Agents; now?: () => number };
export type Advanced = { stepped: boolean; more: boolean; why?: string };
/** A job that finds its run locked tries again after this long. */
const BUSY_RETRY_MS = 10_000;
const ENDED = ["merged", "rejected", "killed"];
const LIVE_OFF = "This project is set to live, and this worker runs simulations only.";

/**
 * The engine's home for one run: scratch only, never state (the run lives in PgRunStore, the code in the project's
 * repository; the engine keeps only a kill-switch path here, which the worker never uses: the database's kill switch is
 * the one it reads). Removed when the run ends.
 */
export const engineHome = (projectId: string, number: number) => path.join(tmpdir(), "aidlc-worker", projectId, String(number));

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
  if (ENDED.includes(run.stage)) return skip("The run has ended.");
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
  if (project.killedAt) return stop("killSwitch", project.killReason || "The project's kill switch is on.");
  if (project.live || run.source === "live") return stop("liveOff", LIVE_OFF);
  // Resolved again before every step: the folder may have moved or become a link since the project was saved.
  const repo = resolveRepo(project.repoPath, reposRoot(), APP_ROOT);
  if ("problem" in repo) return stop("repoMissing", repo.problem);

  // Spend caps before every agent call, read fresh each time: this run's spend and the project's today (Asia/Jakarta).
  const budget = async (i: AgentInput) => {
    const t = now();
    const { caps, today } = await withSpace(at, async (tx) => {
      const [x] = await tx.select({ runCapCents: p.runCapCents, dayCapCents: p.dayCapCents }).from(p).where(eq(p.id, project.id));
      const rows = await tx.select({ number: r.number, record: r.record }).from(r).where(and(eq(r.projectId, project.id), gte(r.updatedAt, new Date(jakartaDayStart(t)))));
      return { caps: capsOf(x!), today: rows.filter((y) => y.number !== i.run.id).map((y) => (y.record as RunRecord).run as RunState) };
    }, on);
    return remaining({ caps, run: i.run, projectRuns: [...today, i.run], now: t });
  };
  const home = engineHome(project.id, run.number);
  const engine = new Engine({
    dir: repo.path, home, agents: capped((deps.agents ?? stubAgents)(), budget),
    store, policy: policyOf(project), gateSlaMs: project.slaHours * 3_600_000, now,
  });
  const out = await engine.step(run.number);
  if (ENDED.includes(out.run.stage)) rmSync(home, { recursive: true, force: true });
  return { stepped: true, more: out.more };
}
