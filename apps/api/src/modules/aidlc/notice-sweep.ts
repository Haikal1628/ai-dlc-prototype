import { and, desc, eq, gte, inArray, ne, or, sql } from "drizzle-orm";
import { GATE } from "@starterkit/shared/aidlc/home";
import { type LiveCheck, liveDown } from "@starterkit/shared/aidlc/live-check";
import type { RunState } from "@starterkit/shared/aidlc/run";
import type { RunRecord } from "@starterkit/shared/aidlc/store";
import type { db, InTx } from "../../kernel/db";
import { ApiError, errorDetail } from "../../kernel/errors";
import { boss } from "../../kernel/jobs";
import { log } from "../../kernel/log";
import { activity } from "../audit";
import { eventSubject, firstTime, notificationDefinition, notificationEvents as events, notificationItems as items, notify } from "../notifications";
import { spaces, withSpace } from "../spaces";
import { users } from "../users";
import { allProjectSpaces } from "./app-admin";
import { causedBy, decidersOrNone, NOTICES_FROM, OVERDUE, RunsWaiting, waitingRuns } from "./notice-types";
import { notifyGateOverdue } from "./notifications";
import { aidlcOrg, aidlcProjects as p, aidlcRuns as r } from "./schema";
import { teamsOf } from "./teams";

/**
 * Who must know now (F-A12), read from what is already stored: the runs waiting on a person, a gate past its time, Stop
 * AI and its lift. The worker looks every SWEEP_MS and makes the notices that are missing, each under its event key, so
 * nothing is told twice however often or on however many workers it runs. Saving a run and the two Stop AI switches know
 * nothing of it: a notice that fails, is slow or finds the queue down can never stop, delay or undo them; it is made on a
 * later look. What was there before the installation's first look (NOTICES_FROM) goes to the inbox only.
 */
const SWEEP_MS = 15_000;
/** Someone who may decide only since the wait began (a role given, a permission turned on) is looked for once a minute. */
const NEWCOMERS_EVERY = 4;
/** What failed and was logged already. */
const failedOnce = new Set<string>();
type Todo = { what: string; run: (tx: InTx) => Promise<unknown> };
type Look = { newcomers: boolean; stopped: () => boolean };

const told = async (tx: InTx, type: string, keys: string[]) => new Set(keys.length
  ? (await tx.select({ key: events.eventKey }).from(events).where(and(eq(events.type, type), inArray(events.eventKey, keys)))).map((x) => x.key) : []);
const nameOf = async (tx: InTx, id: string | null) => ((id && (await tx.select({ name: users.name }).from(users).where(eq(users.id, id)))[0]?.name) || "An Admin").slice(0, 200);
/** When the app made this id (UUIDv7), by the clock the runs are stamped with; the database's own can be a second off. */
const madeAt = (id: string) => parseInt(id.replaceAll("-", "").slice(0, 12), 16);
const quietIf = (yes: boolean) => (yes ? { quiet: true as const } : {});
const run = sql`${r.record}->'run'`;
/** How many runs a grouped notice names; `late` says which are past their time. */
const count = (runs: { id: string; late: boolean }[]) => ({ runs: runs.length, late: runs.filter((x) => x.late).length, runId: runs.length === 1 ? runs[0]!.id : null });

