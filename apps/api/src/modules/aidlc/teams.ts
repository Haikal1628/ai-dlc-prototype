import { and, eq, inArray } from "drizzle-orm";
import type { Project as Team } from "@starterkit/shared/aidlc/members";
import { projectFrom } from "@starterkit/shared/aidlc/space-roles";
import type { InTx } from "../../kernel/db";
import { spaceMembers } from "../spaces";
import { users } from "../users";
import { adminRoleIds, memberFlags, withAppAdmins } from "./app-admin";
import { delegationsIn } from "./delegations";

/** Many projects' teams as the rules read them, by space, in four queries, for the notices (`people` in service.ts reads one, for the rules). */
export async function teamsOf(tx: InTx, spaceIds: string[]): Promise<Map<string, Team>> {
  if (!spaceIds.length) return new Map();
  const rows = await tx.select({ spaceId: spaceMembers.spaceId, userId: spaceMembers.userId, role: spaceMembers.role }).from(spaceMembers)
    .innerJoin(users, eq(users.id, spaceMembers.userId)).where(and(inArray(spaceMembers.spaceId, spaceIds), eq(users.isActive, true)));
  const admins = await adminRoleIds(tx), flags = await memberFlags(tx, spaceIds);
  const members = Map.groupBy(rows, (x) => x.spaceId), lent = await delegationsIn(tx, spaceIds);
  return new Map(spaceIds.map((spaceId) => {
    const keys = Map.groupBy(members.get(spaceId) ?? [], (x) => x.userId);
    const team = withAppAdmins(projectFrom([...keys].map(([userId, all]) => ({ userId, roles: all.map((x) => x.role), ...flags.get(`${spaceId}:${userId}`) }))), admins);
    return [spaceId, { ...team, delegations: lent.get(spaceId) ?? [] }];
  }));
}
