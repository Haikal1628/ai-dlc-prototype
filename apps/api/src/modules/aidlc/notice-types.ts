import { and, eq, exists, inArray, ne } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { isAppAdmin } from "@starterkit/shared/aidlc/app-admin";
import { decider, GATE } from "@starterkit/shared/aidlc/home";
import { LIVE_WHY, type LiveWhy } from "@starterkit/shared/aidlc/live-check";
import type { RunState } from "@starterkit/shared/aidlc/run";
import { AIDLC_SPACE_ROLES } from "@starterkit/shared/aidlc/space-roles";
import type { RunRecord } from "@starterkit/shared/aidlc/store";
import { db, type InTx, type Tx } from "../../kernel/db";
import { errorDetail } from "../../kernel/errors";
import { log } from "../../kernel/log";
import { one } from "../../kernel/pagination";
import { isUuid } from "../../kernel/parse";
import type { NotificationDefinition } from "../notifications";
import { isSpaceArchived, spaceMembers, spaces, withSpace } from "../spaces";
import { users } from "../users";
import { adminRoleIds, allProjectSpaces, appAdminIds } from "./app-admin";
import { aidlcOrg, aidlcProjects, aidlcRuns } from "./schema";
import { orgKilled, people } from "./service";

/**
 * The AI-DLC notification types of F-A12 (PRD 12.4 "Notifikasi dan bantuan", Q28). At once, in the app and by email, only
 * what blocks a person: a decision waiting for them (a parked run included) and Stop AI switched on. The rest is one daily
 * summary (`digest.ts`). `notice-sweep.ts` sends the first two, after the change is stored: no run and no Stop AI waits for a notice. Registered through `notifications.ts`, the file to import:
 * this one reads the team through `service.ts`, whose imports reach back here.
 */
/** The key of the moment this installation first looked for notices (`firstTime`): what was there before is no news. */
export const NOTICES_FROM = "aidlc.notices";
const byOf = (p: { by: string | null }) => (p.by ? [p.by] : []);
const AIDLC_ROLES = Object.keys(AIDLC_SPACE_ROLES);
/** An audience `notify` takes at most (publish.ts): past it the change itself must still go through, Stop AI above all. */
const AUDIENCE_MAX = 5000;
const but = (ids: readonly string[], by: readonly string[]) => [...new Set(ids)].filter((id) => !by.includes(id)).slice(0, AUDIENCE_MAX);

/** Who caused the wait (a decision that parked the run): the people on the log entries of that very moment. */
export const causedBy = (r: RunState) => [...new Set(r.log.flatMap((e) => (e.at === r.at && e.person && isUuid(e.person) ? [e.person] : [])))].sort();
/**
 * The decision a run waits on now, and since when; null while an earlier decision is still being applied, and for a request
 * a person stopped: nobody is asked about what they paused on purpose (its sender hears of it, `aidlc.request_stopped`).
 */