type Counted = { id: string; number: number; source: string; late: boolean };
const numbers = (list: string) => new Set(list.split(",").filter(Boolean).map(Number));
/** A grouped notice as stored. `covers` and `own` null: it can't be read any more; it told, but not which runs. */
type Group = { id: string; projectId: string; personId: string; pending: boolean; lift: string | null; covers: Set<number> | null; own: Set<number> | null };
/** The first id made at `ms`, for a range of ids (UUIDv7). */
const idFrom = (ms: number) => { const h = (Number.isFinite(ms) ? Math.max(0, Math.trunc(ms)) : 0).toString(16).padStart(12, "0"); return `${h.slice(0, 8)}-${h.slice(8)}-7000-8000-000000000000`; };
/** An hour more than any two machines' clocks are apart. */
const MARGIN_MS = 3_600_000;
/** These projects' grouped notices since `since`, oldest first. One that can't be read stops nothing: logged by its id only. */
async function groupsOf(tx: InTx, projectIds: string[], since: number): Promise<Group[]> {
  if (!projectIds.length) return [];
  const rows = await tx.select().from(events).where(and(eq(events.type, "aidlc.runs_waiting"), inArray(events.subjectId, projectIds), gte(events.id, idFrom(since - MARGIN_MS)))).orderBy(events.id);
  return rows.map((e) => {
    const base = { id: e.id, projectId: e.subjectId, personId: e.recipientIds[0] ?? "", pending: e.status === "pending" };
    try {
      const x = RunsWaiting.parse(eventSubject(notificationDefinition(e.type)!, e).payload);
      return { ...base, personId: x.personId, lift: x.lift, covers: numbers(x.covers), own: numbers(x.own) };
    } catch {
      if (!failedOnce.has(e.id)) log.error({ event: e.id }, "aidlc: a stored notice could not be read; it counts as told");
      failedOnce.add(e.id);
      return { ...base, lift: null, covers: null, own: null };
    }
  });
}
/** Whether this notice is of `lift`; one that can't be read, if it is newer. */
const ofLift = (g: Group, lift: string) => (g.covers ? g.lift === lift : g.id > lift);

/** One project's waits that were told already, for `newcomersIn`. */
type Settled = {
  project: { id: string; spaceId: string }; settled: { id: string; key: string; at: number; late?: unknown }[];
  /** The last Stop AI lift, and its runs once someone was told of them. */
  lift: string | null; together: Set<string>;
  group: (t: InTx, eventKey: string, personId: string, why: "lift" | "new", runs: Counted[]) => Promise<unknown>;
};
/** A person whose grouped notices were dropped this often in a row, each time they were delivered, is not tried again. */
const DROPPED_MAX = 5;
/**
 * Who may decide and was not told: they may only since (a role given, a permission turned on, a role lent), or could not
 * see it when it was delivered. One notice for all of a project's runs that wait for them, those past their time too. Told
 * is who has the item in their inbox, or is named by a notice still being delivered; not who was meant to get it.
 * Everything is read at once, without the runs' logs; only a project with such a person costs a transaction.
 */
