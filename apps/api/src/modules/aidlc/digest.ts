import { and, eq, gt, inArray, or, sql } from "drizzle-orm";
import { jakartaDayStart } from "@starterkit/shared/aidlc/caps";
import { readText } from "@starterkit/shared/aidlc/event-texts";
import { EVENT_TITLES, parseTitle, type EventTitleKey } from "@starterkit/shared/aidlc/event-titles";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { rolesAt, viewerCode } from "@starterkit/shared/aidlc/members";
import type { RunRecord } from "@starterkit/shared/aidlc/store";
import type { db, InTx } from "../../kernel/db";
import { ApiError, errorDetail } from "../../kernel/errors";
import { boss, type JobHandler, QUEUES } from "../../kernel/jobs";
import { log } from "../../kernel/log";
import { activity } from "../audit";
import { eventSubject, firstTime, notificationDefinition, notificationEvents, notify } from "../notifications";
import { isSpaceArchived, withSpace } from "../spaces";
import { adminRoleIds, allProjectSpaces } from "./app-admin";
import { type Digest, DIGEST_PROJECTS_MAX, type DigestLine, NOTICES_FROM, stoppedIn } from "./notice-types";
import { aidlcProjects as p, aidlcRunEvents as ev, aidlcRuns as r } from "./schema";
import { people } from "./service";

/**
 * The daily summary (PRD 12.4, owner's decision of 23 Dec 2026): what did not need anyone at once, one notification per
 * person per day at 08:00 Asia/Jakarta, nothing when there is nothing new. Read from the runs' own events and the
 * activity log. What is new is what no earlier summary of that person reported (its payload's `seen`: the last event of
 * each run), not what falls between two times: an event saved long after the moment it carries is in the next one. Only
 * live runs: a simulated one never sends email. Nothing from before notifications were first looked for (NOTICES_FROM).
 */
export const DIGEST_CRON = "0 8 * * *";
const HOUR = 3_600_000, DAY = 24 * HOUR, TYPE = "aidlc.daily_digest";
/** How old news may be: a weekend with the worker off is caught up, a new member doesn't get a project's history. */
const REACH = 7 * DAY;
/** One summary's runs per project and its size at most (`notify` takes 8 KB); what doesn't fit is in the next one. */
const RUNS_MAX = 150, BYTES_MAX = 7_500;
/** The latest 08:00 Asia/Jakarta at or before `now`: the morning a summary belongs to, also when the job runs late. */
export const digestEnd = (now: number) => jakartaDayStart(now - 8 * HOUR) + 8 * HOUR;
/** That morning's date in Jakarta (08:00 there is 01:00 UTC the same day). */
const dayOf = (end: number) => new Date(end).toISOString().slice(0, 10);

/** What each event says of its run. A run counts once, by the last of its outcomes not reported yet. */
/** Null: a closed request opened again (PRD 1.38), or one whose release was asked again (PRD 19.6), is no longer an outcome to tell. */
const OUTCOME: Partial<Record<EventTitleKey, "added" | "released" | "rolledBack" | "closed" | null>> = {
  merged: "added", live: "released", rolledBack: "rolledBack", g1Rejected: "closed", g2Rejected: "closed", parkedClosed: "closed", requestReopened: null, releaseAsked: null,
};
const RETRIED: readonly EventTitleKey[] = ["stepRetried", "stepInterrupted", "ciFailed"];
/**
 * "Step interrupted, cost unknown" is said of every step whose cost nobody knows. Only one whose worker died was tried
 * again; one a person cut off did not fail, and one that ended without an answer stopped its run.
 */
const onlyCost = (e: RunEvent) => e.title === EVENT_TITLES.stepInterrupted && !readText(e.text).some((x) => typeof x === "object" && "key" in x && x.key === "interrupted");
/** "CI failed (n/max)" carries numbers, so it is matched by its start. */
const TITLES = [...(Object.keys(OUTCOME) as EventTitleKey[]), ...RETRIED].filter((k) => k !== "ciFailed").map((k) => EVENT_TITLES[k] as string);
const title = sql<string>`${ev.event}->>'title'`;

/** What a person's earlier summaries reported in one space: the last Stop AI lift, and per run number the last event. */
type Seen = { lift: number; runs: Map<number, number> };
type News = { line: DigestLine; runs: string[]; since: number; seen: [string, number, string] };
type Reported = { spaces: Map<string, Seen>; until: number };
type Failed = (what: string, e: unknown) => void;