export function waitOf(r: RunState) {
  const gate = GATE[r.stage];
  return gate && (gate === "parked" ? r.parkCause !== "stopped" : !r.applying) ? { gate, at: r.at } : null;
}
/** Everyone who may take the decision this run waits on, by the rule the Decisions page and Home read (`decider`). */
export async function decidersOf(tx: InTx, spaceId: string, run: RunState): Promise<string[]> {
  if (!waitOf(run) || (await isSpaceArchived(tx, spaceId))) return [];
  return decidersIn((await people(tx, spaceId, adminRoleIds)).project, run);
}
export function decidersIn(project: Awaited<ReturnType<typeof people>>["project"], run: RunState): string[] {
  const wait = waitOf(run), now = Date.now();
  if (!wait) return [];
  // A run parked with an effect still pending takes the parked decision all the same (`decideRun`).
  const r = wait.gate === "parked" ? { ...run, applying: null } : run;
  return project.members.map((m) => m.person).filter((id) => decider(project, id, r, wait.gate, now));
}
/** The same, and nobody for a run whose record can't be read: it is logged, and holds up no other. */
export function decidersOrNone(project: Parameters<typeof decidersIn>[0], id: string, run: RunState | null | undefined): string[] {
  try { return decidersIn(project, run!); }
  catch (e) { log.error({ run: id, err: errorDetail(e) }, "aidlc: who may decide on a run could not be read"); return []; }
}
/** The runs waiting on a person in this space, or only those Stop AI parked, with who may decide each. */
export async function waitingRuns(tx: InTx, spaceId: string, byStop: boolean) {
  const rows = await tx.select({ id: aidlcRuns.id, source: aidlcRuns.source, record: aidlcRuns.record }).from(aidlcRuns).where(and(eq(aidlcRuns.spaceId, spaceId), inArray(aidlcRuns.stage, byStop ? ["parked"] : Object.keys(GATE)), ne(aidlcRuns.source, "recorded"),
    byStop ? sql`${aidlcRuns.record}->'run'->>'parkCause' = 'killSwitch'` : undefined));
  if (!rows.length || (await isSpaceArchived(tx, spaceId))) return [];
  const { project } = await people(tx, spaceId, adminRoleIds);
  // One record that can't be read has no deciders; the others keep theirs.
  return rows.map(({ id, source, record }) => ({ id, source, deciders: decidersOrNone(project, id, (record as Partial<RunRecord>).run) }));
}
export async function runOf(tx: InTx, id: string): Promise<RunState | null> {
  const [x] = await tx.select({ record: aidlcRuns.record }).from(aidlcRuns).where(eq(aidlcRuns.id, id));
  return x ? (x.record as RunRecord).run : null;
}

const id = z.uuid(), name = z.string().max(200);
/** In the inbox only: it was there before notifications were (`notice-sweep.ts`), or it is a simulated run's. */
export const quiet = z.literal(true).optional();
/** `email` of a type that carries `quiet`. */
export const unlessQuiet = (payload: unknown) => ((payload as { quiet?: true }).quiet ? null : payload);
export const Waiting = z.strictObject({
  runId: id, number: z.int(), title: name, project: name, gate: z.enum(["g1", "g2", "g3", "answer", "parked"]), at: z.number(),
  /** Who caused it: never told about their own action. */
  by: z.array(id), quiet,
});
const many = { runs: z.int().min(1), late: z.int().min(0), runId: id.nullable() };
/**
 * One notice per person and project, with how many runs wait for them: `lift`, Stop AI parked them and is lifted; `new`,
 * they may decide only since (a role given). `late`: past their time. `mail`: the same without simulated runs, null for none.
 * Which runs it told of, by number, so the next look knows without comparing clocks: `covers`, those `lift` (the activity
 * entry) let go on, and `own`, those waiting by themselves.
 */
