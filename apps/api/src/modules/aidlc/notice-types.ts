import { and, eq, exists, inArray, ne } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { isAppAdmin } from "@starterkit/shared/aidlc/app-admin";
import { decider, GATE } from "@starterkit/shared/aidlc/home";
import { rolesAt } from "@starterkit/shared/aidlc/members";
import type { RunState } from "@starterkit/shared/aidlc/run";
import { AIDLC_SPACE_ROLES } from "@starterkit/shared/aidlc/space-roles";
import type { RunRecord } from "@starterkit/shared/aidlc/store";
import { db, type InTx } from "../../kernel/db";
import { one } from "../../kernel/pagination";
import type { NotificationDefinition } from "../notifications";
import { isSpaceArchived, spaceMembers, spaces, withSpace } from "../spaces";
import { users } from "../users";
import { allProjectSpaces, appAdminIds } from "./app-admin";
import { aidlcOrg, aidlcProjects, aidlcRuns } from "./schema";
import { people } from "./service";

/**
 * The AI-DLC notification types of F-A12 (PRD 12.4 "Notifikasi dan bantuan", Q28). At once, in the app and by email, only
 * what blocks a person: a decision waiting for them (a parked run included) and Stop AI switched on. The rest is one daily
 * summary (`digest.ts`). `run-notices.ts` sends the first two. Registered through `notifications.ts`, the file to import:
 * this one reads the team through `service.ts`, which reaches back here through the run store.
 */
const AIDLC_ROLES = Object.keys(AIDLC_SPACE_ROLES);
/** An audience `notify` takes at most (publish.ts): past it the change itself must still go through, Stop AI above all. */
const AUDIENCE_MAX = 5000;
const but = (ids: readonly string[], by: readonly string[]) => [...new Set(ids)].filter((id) => !by.includes(id)).slice(0, AUDIENCE_MAX);

/** The decision a run waits on now, and since when; null while an earlier decision is still being applied. */
export function waitOf(r: RunState) {
  const gate = GATE[r.stage];
  return gate && (gate === "parked" || !r.applying) ? { gate, at: r.at } : null;
}
/** Everyone who may take the decision this run waits on, by the rule the Decisions page and Home read (`decider`). */
export async function decidersOf(tx: InTx, spaceId: string, run: RunState): Promise<string[]> {
  const wait = waitOf(run);
  if (!wait || (await isSpaceArchived(tx, spaceId))) return [];
  const { project } = await people(tx, spaceId), now = Date.now();
  // A run parked with an effect still pending takes the parked decision all the same (`decideRun`).
  const r = wait.gate === "parked" ? { ...run, applying: null } : run;
  return project.members.map((m) => m.person).filter((id) => decider(project, id, r, wait.gate, now));
}
export async function runOf(tx: InTx, id: string): Promise<RunState | null> {
  const [x] = await tx.select({ record: aidlcRuns.record }).from(aidlcRuns).where(eq(aidlcRuns.id, id));
  return x ? (x.record as RunRecord).run : null;
}

const id = z.uuid(), name = z.string().max(200);
export const Waiting = z.strictObject({
  runId: id, number: z.int(), title: name, project: name, gate: z.enum(["g1", "g2", "g3", "answer", "parked"]), at: z.number(),
  /** Who caused it: never told about their own action. */
  by: z.array(id),
  /** It parked for time: the app's Admins hear it through `aidlc.gate_overdue`, so not twice. */
  adminsTold: z.boolean(),
});
export const Stopped = z.strictObject({ projectId: id, project: name, by: id, byName: name, at: z.number() });
export const AllStopped = z.strictObject({ by: id, byName: name, at: z.number() });
const count = z.int().min(0);
export const DigestLine = z.strictObject({ spaceId: id, project: name, added: count, released: count, rolledBack: count, closed: count, retried: count, aiOn: z.boolean() });
export type DigestLine = z.infer<typeof DigestLine>;
export const DIGEST_PROJECTS_MAX = 5;
export const Digest = z.strictObject({ personId: id, projects: z.array(DigestLine).min(1).max(DIGEST_PROJECTS_MAX), more: count, runId: id.nullable() });

const ASKS = {
  g1: "A plan waits for your approval", g2: "A result waits for your final approval", g3: "A release waits for your approval",
  answer: "An AI agent has a question for you", parked: "A parked request waits for your decision",
} as const;
const n = (x: number, singular: string, plural: string) => (x ? [`${x} ${x === 1 ? singular : plural}`] : []);
function lineText(p: DigestLine): string {
  const parts = [
    ...n(p.added, "request added to the app", "requests added to the app"), ...n(p.released, "request released", "requests released"),
    ...n(p.rolledBack, "request rolled back", "requests rolled back"), ...n(p.closed, "request closed", "requests closed"),
    ...n(p.retried, "step failed and was tried again", "steps failed and were tried again"), ...(p.aiOn ? ["AI turned on again"] : []),
  ];
  return `${p.project}: ${parts.join(", ")}.`;
}