/** These runs' news events. Asked for the runs saved lately only, so they are read by the primary key, not the whole table. */
export const newsOf = (tx: InTx, runIds: string[], from: Date) => tx.select({ runId: ev.runId, event: ev.event }).from(ev)
  .where(and(inArray(ev.runId, runIds), gt(ev.at, from), or(inArray(title, TITLES), sql`${title} like 'CI failed (%'`))).orderBy(ev.runId, ev.seq);

/** One project's news per person: the runs they sent or may decide on, and Stop AI lifted by someone else. */
async function projectNews(on: typeof db, spaceId: string, now: number, from: Date, reportedTo: (person: string) => Reported | undefined, failed: Failed): Promise<Map<string, News>> {
  return withSpace({ spaceIds: [spaceId], userId: null }, async (tx) => {
    const out = new Map<string, News>();
    const [own] = await tx.select({ id: p.id, name: p.name }).from(p).where(eq(p.spaceId, spaceId));
    if (!own || (await isSpaceArchived(tx, spaceId))) return out;
    const { project } = await people(tx, spaceId, adminRoleIds);
    const byRun = new Map<string, { event: RunEvent; key: EventTitleKey | undefined }[]>();
    const moved = await tx.select({ id: r.id }).from(r).where(and(eq(r.spaceId, spaceId), eq(r.source, "live"), gt(r.updatedAt, from)));
    for (const x of moved.length ? await newsOf(tx, moved.map((y) => y.id), from) : []) {
      const event = x.event as RunEvent;
      if (onlyCost(event)) continue;
      byRun.set(x.runId, [...(byRun.get(x.runId) ?? []), { event, key: parseTitle(event.title)?.key }]);
    }
    const runs = byRun.size ? await tx.select({ id: r.id, record: r.record }).from(r).where(inArray(r.id, [...byRun.keys()])) : [];
    // "AI turned on again" is said only while it is on, by the project's switch and the organisation's.
    const lifts = (await stoppedIn(tx, [spaceId])).size ? [] : await tx.select({ at: activity.at, actorId: activity.actorId }).from(activity).where(and(gt(activity.at, from),
      or(and(eq(activity.action, "aidlc.kill_lift"), eq(activity.targetId, own.id)), eq(activity.action, "aidlc.kill_org_lift"))));
    for (const { person } of project.members) {
      try {
        if (!rolesAt(project, person, now).length) continue;
        const had = reportedTo(person), until = had?.until ?? 0, seen = had?.spaces.get(spaceId);
        const lift = Math.max(0, ...lifts.filter((l) => l.actorId !== person && l.at.getTime() > Math.max(until, seen?.lift ?? 0)).map((l) => l.at.getTime()));
        const line: DigestLine = { spaceId, project: own.name.slice(0, 100), added: 0, released: 0, rolledBack: 0, closed: 0, retried: 0, aiOn: lift > 0 };
        const told: string[] = [], marks: string[] = [];
        let since = lift || Infinity;
        for (const x of runs) {
          if (told.length >= RUNS_MAX) break;
          const run = (x.record as RunRecord).run;
          // The request's sender, and whoever may decide on it (`viewerCode`: the Product Owner, the app's Admin).
          if (run.requester !== person && "code" in viewerCode(project, person, "g1", run, now)) continue;
          const fresh = byRun.get(x.id)!.filter((e) => e.event.seq > (seen?.runs.get(run.id) ?? 0) && e.event.at > until);
          const last = fresh.findLast((e) => e.key && e.key in OUTCOME);
          const outcome = last && last.event.person !== person ? OUTCOME[last.key!] ?? null : null;
          const retried = fresh.filter((e) => e.key && RETRIED.includes(e.key)).length;
          if (!outcome && !retried) continue;
          if (outcome) line[outcome]++;
          line.retried += retried;
          told.push(x.id);
          marks.push(`${run.id}:${fresh.at(-1)!.event.seq}`);
          since = Math.min(since, fresh[0]!.event.at);
        }
        if (told.length || lift) out.set(person, { line, runs: told, since, seen: [spaceId, lift, marks.join(",")] });
      } catch (e) { failed(`${spaceId}:${person}`, e); }
    }
    return out;
  }, on);
}

/**
 * What each person's summaries reported so far, from those still within reach. One that can't be read any more counts as
 * having told everything up to the moment it was made (`until`): that person's news goes on from there, nobody else's stops.
 */
