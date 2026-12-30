import type { RunEvent } from "@starterkit/shared/aidlc/events";
import type { AidlcSpaceRole } from "@starterkit/shared/aidlc/space-roles";
import { and, eq } from "drizzle-orm";
import type { InTx } from "../../kernel/db";
import { spaceMembers } from "../spaces";
import { appAdminIds } from "./app-admin";
import { decidedAs } from "./rules";
import { aidlcDecisions, aidlcRuns } from "./schema";

const OWNER_ROLE: AidlcSpaceRole = "aidlc_owner";
/** What the person decided as, read in the decision's own transaction (design, 23 Dec 2026). */
async function roleAtOf(tx: InTx, d: { spaceId: string; runId: string; personId: string; role: string }) {
  if (d.role === "Admin") return decidedAs({ seat: d.role, owner: false, requester: false, appAdmin: false });
  const [[run], [owner]] = await Promise.all([
    tx.select({ requester: aidlcRuns.requester }).from(aidlcRuns).where(eq(aidlcRuns.id, d.runId)),
    tx.select({ userId: spaceMembers.userId }).from(spaceMembers)
      .where(and(eq(spaceMembers.spaceId, d.spaceId), eq(spaceMembers.userId, d.personId), eq(spaceMembers.role, OWNER_ROLE))).limit(1),
  ]);
  const requester = run?.requester === d.personId;
  const appAdmin = !owner && !requester && (await appAdminIds(tx)).includes(d.personId);
  return decidedAs({ seat: d.role, owner: owner !== undefined, requester, appAdmin });
}

/**
 * A person's decision as its queryable row (aidlc_decisions), next to the event that records it: the decision route and
 * the demo seed both write through this, so audit and admin views agree with the events. The row takes its seq and
 * escalation from the person's decision event among `events` (the ones the decision wrote), else `fallbackSeq`.
 */
export async function recordDecision(tx: InTx, d: {
  spaceId: string; runId: string; events: readonly RunEvent[]; fallbackSeq: number;
  gate: "g1" | "g2" | "g3" | "rollback" | "answer" | "parked" | "kill"; choice: string; personId: string; role: string; boundTo: string | null; designId?: string | null; reason: string;
  /** recommend()'s choice on the run before the decision; null or absent when it gave none. */
  recommended?: string | null;
  /** Set where the comparison is not choice against `recommended`: an answer against the AI's suggested option (C2). */
  followed?: boolean | null;
}): Promise<void> {
  // The last one: when the decider is also the requester (PRD 0.78), a log replayed whole (the demo seed) holds their
  // request too, which comes first.
  const decided = d.events.findLast((e) => e.kind === "decision" && e.person === d.personId);
  await tx.insert(aidlcDecisions).values({
    id: Bun.randomUUIDv7(), spaceId: d.spaceId, runId: d.runId, seq: decided?.seq ?? d.fallbackSeq, gate: d.gate, choice: d.choice, personId: d.personId,
    role: d.role, roleAt: await roleAtOf(tx, d), boundTo: d.boundTo, designId: d.designId ?? null, reason: d.reason, viaEscalation: decided?.viaEscalation === true,
    followedRecommendation: d.followed !== undefined ? d.followed : d.recommended ? d.choice === d.recommended : null,
  });
}
