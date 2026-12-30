import { and, eq, gt, inArray, sql } from "drizzle-orm";
import type { Delegation, ProjectRole } from "@starterkit/shared/aidlc/members";
import type { InTx } from "../../kernel/db";
import { aidlcAway, aidlcDelegations } from "./schema";

/**
 * The roles lent in the away periods of these spaces that are not over (PRD 4.4), by space, in one query, as the shared
 * rules read them: `rolesAt` lends one only inside its period and only while the delegate is a member and the lender still
 * holds the role. A space with none has no entry. Every team the rules read is built with these.
 */
export async function delegationsIn(tx: InTx, spaceIds: readonly string[]): Promise<Map<string, Delegation[]>> {
  const out = new Map<string, Delegation[]>();
  if (!spaceIds.length) return out;
  const rows = await tx.select({ spaceId: aidlcDelegations.spaceId, from: aidlcAway.userId, to: aidlcDelegations.toUserId, role: aidlcDelegations.role, start: aidlcAway.startsAt, end: aidlcAway.endsAt })
    .from(aidlcDelegations).innerJoin(aidlcAway, eq(aidlcAway.id, aidlcDelegations.awayId))
    .where(and(inArray(aidlcDelegations.spaceId, [...spaceIds]), gt(aidlcAway.endsAt, sql`now()`)));
  for (const d of rows) out.set(d.spaceId, [...(out.get(d.spaceId) ?? []), { from: d.from, to: d.to, role: d.role as ProjectRole, start: d.start.getTime(), end: d.end.getTime() }]);
  return out;
}