export const RunsWaiting = z.strictObject({ projectId: id, project: name, personId: id, why: z.enum(["lift", "new"]), lift: id.nullable(), covers: z.string(), own: z.string(), ...many, mail: z.strictObject(many).nullable() });
export const Stopped = z.strictObject({ projectId: id, project: name, by: id.nullable(), byName: name, at: z.number(), quiet });
export const AllStopped = z.strictObject({ by: id.nullable(), byName: name, at: z.number(), quiet });
/** One request someone other than its sender stopped (`stopRun`), at that moment. */
export const RequestStopped = z.strictObject({ runId: id, number: z.int(), title: name, project: name, byName: name, at: z.number(), quiet });
/** The version in production has been down since then; `runId`: its request, when it is still there. */
export const LiveDown = z.strictObject({ projectId: id, project: name, runId: id.nullable(), why: z.enum(LIVE_WHY), keys: z.string().max(300).nullable(), since: z.number(), quiet });
const DOWN_BODY: Record<LiveWhy, (p: z.infer<typeof LiveDown>) => string> = {
  unhealthy: (p) => `${p.project} has not answered as healthy for more than 3 minutes. The worker left it as it is.`,
  failed: (p) => `${p.project} stopped, and starting it again did not work. The worker keeps trying.`,
  taken: (p) => `Another program on the computer uses the address of ${p.project}. Close that program and the app starts by itself.`,
  key: (p) => `${p.project} stopped and needs a deploy key that is not set: ${p.keys ?? "see its deploy settings"}. Once the key is set, the app starts by itself.`,
  // Never told: whoever turned it off knows (`liveDown`).
  off: (p) => `${p.project} was turned off.`,
};
/** The parks for time (Q2) and the gate that waited too long. */
export const OVERDUE: Partial<Record<string, "g1" | "needsInput" | "verified">> = { g1Timeout: "g1", questionTimeout: "needsInput", g2Timeout: "verified" };
const count = z.int().min(0);
export const DigestLine = z.strictObject({ spaceId: id, project: name, added: count, released: count, rolledBack: count, closed: count, retried: count, aiOn: z.boolean() });
export type DigestLine = z.infer<typeof DigestLine>;
export const DIGEST_PROJECTS_MAX = 5;
export const Digest = z.strictObject({
  personId: id, projects: z.array(DigestLine).max(DIGEST_PROJECTS_MAX),
  /** Projects with news past the ones named. */
  rest: z.array(id), runId: id.nullable(),
  /** What this summary reported, so no later one reports it again (`digest.ts`): per space, its last Stop AI lift (ms, 0: none) and "run number:last seq". */
  seen: z.array(z.tuple([id, z.number(), z.string()])),
});
export type Digest = z.infer<typeof Digest>;

const ASKS = {
  g1: "A plan waits for your approval", g2: "A result waits for your final approval", g3: "A release waits for your approval",
  answer: "An AI agent has a question for you", parked: "A paused request waits for your decision",
} as const;
/** The same wait in an email's words (Alvien, 30 Dec 2026: friendly and playful): what happened, then what is asked. */
const LETTERS = {
  g1: { picture: "team", heading: "A plan just landed on your desk", text: ["The team worked out what to build and how. Nothing gets built until you have had a look."], button: "Read the plan" },
  g2: { picture: "team", heading: "Fresh from the workshop", text: ["The change is built and checked. Give it a spin, then say whether it goes into the app."], button: "Try the result" },
  g3: { picture: "office", heading: "Packed and ready to go live", text: ["The release is waiting at the door. It leaves the building when you say so."], button: "Review the release" },
  answer: { picture: "team", heading: "Quick question from the team", text: ["An AI agent reached a point only a person can settle. Work on this request goes on after your answer."], button: "Answer the question" },
  parked: { picture: "gate", heading: "This request is taking a nap", text: ["It is paused, and it wakes up only with your decision."], button: "Decide what happens next" },
} as const;
const about = (p: { number: number; title: string; project?: string }) => ({ title: `#${p.number} ${p.title}`, ...(p.project ? { where: p.project } : {}) });
const n = (x: number, singular: string, plural: string) => (x ? [`${x} ${x === 1 ? singular : plural}`] : []);
function lineText(p: DigestLine): string {
  const parts = [
    ...n(p.added, "request added to the app", "requests added to the app"), ...n(p.released, "request released", "requests released"),
    ...n(p.rolledBack, "request rolled back", "requests rolled back"), ...n(p.closed, "request closed", "requests closed"),
    ...n(p.retried, "step failed and was tried again", "steps failed and were tried again"), ...(p.aiOn ? ["AI turned on again"] : []),
  ];
  return `${p.project}: ${parts.join(", ")}.`;
}

