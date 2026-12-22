import { eq } from "drizzle-orm";
import { parseTitle } from "@starterkit/shared/aidlc/event-titles";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import type { RunState } from "@starterkit/shared/aidlc/run";
import type { InTx } from "../../kernel/db";
import { isUuid } from "../../kernel/parse";
import type { Ctx } from "../auth";
import { notify } from "../notifications";
import { waitOf } from "./notice-types";
import { notifyGateOverdue } from "./notifications";
import { aidlcOrg, aidlcProjects } from "./schema";

const TIMEOUTS: readonly unknown[] = ["g1Timeout", "questionTimeout", "g2Timeout"];

/**
 * What a saved step tells people at once (F-A12), in the save's own transaction (`PgRunStore.save`), so a retried job that
 * saves once tells once: the run now waits on a person (a gate, an agent's question, parked), or its gate clock ran out
 * (Q2, `aidlc.gate_overdue`). A run parked by Stop AI is not told again run by run: the stop itself was.
 */
export async function runMoved(tx: InTx, spaceId: string, runId: string, before: RunState, after: RunState, events: readonly RunEvent[]): Promise<void> {
  const was = waitOf(before), wait = waitOf(after);
  const clock = before.stage === "g1" || before.stage === "needsInput" || before.stage === "verified" ? before.stage : null;
  const escalated = clock && events.find((e) => parseTitle(e.title)?.key === "escalated");
  const late = Boolean(clock && after.stage === "parked" && TIMEOUTS.includes(after.parkCause));
  const title = after.title.slice(0, 200);
  if (clock && (escalated || late)) {
    await notifyGateOverdue(tx, spaceId, escalated ? escalated.at : after.at, { runId, number: after.id, title, gate: clock, kind: late ? "parked" : "escalated" });
  }
  if (!wait || (was && was.gate === wait.gate && was.at === wait.at) || after.parkCause === "killSwitch" && wait.gate === "parked") return;
  const [project] = await tx.select({ name: aidlcProjects.name }).from(aidlcProjects).where(eq(aidlcProjects.spaceId, spaceId));
  const by = [...new Set(events.flatMap((e) => (e.person && isUuid(e.person) ? [e.person] : [])))].sort();
  await notify(tx, null, {
    type: "aidlc.decision_waiting", eventKey: `${runId}:${wait.gate}:${wait.at}`, subjectId: runId, spaceId,
    payload: { runId, number: after.id, title, project: project!.name.slice(0, 200), gate: wait.gate, at: wait.at, by, adminsTold: late },
  });
}

/** Stop AI switched on in one project: its people, but not whoever stopped it. */
export async function projectStopped(tx: InTx, actor: Ctx, x: { id: string; spaceId: string; name: string; killedAt: Date | null }): Promise<void> {
  const at = x.killedAt!.getTime();
  await notify(tx, actor, {
    type: "aidlc.ai_stopped", eventKey: `${x.id}:${at}`, subjectId: x.id, spaceId: x.spaceId,
    payload: { projectId: x.id, project: x.name.slice(0, 200), by: actor.user.id, byName: actor.user.name.slice(0, 200), at },
  });
}
/** Stop AI switched on in every project: one notice per person. */
export async function allStopped(tx: InTx, actor: Ctx): Promise<void> {
  const [x] = await tx.select({ at: aidlcOrg.killedAt }).from(aidlcOrg);
  const at = x!.at!.getTime();
  await notify(tx, actor, { type: "aidlc.ai_stopped_everywhere", eventKey: String(at), subjectId: actor.user.id, payload: { by: actor.user.id, byName: actor.user.name.slice(0, 200), at } });
}
