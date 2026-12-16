import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq, gte } from "drizzle-orm";
import { z } from "zod";
import { capsOf, jakartaDayStart, remaining } from "@starterkit/shared/aidlc/caps";
import type { RunState } from "@starterkit/shared/aidlc/run";
import type { RunRecord } from "@starterkit/shared/aidlc/store";
import { capped, type AgentInput, type Agents } from "@starterkit/engine/src/agents";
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
  if (run.source === "recorded") return skip("A recorded run is read-only.");
  if (ENDED.includes(run.stage)) return skip("The run has ended.");
  if (project.killedAt) return skip("The kill switch is on for this project.");
  if (project.live || run.source === "live") return skip("Live runs are not available yet: this worker runs simulations only.");
  // Resolved again before every step: the folder may have moved or become a link since the project was saved.
  const repo = resolveRepo(project.repoPath, reposRoot(), APP_ROOT);
  if ("problem" in repo) return skip(repo.problem);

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
  const engine = new Engine({
    dir: repo.path, home: path.join(tmpdir(), "aidlc-worker", project.id), agents: capped((deps.agents ?? stubAgents)(), budget),
    store: new PgRunStore({ spaceId, projectId: project.id, on }), policy: policyOf(project), gateSlaMs: project.slaHours * 3_600_000, now,
  });
  const out = await engine.step(run.number);
  return { stepped: true, more: out.more };
}