async function reported(on: typeof db, now: number): Promise<Map<string, Reported>> {
  const def = notificationDefinition(TYPE)!;
  const rows = await withSpace({ spaceIds: [], userId: null }, (tx) => tx.select().from(notificationEvents)
    .where(and(eq(notificationEvents.type, TYPE), gt(notificationEvents.createdAt, new Date(now - REACH - DAY)))), on);
  const all = new Map<string, Reported>();
  for (const e of rows) {
    const theirs = all.get(e.subjectId) ?? { spaces: new Map<string, Seen>(), until: 0 }, mine = theirs.spaces;
    all.set(e.subjectId, theirs);
    let seen: Digest["seen"] = [];
    try { seen = (eventSubject(def, e).payload as Digest).seen; }
    catch { theirs.until = Math.max(theirs.until, e.createdAt.getTime()); log.error({ event: e.id }, "aidlc: a stored daily summary could not be read"); }
    for (const [spaceId, lift, marks] of seen) {
      const x = mine.get(spaceId) ?? { lift: 0, runs: new Map<number, number>() };
      mine.set(spaceId, x);
      x.lift = Math.max(x.lift, lift);
      for (const m of marks ? marks.split(",") : []) {
        const [run, seq] = m.split(":").map(Number) as [number, number];
        x.runs.set(run, Math.max(x.runs.get(run) ?? 0, seq));
      }
    }
  }
  return all;
}

/** The summary of these projects, the ones waiting longest first until it is full; the others are in the next one. */
function summaryOf(personId: string, news: News[]): Digest {
  const build = (all: News[]): Digest => {
    const named = [...all].sort((a, b) => a.line.project.localeCompare(b.line.project) || a.line.spaceId.localeCompare(b.line.spaceId)), runs = all.flatMap((x) => x.runs);
    return {
      personId, projects: named.slice(0, DIGEST_PROJECTS_MAX).map((x) => x.line), rest: named.slice(DIGEST_PROJECTS_MAX).map((x) => x.line.spaceId),
      runId: runs.length === 1 && !all.some((x) => x.line.aiOn) ? runs[0]! : null, seen: all.map((x) => x.seen),
    };
  };
  const taken: News[] = [];
  for (const x of [...news].sort((a, b) => a.since - b.since)) {
    if (taken.length && Buffer.byteLength(JSON.stringify(build([...taken, x]))) > BYTES_MAX) break;
    taken.push(x);
  }
  return build(taken);
}

/**
 * Sends the summaries that are due; returns how many this call sent. Any number of workers may run it, any number of
 * times. A project or a person that fails doesn't keep the others from theirs: it is logged, and thrown at the end so the
 * job is tried again; what was not reported stays new. `stopped`: a worker that shuts down leaves the rest to that retry too.
 */
export async function sendDigests(on: typeof db, now: number = Date.now(), stopped = () => false): Promise<number> {
  await boss();
  const goOn = () => { if (stopped()) throw new Error("The worker is stopping; the daily summary goes on when its job runs again."); };
  const day = dayOf(digestEnd(now)), news = new Map<string, News[]>();
  let sent = 0, failures = 0;
  const failed: Failed = (what, e) => { failures++; log.error({ what, err: errorDetail(e) }, "aidlc: part of the daily summary failed"); };
  const from = new Date(Math.max(now - REACH, (await firstTime(on, NOTICES_FROM)).getTime()));
  const before = await reported(on, now);
  for (const spaceId of await allProjectSpaces(on)) {
    goOn();
    try {
      for (const [person, x] of await projectNews(on, spaceId, now, from, (id) => before.get(id), failed)) news.set(person, [...(news.get(person) ?? []), x]);
    } catch (e) { failed(spaceId, e); }
  }
  for (const [personId, all] of news) {
    goOn();
    try {
      const { created } = await withSpace({ spaceIds: [], userId: null }, (tx) => notify(tx, null, { type: TYPE, eventKey: `${personId}:${day}`, subjectId: personId, payload: summaryOf(personId, all) }), on);
      if (created) sent++;
    } catch (e) {
      // This person has today's already (another worker, a retry): what is new since is in tomorrow's.
      if (!(e instanceof ApiError && e.code === "duplicate")) failed(personId, e);
    }
  }
  if (failures) throw new Error(`${failures} parts of the daily summary failed; ${sent} summaries were sent.`);
  return sent;
}

export const digestHandlers = (on: typeof db, stopped = () => false): Record<typeof QUEUES.aidlcDigest, JobHandler> => ({
  [QUEUES.aidlcDigest]: async () => { log.info({ sent: await sendDigests(on, Date.now(), stopped) }, "aidlc: daily summaries"); },
});