/** Whether AI is stopped, by the project's switch or the organisation's: the spaces it is stopped in. */
export async function stoppedIn(tx: Tx, spaceIds: string[]): Promise<Set<string>> {
  if (!spaceIds.length) return new Set();
  return withSpace({ spaceIds, userId: null }, async (t) => {
    if (await orgKilled(t)) return new Set(spaceIds);
    return new Set((await t.select({ s: aidlcProjects.spaceId, at: aidlcProjects.killedAt }).from(aidlcProjects).where(inArray(aidlcProjects.spaceId, spaceIds))).filter((x) => x.at).map((x) => x.s));
  }, tx);
}
/** A summary as this person may read it now: only projects still theirs, and "AI turned on again" only where AI is on. */
async function digestFor(tx: Tx, who: Parameters<NotificationDefinition["visible"]>[0]) {
  const mine = isAppAdmin(who.user.roles) ? await allProjectSpaces(tx)
    : [...new Set((await tx.select({ s: spaceMembers.spaceId }).from(spaceMembers).where(and(eq(spaceMembers.userId, who.user.id), inArray(spaceMembers.role, AIDLC_ROLES)))).map((x) => x.s))];
  const stopped = await stoppedIn(tx, mine);
  return (payload: unknown): Digest | null => {
    const p = Digest.parse(payload);
    const projects = p.projects.filter((x) => mine.includes(x.spaceId)).map((x) => ({ ...x, aiOn: x.aiOn && !stopped.has(x.spaceId) }))
      .filter((x) => x.added || x.released || x.rolledBack || x.closed || x.retried || x.aiOn);
    const rest = p.rest.filter((s) => mine.includes(s));
    return projects.length || rest.length ? { ...p, projects, rest } : null;
  };
}