/** `inSpace`: who may read a space's AI-DLC work (the first type's own rule in `notifications.ts`). */
export function noticeTypes(inSpace: NotificationDefinition["visible"]): NotificationDefinition[] {
  // A notice that belongs to no one space: whoever still has any AI-DLC role, and the app's Admins.
  const anywhere: NotificationDefinition["visible"] = (who) => isAppAdmin(who.user.roles) ? sql`true` : exists(db.select(one).from(spaceMembers)
    .where(and(eq(spaceMembers.userId, who.user.id), inArray(spaceMembers.role, AIDLC_ROLES))));
  const base = { version: 1, module: "aidlc", email: true } as const;
  return [{
    ...base, type: "aidlc.decision_waiting", category: "action_required", schema: Waiting, visible: inSpace,
    audience: async (tx, _ctx, event) => {
      const p = Waiting.parse(event.payload), run = await runOf(tx, p.runId);
      const told = p.adminsTold ? await appAdminIds(tx) : [];
      return run ? but(await decidersOf(tx, event.spaceId!, run), [...p.by, ...told]) : [];
    },
    // Read again when it is delivered and when it is mailed: still this wait, and still theirs to decide.
    eligible: async (tx, who, event) => {
      const p = Waiting.parse(event.payload), run = await runOf(tx, p.runId), wait = run && waitOf(run);
      return !!wait && wait.gate === p.gate && wait.at === p.at && (await decidersOf(tx, event.spaceId!, run)).includes(who.user.id);
    },
    render: (event) => {
      const p = Waiting.parse(event.payload);
      return { title: ASKS[p.gate], body: `#${p.number} ${p.title}, in ${p.project}.`, href: `/aidlc/requests/${p.runId}` };
    },
  }, {
    ...base, type: "aidlc.ai_stopped", category: "system", schema: Stopped, visible: inSpace,
    audience: async (tx, _ctx, event) => but((await people(tx, event.spaceId!)).project.members.map((m) => m.person), [Stopped.parse(event.payload).by]),
    eligible: async (tx, _who, event) => {
      const p = Stopped.parse(event.payload);
      const [x] = await tx.select({ at: aidlcProjects.killedAt }).from(aidlcProjects).where(eq(aidlcProjects.id, p.projectId));
      return x?.at?.getTime() === p.at;
    },
    render: (event) => {
      const p = Stopped.parse(event.payload);
      return { title: "AI stopped in your project", body: `${p.byName} stopped AI in ${p.project}. Runs pause where they are and nothing is lost.`, href: `/aidlc/projects/${p.projectId}` };
    },
  }, {
    ...base, type: "aidlc.ai_stopped_everywhere", category: "system", schema: AllStopped, visible: anywhere,
    // One notice per person however many of their projects stopped.
    audience: async (tx, _ctx, event) => {
      const at = await allProjectSpaces(tx);
      const members = at.length ? await tx.selectDistinct({ id: users.id }).from(spaceMembers).innerJoin(users, eq(users.id, spaceMembers.userId)).innerJoin(spaces, eq(spaces.id, spaceMembers.spaceId))
        .where(and(inArray(spaceMembers.spaceId, at), inArray(spaceMembers.role, AIDLC_ROLES), eq(users.isActive, true), ne(spaces.status, "archived"))) : [];
      return but([...(await appAdminIds(tx)), ...members.map((x) => x.id)], [AllStopped.parse(event.payload).by]);
    },
    eligible: async (tx, _who, event) => {
      const [x] = await tx.select({ at: aidlcOrg.killedAt }).from(aidlcOrg);
      return x?.at?.getTime() === AllStopped.parse(event.payload).at;
    },
    render: (event) => ({ title: "AI stopped in every project", body: `${AllStopped.parse(event.payload).byName} stopped AI in every project. Runs pause where they are and nothing is lost.`, href: "/aidlc" }),
  }, {
    ...base, type: "aidlc.daily_digest", category: "activity", schema: Digest, visible: anywhere,
    audience: async (_tx, _ctx, event) => [Digest.parse(event.payload).personId],
    // It names projects: someone who left one of them since gets nothing.
    eligible: async (tx, who, event) => {
      for (const x of Digest.parse(event.payload).projects) {
        const { project } = await withSpace({ spaceIds: [x.spaceId], userId: null }, (t) => people(t, x.spaceId), tx);
        if (!rolesAt(project, who.user.id, Date.now()).length) return false;
      }
      return true;
    },
    render: (event) => {
      const p = Digest.parse(event.payload);
      const more = p.more ? [`And news in ${p.more} more ${p.more === 1 ? "project" : "projects"}.`] : [];
      return { title: "Your daily AI-DLC summary", body: [...p.projects.map(lineText), ...more].join(" "), href: p.runId ? `/aidlc/requests/${p.runId}` : "/aidlc/requests" };
    },
  }];
}
