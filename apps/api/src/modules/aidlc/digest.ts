import { and, desc, eq, gt, inArray, lte, ne, or, sql } from "drizzle-orm";
import { jakartaDayStart } from "@starterkit/shared/aidlc/caps";
import { EVENT_TITLES, parseTitle, type EventTitleKey } from "@starterkit/shared/aidlc/event-titles";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { rolesAt, viewerCode } from "@starterkit/shared/aidlc/members";
import type { RunRecord } from "@starterkit/shared/aidlc/store";
import type { db } from "../../kernel/db";
import { ApiError } from "../../kernel/errors";
import { type JobHandler, QUEUES } from "../../kernel/jobs";
import { log } from "../../kernel/log";
import { activity } from "../audit";
import { notificationEvents, notify } from "../notifications";
import { isSpaceArchived, withSpace } from "../spaces";
import { allProjectSpaces } from "./app-admin";
import { DIGEST_PROJECTS_MAX, type DigestLine } from "./notice-types";
import { aidlcProjects as p, aidlcRunEvents as ev, aidlcRuns as r } from "./schema";
import { people } from "./service";

/**
 * The daily summary (PRD 12.4, owner's decision of 23 Dec 2026): what did not need anyone at once, one notification per
 * person per day at 08:00 Asia/Jakarta, nothing when there is nothing new. Read from the runs' own events and the
 * activity log, never kept twice.
 */
export const DIGEST_CRON = "0 8 * * *";
const HOUR = 3_600_000, DAY = 24 * HOUR;
/** How far back a summary reaches when none went out since (a weekend with the worker off). */
const REACH = 7 * DAY;
/** The latest 08:00 Asia/Jakarta at or before `now`: where a summary's window ends, also when the job runs late. */
export const digestEnd = (now: number) => jakartaDayStart(now - 8 * HOUR) + 8 * HOUR;
/** That morning's date in Jakarta (08:00 there is 01:00 UTC the same day). */
const dayOf = (end: number) => new Date(end).toISOString().slice(0, 10);
const endOf = (day: string) => Date.parse(`${day}T01:00:00Z`);

/** What each event says of its run. A run counts once, by the last of its outcomes in the window. */
const OUTCOME: Partial<Record<EventTitleKey, "added" | "released" | "rolledBack" | "closed">> = {
  merged: "added", live: "released", rolledBack: "rolledBack", g1Rejected: "closed", g2Rejected: "closed", parkedClosed: "closed",
};
const RETRIED: readonly EventTitleKey[] = ["stepRetried", "stepInterrupted", "ciFailed"];
/** "CI failed (n/max)" carries numbers, so it is matched by its start. */
const TITLES = [...(Object.keys(OUTCOME) as EventTitleKey[]), ...RETRIED].filter((k) => k !== "ciFailed").map((k) => EVENT_TITLES[k] as string);
const title = sql<string>`${ev.event}->>'title'`;

