import { and, eq, exists, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { isSuperadmin } from "@starterkit/shared/permissions";
import { AIDLC_SPACE_ROLES } from "@starterkit/shared/aidlc/space-roles";
import { db, type InTx } from "../../kernel/db";
import { one } from "../../kernel/pagination";
import { notify, type NotificationDefinition } from "../notifications";
import { spaceMembers } from "../spaces";
import { users } from "../users";

/**
 * PRD 0.64 (decision 20 revised): a run's cost passed its cap. The run goes on; its Product Owner and Admin are told once,
 * through the inbox (category activity, no email). The title is built from the cap, never a fixed amount.
 */
const payload = z.strictObject({ runId: z.uuid(), number: z.int(), title: z.string().max(200), costUsd: z.number(), capUsd: z.number() });
const TELLS = ["aidlc_owner", "aidlc_admin"];
const AIDLC_ROLES = Object.keys(AIDLC_SPACE_ROLES);
const usd = (n: number) => `$${n.toFixed(2)}`;

export const aidlcNotifications: NotificationDefinition[] = [{
  type: "aidlc.run_cost_over_cap", version: 1, module: "aidlc", category: "activity", email: false, schema: payload,
  audience: async (tx, _ctx, event) => (await tx.select({ id: spaceMembers.userId }).from(spaceMembers)
    .innerJoin(users, eq(users.id, spaceMembers.userId))
    .where(and(eq(spaceMembers.spaceId, event.spaceId!), inArray(spaceMembers.role, TELLS), eq(users.isActive, true)))).map((x) => x.id),
  // Seen by whoever may read the space's AI-DLC work (every aidlc role carries aidlc.view).
  visible: (who, _subject, spaceId) => isSuperadmin(who.user.roles) ? sql`true` : exists(db.select(one).from(spaceMembers)
    .where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, who.user.id), inArray(spaceMembers.role, AIDLC_ROLES)))),
  render: (event) => {
    const p = payload.parse(event.payload);
    return {
      title: `Over the ${usd(p.capUsd)} cost cap`,
      body: `${p.title} cost ${usd(p.costUsd)} of a ${usd(p.capUsd)} cap. The run goes on; the cap only warns.`,
      href: `/aidlc/requests/${p.runId}`,
    };
  },
}];

/** Once per run: the event key is the run, so a second send is the same notification. */
export const notifyCostOverCap = (tx: InTx, spaceId: string, p: z.infer<typeof payload>) =>
  notify(tx, null, { type: "aidlc.run_cost_over_cap", eventKey: p.runId, subjectId: p.runId, spaceId, payload: p });