async function newcomersIn(tx: InTx, all: Settled[]): Promise<[string, Todo][]> {
  const out: [string, Todo][] = [];
  const some = all.filter((x) => x.settled.length || x.together.size), settled = new Map(some.flatMap((x) => x.settled.map((y) => [y.id, y] as const)));
  const ids = [...settled.keys(), ...some.flatMap((x) => [...x.together])];
  if (!ids.length) return out;
  const teams = await teamsOf(tx, some.map((x) => x.project.spaceId));
  const rows = await tx.select({ id: r.id, number: r.number, spaceId: r.spaceId, source: r.source, run: sql<RunState | null>`(${run}) - 'log'::text`, by: sql<unknown[]>`jsonb_path_query_array(${run}, '$.log[*] ? (@.at == $.at).person')` }).from(r).where(inArray(r.id, ids));
  const runs = Map.groupBy(rows, (x) => x.spaceId);
  // The notices first, then who has them: one that is complete here has all its items there.
  const groups = await groupsOf(tx, some.map((x) => x.project.id), Math.min(...rows.map((x) => x.run?.at ?? Infinity)));
  const single = settled.size ? await tx.select({ id: events.id, runId: events.subjectId, type: events.type, key: events.eventKey, to: events.recipientIds, status: events.status }).from(events)
    .where(or(and(eq(events.type, "aidlc.decision_waiting"), inArray(events.eventKey, [...settled.values()].map((x) => x.key))), and(eq(events.type, "aidlc.gate_overdue"), inArray(events.subjectId, [...settled.keys()])))) : [];
  const has = new Set<string>(), noticeIds = [...groups, ...single].map((x) => x.id);
  if (noticeIds.length) for (const x of await tx.select({ e: items.eventId, to: items.recipientId }).from(items).where(inArray(items.eventId, noticeIds))) has.add(`${x.e}:${x.to}`);
  const knows = new Set<string>(), madeFor = new Map<string, string>();
  for (const e of single) {
    if (e.type === "aidlc.decision_waiting") madeFor.set(e.runId, e.id);
    // A gate_overdue of an earlier wait of the same run told nobody of this one.
    else if (Number(e.key.slice(e.key.lastIndexOf(":") + 1)) < settled.get(e.runId)!.at) continue;
    for (const id of e.to) if (e.status === "pending" || has.has(`${e.id}:${id}`)) knows.add(`${e.runId}:${id}`);
  }
  const byProject = Map.groupBy(groups, (g) => g.projectId);

  for (const { project, lift, together, group } of some) {
    const theirs = new Map<string, (Counted & { key: string })[]>(), team = teams.get(project.spaceId)!, mine = byProject.get(project.id) ?? [];
    const got = (g: Group) => g.pending || has.has(`${g.id}:${g.personId}`);
    for (const x of runs.get(project.spaceId) ?? []) {
      const s = settled.get(x.id);
      if (!x.run || (s && s.at !== x.run.at) || (!s && !(lift && together.has(x.id)))) continue; // unreadable, or moved on meanwhile
      for (const id of decidersOrNone(team, x.id, { ...x.run, log: [] })) {
        if (s && (x.by.includes(id) || knows.has(`${x.id}:${id}`))) continue;
        if (mine.some((g) => g.personId === id && got(g) && (s ? g.id > madeFor.get(x.id)! && (g.own?.has(x.number) ?? true) : ofLift(g, lift!) && (g.covers?.has(x.number) ?? true)))) continue;
        theirs.set(id, [...(theirs.get(id) ?? []), { id: x.id, number: x.number, source: x.source, late: Boolean(s?.late), key: s?.key ?? `${lift}:${x.number}` }]);
      }
    }
    for (const [personId, wait] of theirs) {
      const past = mine.filter((g) => g.personId === personId);
      if (past.length - 1 - past.findLastIndex(got) >= DROPPED_MAX) continue;
      // Two workers that read the same make the same key; after one that was dropped, the next has a key of its own.
      const eventKey = `${project.id}:new:${personId}:${past.at(-1)?.id ?? wait.map((x) => x.key).sort()[0]}`;
      out.push([project.spaceId, { what: `${project.id}:new:${personId}`, run: async (t) => {
        try { await group(t, eventKey, personId, "new", wait); }
        // Another worker told them in the same moment.
        catch (e) { if (!(e instanceof ApiError && e.code === "duplicate")) throw e; }
      } }]);
    }
  }
  return out;
}