type News = { line: DigestLine; runs: string[] };
/** One project's news per person: its runs they sent or may decide on, and Stop AI lifted by someone else. */
async function projectNews(on: typeof db, spaceId: string, end: number, since: (person: string) => number): Promise<Map<string, News>> {
  return withSpace({ spaceIds: [spaceId], userId: null }, async (tx) => {
    const out = new Map<string, News>();
    const [own] = await tx.select({ id: p.id, name: p.name }).from(p).where(eq(p.spaceId, spaceId));
    if (!own || (await isSpaceArchived(tx, spaceId))) return out;
    const { project } = await people(tx, spaceId);
    const window = [gt(ev.at, new Date(end - REACH)), lte(ev.at, new Date(end))];
    const events = (await tx.select({ runId: ev.runId, event: ev.event }).from(ev).innerJoin(r, eq(r.id, ev.runId))
      .where(and(eq(ev.spaceId, spaceId), ne(r.source, "recorded"), ...window, or(inArray(title, TITLES), sql`${title} like 'CI failed (%'`))).orderBy(ev.runId, ev.seq))
      .map((x) => ({ runId: x.runId, event: x.event as RunEvent, key: parseTitle((x.event as RunEvent).title)?.key }));
    const ids = [...new Set(events.map((e) => e.runId))];
    const runs = ids.length ? await tx.select({ id: r.id, record: r.record }).from(r).where(inArray(r.id, ids)) : [];
    const lifts = await tx.select({ at: activity.at, actorId: activity.actorId }).from(activity).where(and(gt(activity.at, new Date(end - REACH)), lte(activity.at, new Date(end)),
      or(and(eq(activity.action, "aidlc.kill_lift"), eq(activity.targetId, own.id)), eq(activity.action, "aidlc.kill_org_lift"))));
    const now = Date.now();
    for (const { person } of project.members) {
      if (!rolesAt(project, person, now).length) continue;
      const from = since(person);
      const line: DigestLine = { spaceId, project: own.name.slice(0, 200), added: 0, released: 0, rolledBack: 0, closed: 0, retried: 0, aiOn: lifts.some((l) => l.at.getTime() > from && l.actorId !== person) };
      const told: string[] = [];
      for (const x of runs) {
        const run = (x.record as RunRecord).run;
        // The request's sender, and whoever may decide on it (`viewerCode`: the Product Owner, the app's Admin).
        if (run.requester !== person && "code" in viewerCode(project, person, "g1", run, now)) continue;
        const mine = events.filter((e) => e.runId === x.id && e.event.at > from);
        const last = mine.findLast((e) => e.key && OUTCOME[e.key]);
        const outcome = last && last.event.person !== person ? OUTCOME[last.key!]! : null;
        const retried = mine.filter((e) => e.key && RETRIED.includes(e.key)).length;
        if (outcome) line[outcome]++;
        line.retried += retried;
        if (outcome || retried) told.push(x.id);
      }
      if (told.length || line.aiOn) out.set(person, { line, runs: told });
    }
    return out;
  }, on);
}

/** Sends the summaries that are due; returns how many this call sent. Any number of workers may run it, any number of times. */
export async function sendDigests(on: typeof db, now: number = Date.now()): Promise<number> {
  const end = digestEnd(now), day = dayOf(end);
  // Each person's last summary: the next one starts where it ended, so a missed morning is not lost.
  const last = new Map((await withSpace({ spaceIds: [], userId: null }, (tx) => tx.selectDistinctOn([notificationEvents.subjectId], { person: notificationEvents.subjectId, key: notificationEvents.eventKey })
    .from(notificationEvents).where(and(eq(notificationEvents.type, "aidlc.daily_digest"), gt(notificationEvents.createdAt, new Date(end - REACH)))).orderBy(notificationEvents.subjectId, desc(notificationEvents.eventKey)), on))
    .map((x) => [x.person, endOf(x.key.slice(-10))] as const));
  const since = (person: string) => Math.max(end - REACH, last.get(person) ?? 0);
  const news = new Map<string, News[]>();
  for (const spaceId of await allProjectSpaces(on)) {
    for (const [person, x] of await projectNews(on, spaceId, end, since)) news.set(person, [...(news.get(person) ?? []), x]);
  }
  let sent = 0;
  for (const [personId, all] of news) {
    const projects = all.map((x) => x.line).sort((a, b) => a.project.localeCompare(b.project) || a.spaceId.localeCompare(b.spaceId));
    const runs = all.flatMap((x) => x.runs);
    const payload = { personId, projects: projects.slice(0, DIGEST_PROJECTS_MAX), more: Math.max(0, projects.length - DIGEST_PROJECTS_MAX), runId: runs.length === 1 && !projects.some((x) => x.aiOn) ? runs[0]! : null };
    try {
      const { created } = await withSpace({ spaceIds: [], userId: null }, (tx) => notify(tx, null, { type: "aidlc.daily_digest", eventKey: `${personId}:${day}`, subjectId: personId, payload }), on);
      if (created) sent++;
    } catch (e) {
      // Another worker sent this person's summary first, from a slightly different reading: theirs stands.
      if (!(e instanceof ApiError && e.code === "duplicate")) throw e;
    }
  }
  return sent;
}

export const digestHandlers = (on: typeof db): Record<typeof QUEUES.aidlcDigest, JobHandler> => ({
  [QUEUES.aidlcDigest]: async () => { log.info({ sent: await sendDigests(on) }, "aidlc: daily summaries"); },
});
