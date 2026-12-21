import type { RunEvent } from "@starterkit/shared/aidlc/events";
import type { InTx } from "../../kernel/db";
import { aidlcDecisions } from "./schema";

/**
 * A person's decision as its queryable row (aidlc_decisions), next to the event that records it: the decision route and
 * the demo seed both write through this, so audit and admin views agree with the events. The row takes its seq and
 * escalation from the person's decision event among `events` (the ones the decision wrote), else `fallbackSeq`.
 */
export async function recordDecision(tx: InTx, d: {
  spaceId: string; runId: string; events: readonly RunEvent[]; fallbackSeq: number;
  gate: "g1" | "g2" | "g3" | "rollback" | "answer" | "parked" | "kill"; choice: string; personId: string; role: string; boundTo: string | null; reason: string;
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
    role: d.role, boundTo: d.boundTo, reason: d.reason, viaEscalation: decided?.viaEscalation === true,
    followedRecommendation: d.followed !== undefined ? d.followed : d.recommended ? d.choice === d.recommended : null,
  });
}