/** What is missing in every project, by space, from one read of them all. */
async function missing(tx: InTx, spaceIds: string[], from: Date, orgStopped: boolean) {
  const all = await tx.select({ id: p.id, spaceId: p.spaceId, name: p.name, killedAt: p.killedAt, killedBy: p.killedBy, liveCheck: p.liveCheck, space: spaces.status }).from(p)
    .innerJoin(spaces, eq(spaces.id, p.spaceId)).where(inArray(p.spaceId, spaceIds));
  // Nothing waits in an archived project; only its live app goes on.
  const projects = all.filter((x) => x.space !== "archived");
  const rows = await tx.select({
    id: r.id, number: r.number, spaceId: r.spaceId, stage: r.stage, source: r.source, updatedAt: r.updatedAt, at: sql<string>`${run}->>'at'`, cause: sql<string | null>`${run}->>'parkCause'`,
    /** A closed request opened again (PRD 1.38): what paused it first was told then. */
    reopened: sql<boolean>`coalesce(${run}->>'reopenedAt' = ${run}->>'at', false)`,
    /** Someone other than its sender stopped this one request (`stopRun`); null for any other wait. */
    stoppedBy: sql<string | null>`case when ${run}->>'parkCause' = 'stopped' and ${run}->>'reopenedAt' is distinct from ${run}->>'at' then nullif(${run}->>'stoppedBy', ${run}->>'requester') end`,
    escalated: sql<boolean>`${run}->'escalated' = 'true'::jsonb`, busy: sql<boolean>`coalesce(jsonb_typeof(${run}->'applying'), 'null') <> 'null'`,
  }).from(r).where(and(inArray(r.spaceId, projects.map((x) => x.spaceId)), inArray(r.stage, Object.keys(GATE)), ne(r.source, "recorded")));
  const waiting = rows.map((x) => {
    const at = Number(x.at), gate = GATE[x.stage as keyof typeof GATE]!, parked = gate === "parked" && !x.reopened ? OVERDUE[x.cause ?? ""] : undefined;
    // A gate past its time (Q2): escalated, then parked for time.
    const late = parked ?? (x.escalated ? Object.values(OVERDUE).find((g) => g === x.stage) : undefined);
    return { ...x, at, gate, key: `${x.id}:${gate}:${at}`, quiet: x.updatedAt <= from || x.source !== "live", late: late && { gate: late, kind: parked ? "parked" as const : "escalated" as const } };
  });
  const stopKey = (x: { id: string; killedAt: Date | null }) => `${x.id}:${x.killedAt?.getTime()}`;
  const stops = await told(tx, "aidlc.ai_stopped", projects.filter((x) => x.killedAt).map(stopKey));
  const downKey = (x: { id: string; liveCheck: LiveCheck | null }) => `${x.id}:${x.liveCheck?.since}`, downNow = all.filter((x) => liveDown(x.liveCheck, Date.now()));
  const downs = await told(tx, "aidlc.live_down", downNow.map(downKey));
  const decisions = await told(tx, "aidlc.decision_waiting", waiting.map((x) => x.key));
  const stoppedOnes = await told(tx, "aidlc.request_stopped", waiting.filter((x) => x.stoppedBy).map((x) => x.key));
  const lateIds = waiting.filter((x) => x.late).map((x) => x.id);
  const announced = lateIds.length ? await tx.select({ key: events.eventKey }).from(events).where(and(eq(events.type, "aidlc.gate_overdue"), inArray(events.subjectId, lateIds))) : [];
  /** Told already for this wait. Before F-A12 the key carried the moment it was told, a little after the wait began. */
  const lateTold = new Map<string, number>();
  for (const { key } of announced) {
    const cut = key.lastIndexOf(":"), what = key.slice(0, cut);
    lateTold.set(what, Math.max(lateTold.get(what) ?? 0, Number(key.slice(cut + 1))));
  }

  const bySpace = Map.groupBy(waiting, (x) => x.spaceId), todos: [string, Todo][] = [], seen: Settled[] = [];
  // The app people use is down for a while (`live-watch.ts`).
  for (const x of downNow) if (!downs.has(downKey(x))) todos.push([x.spaceId, { what: `${downKey(x)}:live`, run: async (t) => {
    const c = x.liveCheck!, [row] = await t.select({ id: r.id }).from(r).where(and(eq(r.projectId, x.id), eq(r.number, c.run)));
    await notify(t, null, { type: "aidlc.live_down", eventKey: downKey(x), subjectId: x.id, spaceId: x.spaceId,
      payload: { projectId: x.id, project: x.name.slice(0, 200), runId: row?.id ?? null, why: c.why ?? "unhealthy", keys: c.why === "key" ? c.detail : null, since: c.since, ...quietIf(c.since <= from.getTime()) } });
  } }]);
  for (const project of projects) {
    const { spaceId } = project, name = project.name.slice(0, 200), mine = bySpace.get(spaceId) ?? [], todo = { push: (x: Todo) => todos.push([spaceId, x]) };
    if (project.killedAt && !stops.has(stopKey(project))) {
      const at = project.killedAt.getTime(), eventKey = stopKey(project);
      todo.push({ what: eventKey, run: async (t) => notify(t, null, { type: "aidlc.ai_stopped", eventKey, subjectId: project.id, spaceId,
        payload: { projectId: project.id, project: name, by: project.killedBy, byName: await nameOf(t, project.killedBy), at, ...quietIf(at <= from.getTime()) } }) });
    }

    const overdue = mine.filter((x) => x.late && !((lateTold.get(`${x.id}:${x.late.kind}`) ?? 0) >= x.at));
    for (const x of overdue) {
      todo.push({ what: `${x.id}:${x.late!.kind}`, run: async (t) => {
        const [row] = await t.select({ number: r.number, title: r.title }).from(r).where(eq(r.id, x.id));
        if (row) await notifyGateOverdue(t, spaceId, x.at, { runId: x.id, number: row.number, title: row.title.slice(0, 200), ...x.late!, ...quietIf(x.quiet) });
      } });
    }

    // Runs Stop AI parked: not one by one, but once per person when AI is on again (ruling of 23 Dec 2026). Whoever turned
    // it on is told too: only an Admin may decide these runs, so with one Admin nobody else would know that they wait.
    const stopped = Boolean(project.killedAt) || orgStopped, byStop = mine.filter((x) => x.cause === "killSwitch" && x.gate === "parked");
    const [lift] = byStop.length && !stopped ? await tx.select({ id: activity.id }).from(activity)
      .where(or(and(eq(activity.action, "aidlc.kill_lift"), eq(activity.targetId, project.id)), eq(activity.action, "aidlc.kill_org_lift"))).orderBy(desc(activity.id)).limit(1) : [];
    const liftKey = lift ? `${project.id}:${lift.id}:` : null;
    const toldOf = lift ? (await groupsOf(tx, [project.id], Math.min(madeAt(lift.id), ...byStop.map((x) => x.at)))).filter((g) => ofLift(g, lift.id)) : [];
    // Once a lift was told, what it covered is what its notices say (all of it, when one can't be read): a run whose step
    // ended in the stop only later is told by itself. Never by its time against the lift's, which another machine's clock
    // stamped.
    const together = new Set(byStop.filter((x) => stopped || (lift && (!toldOf.length || toldOf.some((g) => g.covers?.has(x.number) ?? true)))).map((x) => x.id));
    const group = (t: InTx, eventKey: string, personId: string, why: "lift" | "new", runs: Counted[], quiet = false) => {
      const list = (all: Counted[]) => all.map((x) => x.number).sort((a, b) => a - b).join(","), covered = runs.filter((x) => together.has(x.id));
      const real = quiet ? [] : runs.filter((x) => x.source === "live");
      return notify(t, null, { type: "aidlc.runs_waiting", eventKey, subjectId: project.id, spaceId, payload: { projectId: project.id, project: name, personId, why,
        lift: covered.length ? lift!.id : null, covers: list(covered), own: list(runs.filter((x) => !together.has(x.id))), ...count(runs), mail: real.length ? count(real) : null } });
    };
    // Everyone's at once, so once one of them exists, whoever has none is for `newcomersIn`.
    if (liftKey && together.size && !toldOf.length) todo.push({ what: liftKey, run: async (t) => {
      const theirs = new Map<string, Counted[]>();
      const at = new Map(byStop.map((x) => [x.id, x.number]));
      for (const x of (await waitingRuns(t, spaceId, true)).filter((y) => together.has(y.id))) for (const id of x.deciders) theirs.set(id, [...(theirs.get(id) ?? []), { ...x, number: at.get(x.id)!, late: false }]);
      for (const [personId, runs] of theirs) await group(t, `${liftKey}${personId}`, personId, "lift", runs, madeAt(lift!.id) <= from.getTime());
    } });

    // One request a person stopped: its sender hears of it when it was someone else, and nobody is asked to decide.
    for (const x of mine.filter((y) => y.stoppedBy && !stoppedOnes.has(y.key))) {
      todo.push({ what: `${x.key}:stopped`, run: async (t) => {
        const [row] = await t.select({ number: r.number, title: r.title }).from(r).where(eq(r.id, x.id));
        if (row) await notify(t, null, { type: "aidlc.request_stopped", eventKey: x.key, subjectId: x.id, spaceId,
          payload: { runId: x.id, number: row.number, title: row.title.slice(0, 200), project: name, byName: await nameOf(t, x.stoppedBy), at: x.at, ...quietIf(x.quiet) } });
      } });
    }

    // A decision waiting: at a gate, an agent's question, parked. Not while an earlier decision is still being applied.
    const own = mine.filter((x) => !together.has(x.id) && (x.gate === "parked" ? x.cause !== "stopped" : !x.busy));
    for (const x of own.filter((y) => !decisions.has(y.key))) {
      todo.push({ what: x.key, run: async (t) => {
        const [row] = await t.select({ number: r.number, record: r.record }).from(r).where(eq(r.id, x.id));
        const now = (row?.record as RunRecord | undefined)?.run;
        if (!row || !now || now.stage !== x.stage || now.at !== x.at) return; // moved on meanwhile
        await notify(t, null, {
          type: "aidlc.decision_waiting", eventKey: x.key, subjectId: x.id, spaceId,
          payload: { runId: x.id, number: row.number, title: now.title.slice(0, 200), project: name, gate: x.gate, at: x.at, by: causedBy(now), ...quietIf(x.quiet) },
        });
      } });
    }

    seen.push({ project, lift: lift?.id ?? null, together: toldOf.length ? together : new Set(), group, settled: own.filter((x) => decisions.has(x.key) && !overdue.includes(x)) });
  }
  return { todos, seen };
}

