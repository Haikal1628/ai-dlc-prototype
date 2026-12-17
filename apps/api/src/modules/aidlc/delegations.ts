import { and, eq, gt, sql } from "drizzle-orm";
import type { Delegation, ProjectRole } from "@starterkit/shared/aidlc/members";
import type { InTx } from "../../kernel/db";
import { aidlcAway, aidlcDelegations } from "./schema";

/**
 * The roles lent in a space's away periods that are not over (PRD 4.4), as the shared rules read them: `rolesAt` lends one
 * only inside its period and only while the delegate is a member and the lender still holds the role.
 */
export async function delegationsOf(tx: InTx, spaceId: string): Promise<Delegation[]> {
  const rows = await tx.select({ from: aidlcAway.userId, to: aidlcDelegations.toUserId, role: aidlcDelegations.role, start: aidlcAway.startsAt, end: aidlcAway.endsAt })
    .from(aidlcDelegations).innerJoin(aidlcAway, eq(aidlcAway.id, aidlcDelegations.awayId))
    .where(and(eq(aidlcDelegations.spaceId, spaceId), gt(aidlcAway.endsAt, sql`now()`)));
  return rows.map((d) => ({ from: d.from, to: d.to, role: d.role as ProjectRole, start: d.start.getTime(), end: d.end.getTime() }));
}
