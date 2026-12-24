import { and, eq, gt, inArray, sql } from "drizzle-orm";
import type { Project as Team, ProjectRole } from "@starterkit/shared/aidlc/members";
import { projectFrom } from "@starterkit/shared/aidlc/space-roles";
import type { InTx } from "../../kernel/db";
import { spaceMembers } from "../spaces";
import { users } from "../users";
import { appAdminIds, memberFlags, withAppAdmins } from "./app-admin";
import { aidlcAway, aidlcDelegations } from "./schema";

/** Many projects' teams as the rules read them, by space, in four queries: what `people` (service.ts) reads for one. */
export async function teamsOf(tx: InTx, spaceIds: string[]): Promise<Map<string, Team>> {
  if (!spaceIds.length) return new Map();
  const rows = await tx.select({ spaceId: spaceMembers.spaceId, userId: spaceMembers.userId, role: spaceMembers.role }).from(spaceMembers)
    .innerJoin(users, eq(users.id, spaceMembers.userId)).where(and(inArray(spaceMembers.spaceId, spaceIds), eq(users.isActive, true)));
  const admins = await appAdminIds(tx), flags = await memberFlags(tx, spaceIds);
  const lent = await tx.select({ spaceId: aidlcDelegations.spaceId, from: aidlcAway.userId, to: aidlcDelegations.toUserId, role: aidlcDelegations.role, start: aidlcAway.startsAt, end: aidlcAway.endsAt })
    .from(aidlcDelegations).innerJoin(aidlcAway, eq(aidlcAway.id, aidlcDelegations.awayId)).where(and(inArray(aidlcDelegations.spaceId, spaceIds), gt(aidlcAway.endsAt, sql`now()`)));
  const members = Map.groupBy(rows, (x) => x.spaceId), delegations = Map.groupBy(lent, (x) => x.spaceId);
  return new Map(spaceIds.map((spaceId) => {
    const keys = Map.groupBy(members.get(spaceId) ?? [], (x) => x.userId);
    const team = withAppAdmins(projectFrom([...keys].map(([userId, all]) => ({ userId, roles: all.map((x) => x.role), ...flags.get(`${spaceId}:${userId}`) }))), admins);
    return [spaceId, { ...team, delegations: (delegations.get(spaceId) ?? []).map((d) => ({ from: d.from, to: d.to, role: d.role as ProjectRole, start: d.start.getTime(), end: d.end.getTime() })) }];
  }));
}