/**
 * One look at every project. Each notice is a transaction of its own: one that fails is logged and left for a later look.
 * `stopped` is asked before each, so a worker that shuts down waits for one notice at most; the rest is made by the next.
 */
export async function sweepNotices(on: typeof db, { newcomers = true, stopped = () => false }: Partial<Look> = {}): Promise<void> {
  // The queue is started before any transaction, so none waits for it with rows locked.
  await boss();
  const from = await firstTime(on, NOTICES_FROM);
  const attempt = async (what: string, f: () => Promise<unknown>) => {
    if (stopped()) return;
    try { await f(); failedOnce.delete(what); }
    catch (e) { if (!failedOnce.has(what)) log.error({ what, err: errorDetail(e) }, "aidlc: a notice could not be made; tried again shortly"); failedOnce.add(what); }
  };
  const [org] = await on.select().from(aidlcOrg);
  if (org?.killedAt) await attempt("org", () => withSpace({ spaceIds: [], userId: null }, async (tx) => {
    const at = org.killedAt!.getTime(), eventKey = String(at);
    if ((await told(tx, "aidlc.ai_stopped_everywhere", [eventKey])).size) return;
    // No person to point at when an account is gone: the subject is only a key here.
    await notify(tx, null, { type: "aidlc.ai_stopped_everywhere", eventKey, subjectId: org.killedBy ?? Bun.randomUUIDv7(), payload: { by: org.killedBy, byName: await nameOf(tx, org.killedBy), at, ...quietIf(at <= from.getTime()) } });
  }, on));
  await attempt("projects", async () => {
    const spaceIds = await allProjectSpaces(on);
    if (!spaceIds.length) return;
    const all = { spaceIds, userId: null };
    const make = async (todos: [string, Todo][]) => { for (const [spaceId, x] of todos) await attempt(x.what, () => withSpace({ spaceIds: [spaceId], userId: null }, x.run, on)); };
    const { todos, seen } = await withSpace(all, (tx) => missing(tx, spaceIds, from, Boolean(org?.killedAt)), on);
    await make(todos);
    if (newcomers) await attempt("newcomers", async () => make(await withSpace(all, (tx) => newcomersIn(tx, seen), on)));
  });
}

/** The worker's loop: now and every SWEEP_MS, one look at a time. Returns stop, which waits for the notice under way. */
export function startNoticeSweep(on: typeof db, look: (l: Look) => Promise<void> = (l) => sweepNotices(on, l)): () => Promise<void> {
  let running: Promise<void> | null = null, n = 0, ended = false;
  const tick = () => {
    running ??= look({ newcomers: n++ % NEWCOMERS_EVERY === 0, stopped: () => ended })
      .catch((e: unknown) => log.error({ err: errorDetail(e) }, "aidlc: the notice sweep failed")).finally(() => (running = null));
  };
  tick();
  const timer = setInterval(tick, SWEEP_MS);
  return async () => {
    ended = true;
    clearInterval(timer);
    await running;
  };
}
