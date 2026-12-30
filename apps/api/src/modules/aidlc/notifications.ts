import { and, eq, exists, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { isSuperadmin } from "@starterkit/shared/permissions";
import { isAppAdmin } from "@starterkit/shared/aidlc/app-admin";
import { adminRoleIds, APP_ADMIN_ROLE, appAdminIds, projectSpaces } from "./app-admin";
import { decidersOf, noticeTypes, quiet, runOf, unlessQuiet } from "./notice-types";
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
const TELLS = ["aidlc_owner"];
const AIDLC_ROLES = Object.keys(AIDLC_SPACE_ROLES);
const usd = (n: number) => `$${n.toFixed(2)}`;

/**
 * "Over the cost cap" (PRD 0.64): nothing sends it since PRD 1.27 (no cost limits); kept so the ones already sent still
 * read in the inbox, and the first entry, whose audience and visibility the others reuse.
 */
export const aidlcNotifications: NotificationDefinition[] = [{
  type: "aidlc.run_cost_over_cap", version: 1, module: "aidlc", category: "activity", email: false, schema: payload,
  // The project's Product Owners and the app's Admins (Q17: a global role, no project row).
  audience: async (tx, _ctx, event) => [...new Set([
    ...(await tx.select({ id: spaceMembers.userId }).from(spaceMembers).innerJoin(users, eq(users.id, spaceMembers.userId))
      .where(and(eq(spaceMembers.spaceId, event.spaceId!), inArray(spaceMembers.role, TELLS), eq(users.isActive, true)))).map((x) => x.id),
    ...(await adminRoleIds(tx)),
  ])],
  // Seen by whoever may read the space's AI-DLC work (every aidlc role carries aidlc.view), and the app's Admins.
  visible: (who, _subject, spaceId) => isSuperadmin(who.user.roles) || who.user.roles.includes(APP_ADMIN_ROLE) ? sql`true` : exists(db.select(one).from(spaceMembers)
    .where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, who.user.id), inArray(spaceMembers.role, AIDLC_ROLES)))),
  render: (event) => {
    const p = payload.parse(event.payload);
    return {
      title: `Over the ${usd(p.capUsd)} cost cap`,
      body: `${p.title} cost ${usd(p.costUsd)} of a ${usd(p.capUsd)} cap. The request goes on; the cap only warns.`,
      href: `/aidlc/requests/${p.runId}`,
    };
  },
}];

/**
 * Q2 (PRD §4.4, keputusan 31: escalation goes to the Admin): a run waited on a person past its time. Escalated, the Admin
 * may decide too; past the second time, it parked for them. Told to the app's Admins (PRD 4.2: "Peran aplikasi, bukan
 * peran project"): every active holder of the global role Admin or Superadmin, once per escalation and once per park
 * (the key carries the moment).
 */
const overdue = z.strictObject({ runId: z.uuid(), number: z.int(), title: z.string().max(200), gate: z.enum(["g1", "needsInput", "verified"]), kind: z.enum(["escalated", "parked"]), quiet });
const GATE_WORDS = { g1: "Plan approval", needsInput: "An agent's question", verified: "Final approval" } as const;
aidlcNotifications.push({
  type: "aidlc.gate_overdue", version: 1, module: "aidlc", category: "action_required", email: unlessQuiet, schema: overdue,
  // Read again on delivery: only who may still decide it and is told of it.
  eligible: async (tx, who, event) => {
    const run = await runOf(tx, event.id), p = overdue.parse(event.payload);
    return !!run && run.stage === (p.kind === "parked" ? "parked" : p.gate) && (await decidersOf(tx, event.spaceId!, run)).includes(who.user.id);
  },
  audience: (tx) => appAdminIds(tx),
  // An app Admin may not be a member of the space: the role itself lets them read it.
  visible: (who, ...rest) => isAppAdmin(who.user.roles) ? sql`true` : aidlcNotifications[0]!.visible(who, ...rest),
  render: (event) => {
    const p = overdue.parse(event.payload);
    const what = GATE_WORDS[p.gate];
    return p.kind === "escalated"
      ? { title: `${what} is overdue`, body: `#${p.number} ${p.title} waited past its time. You may decide it now too.`, href: `/aidlc/requests/${p.runId}` }
      : { title: `${what} waited too long`, body: `#${p.number} ${p.title} is paused for you. Nothing goes on by itself.`, href: `/aidlc/requests/${p.runId}` };
  },
  letter: (event) => {
    const p = overdue.parse(event.payload), what = GATE_WORDS[p.gate], late = p.kind === "escalated";
    return {
      picture: late ? "team" : "gate", heading: late ? "The coffee is getting cold" : "This one fell asleep waiting", subject: `${what} ${late ? "is overdue" : "waited too long"} (#${p.number})`,
      text: [late ? `${what} waited past its time. You may decide it now too.` : `${what} waited too long, so the request is paused for you. Nothing goes on by itself.`],
      about: { title: `#${p.number} ${p.title}` }, button: "Open the request",
    };
  },
});
export const notifyGateOverdue = (tx: InTx, spaceId: string, at: number, p: z.infer<typeof overdue>) =>
  notify(tx, null, { type: "aidlc.gate_overdue", eventKey: `${p.runId}:${p.kind}:${at}`, subjectId: p.runId, spaceId, payload: p });

/**
 * Q65: a run's step failed on its last attempt (the system, not an agent or a person). Its project's turn is freed so the
 * other runs go on; the app's Admins are told once per failed job, in plain words. The cause stays in the server log.
 */
const failed = z.strictObject({ runId: z.uuid(), number: z.int(), title: z.string().max(200) });
aidlcNotifications.push({
  type: "aidlc.step_failed", version: 1, module: "aidlc", category: "activity", email: false, schema: failed,
  audience: (...a) => aidlcNotifications[1]!.audience(...a),
  visible: (...a) => aidlcNotifications[1]!.visible(...a),
  render: (event) => {
    const p = failed.parse(event.payload);
    return { title: "A step could not be applied", body: `#${p.number} ${p.title}: the system could not apply its last step. Open it to see where it stands. The project's other requests go on.`, href: `/aidlc/requests/${p.runId}` };
  },
});
export const notifyStepFailed = (tx: InTx, spaceId: string, key: string, p: z.infer<typeof failed>) =>
  notify(tx, null, { type: "aidlc.step_failed", eventKey: `${p.runId}:${key}`, subjectId: p.runId, spaceId, payload: p });

// F-A12: a decision waiting, Stop AI, the daily summary. An app Admin reads every type in every AI-DLC space, with no
// membership row there (Q17).
aidlcNotifications.push(...noticeTypes((...a) => aidlcNotifications[0]!.visible(...a)));
for (const d of aidlcNotifications) d.spaces = (tx, user) => projectSpaces(user, tx);