/** `inSpace`: who may read a space's AI-DLC work (the first type's own rule in `notifications.ts`). */
export function noticeTypes(inSpace: NotificationDefinition["visible"]): NotificationDefinition[] {
  // A notice that belongs to no one space: whoever still has any AI-DLC role, and the app's Admins.
  const anywhere: NotificationDefinition["visible"] = (who) => isAppAdmin(who.user.roles) ? sql`true` : exists(db.select(one).from(spaceMembers)
    .where(and(eq(spaceMembers.userId, who.user.id), inArray(spaceMembers.role, AIDLC_ROLES))));
  const base = { version: 1, module: "aidlc", email: unlessQuiet } as const;
  return [{
    ...base, type: "aidlc.decision_waiting", category: "action_required", schema: Waiting, visible: inSpace,
    audience: async (tx, _ctx, event) => {
      const p = Waiting.parse(event.payload), run = await runOf(tx, p.runId);
      // Past its time, the app's Admins hear it through `aidlc.gate_overdue`: not twice.
      const told = run && (run.escalated || OVERDUE[run.parkCause ?? ""]) ? await appAdminIds(tx) : [];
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
    letter: (event) => { const p = Waiting.parse(event.payload), l = LETTERS[p.gate]; return { ...l, text: [...l.text], subject: `${l.heading}: request #${p.number}`, about: about(p) }; },
  }, {
    ...base, type: "aidlc.runs_waiting", category: "action_required", schema: RunsWaiting, visible: inSpace,
    audience: async (_tx, _ctx, event) => [RunsWaiting.parse(event.payload).personId],
    email: (payload) => { const p = RunsWaiting.parse(payload); return p.mail && { ...p, ...p.mail }; },
    eligible: async (tx, who, event) => {
      const lift = RunsWaiting.parse(event.payload).why === "lift";
      if (lift && (await stoppedIn(tx, [event.spaceId!])).size) return false;
      return (await waitingRuns(tx, event.spaceId!, lift)).some((x) => x.deciders.includes(who.user.id));
    },
    render: (event) => {
      const p = RunsWaiting.parse(event.payload), one = p.runs === 1;
      const href = p.runId ? `/aidlc/requests/${p.runId}` : "/aidlc/decisions";
      if (p.why === "new") {
        const late = !p.late ? "" : one ? " It waited past its time." : ` ${p.late} of them waited past their time.`;
        return { title: one ? "A request waits for your decision" : `${p.runs} requests wait for your decision`, body: `You may decide on ${one ? "it" : "them"} now, in ${p.project}.${late}`, href };
      }
      return {
        title: one ? "A paused request waits for your decision" : `${p.runs} paused requests wait for your decision`,
        body: `AI is on again in ${p.project}. ${one ? "A request it had paused waits" : `${p.runs} requests it had paused wait`} for you.`,
        href,
      };
    },
    letter: (event) => {
      const p = RunsWaiting.parse(event.payload), one = p.runs === 1, what = one ? "1 request" : `${p.runs} requests`, late = !p.late ? [] : [one ? "It waited past its time." : `${p.late} of them waited past their time.`];
      const heading = p.why === "lift" ? "Lights on, and your move" : one ? "A request is waiting for you" : "A small pile is waiting for you";
      const text = p.why === "lift" ? [`AI is on again. ${what} it had paused ${one ? "waits" : "wait"} for your decision.`] : [`You may decide on ${what} now.`, ...late];
      return { picture: p.why === "lift" ? "office" : "team", heading, subject: heading, text, about: { title: what, where: p.project }, button: one ? "Open the request" : "Open the decisions" };
    },
  }, {
    ...base, type: "aidlc.ai_stopped", category: "system", schema: Stopped, visible: inSpace,
    audience: async (tx, _ctx, event) => but((await people(tx, event.spaceId!, adminRoleIds)).project.members.map((m) => m.person), byOf(Stopped.parse(event.payload))),
    eligible: async (tx, _who, event) => {
      const p = Stopped.parse(event.payload);
      const [x] = await tx.select({ at: aidlcProjects.killedAt }).from(aidlcProjects).where(eq(aidlcProjects.id, p.projectId));
      return x?.at?.getTime() === p.at;
    },
    render: (event) => {
      const p = Stopped.parse(event.payload);
      return { title: "AI stopped in your project", body: `${p.byName} stopped AI in ${p.project}. Runs pause where they are and finished work is kept.`, href: `/aidlc/projects/${p.projectId}` };
    },
    letter: (event) => { const p = Stopped.parse(event.payload); return { picture: "gate", heading: "The office went quiet", subject: "The office went quiet: AI stopped in your project", text: [`${p.byName} stopped AI in this project. Runs pause where they are and finished work is kept.`], about: { title: p.project }, button: "Open the project" }; },
  }, {
    ...base, type: "aidlc.ai_stopped_everywhere", category: "system", schema: AllStopped, visible: anywhere,
    // One notice per person however many of their projects stopped.
    audience: async (tx, _ctx, event) => {
      const at = await allProjectSpaces(tx);
      const members = at.length ? await tx.selectDistinct({ id: users.id }).from(spaceMembers).innerJoin(users, eq(users.id, spaceMembers.userId)).innerJoin(spaces, eq(spaces.id, spaceMembers.spaceId))
        .where(and(inArray(spaceMembers.spaceId, at), inArray(spaceMembers.role, AIDLC_ROLES), eq(users.isActive, true), ne(spaces.status, "archived"))) : [];
      return but([...(await adminRoleIds(tx)), ...members.map((x) => x.id)], byOf(AllStopped.parse(event.payload)));
    },
    eligible: async (tx, _who, event) => {
      const [x] = await tx.select({ at: aidlcOrg.killedAt }).from(aidlcOrg);
      return x?.at?.getTime() === AllStopped.parse(event.payload).at;
    },
    render: (event) => ({ title: "AI stopped in every project", body: `${AllStopped.parse(event.payload).byName} stopped AI in every project. Runs pause where they are and finished work is kept.`, href: "/aidlc" }),
    letter: (event) => ({ picture: "gate", heading: "Lights out in the whole office", subject: "Lights out: AI stopped in every project", text: [`${AllStopped.parse(event.payload).byName} stopped AI in every project. Runs pause where they are and finished work is kept.`], button: "Open New Order" }),
  }, {
    ...base, type: "aidlc.request_stopped", category: "activity", schema: RequestStopped, visible: inSpace,
    audience: async (tx, _ctx, event) => { const run = await runOf(tx, RequestStopped.parse(event.payload).runId); return run ? but([run.requester], [run.stoppedBy ?? ""]) : []; },
    // Still paused by that same stop: once it goes on, or is closed, there is nothing left to tell.
    eligible: async (tx, _who, event) => {
      const p = RequestStopped.parse(event.payload), run = await runOf(tx, p.runId);
      return run?.stage === "parked" && run.parkCause === "stopped" && run.at === p.at;
    },
    render: (event) => {
      const p = RequestStopped.parse(event.payload);
      return { title: "Your request was stopped", body: `${p.byName} stopped #${p.number} ${p.title}, in ${p.project}. Finished work is kept. A Product Owner or an Admin can let it go on.`, href: `/aidlc/requests/${p.runId}` };
    },
    letter: (event) => { const p = RequestStopped.parse(event.payload); return { picture: "gate", heading: "Your request is on a break", subject: `Your request was stopped (#${p.number})`, text: [`${p.byName} stopped it. Finished work is kept, and a Product Owner or an Admin can let it go on.`], about: about(p), button: "Open the request" }; },
  }, {
    ...base, type: "aidlc.live_down", category: "system", schema: LiveDown, visible: inSpace,
    // Whoever may roll it back or see to the computer: the project's Product Owners and the app's Admins.
    audience: async (tx, _ctx, event) => but((await people(tx, event.spaceId!, adminRoleIds)).project.members.filter((m) => m.roles.some((x) => x === "Owner" || x === "Admin")).map((m) => m.person), []),
    // Still the same stop: once it answers again there is nothing left to tell.
    eligible: async (tx, _who, event) => {
      const p = LiveDown.parse(event.payload);
      const [x] = await tx.select({ c: aidlcProjects.liveCheck }).from(aidlcProjects).where(eq(aidlcProjects.id, p.projectId));
      return Boolean(x?.c && !x.c.ok && x.c.since === p.since);
    },
    render: (event) => {
      const p = LiveDown.parse(event.payload);
      return { title: "The live app is down", body: DOWN_BODY[p.why](p), href: p.runId ? `/aidlc/requests/${p.runId}` : `/aidlc/projects/${p.projectId}` };
    },
    letter: (event) => { const p = LiveDown.parse(event.payload); return { picture: "gate", heading: "The live app needs a hand", subject: "The live app is down", text: [DOWN_BODY[p.why](p)], about: { title: p.project }, button: "See what happened" }; },
  }, {
    ...base, type: "aidlc.daily_digest", category: "activity", schema: Digest, visible: anywhere,
    audience: async (_tx, _ctx, event) => [Digest.parse(event.payload).personId],
    personal: digestFor,
    render: (event) => {
      const p = Digest.parse(event.payload);
      const many = p.rest.length === 1 ? "project" : "projects";
      const more = p.rest.length ? [p.projects.length ? `And news in ${p.rest.length} more ${many}.` : `News in ${p.rest.length} ${many}.`] : [];
      return { title: "Your daily AI-DLC summary", body: [...p.projects.map(lineText), ...more].join(" "), href: p.runId ? `/aidlc/requests/${p.runId}` : "/aidlc/requests" };
    },
    letter: (event) => {
      const p = Digest.parse(event.payload), more = p.rest.length === 1 ? "1 more project has news." : `${p.rest.length} more projects have news.`;
      return { picture: "office", heading: "Good morning from the office", subject: "Good morning: your daily summary", text: ["Here is what happened since the last summary.", ...p.projects.map(lineText), ...(p.rest.length ? [p.projects.length ? more : more.replace(" more", "")] : [])], button: "Open the requests" };
    },
  }];
}
