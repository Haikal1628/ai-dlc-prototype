import { and, desc, eq, inArray, like, ne, or, sql } from "drizzle-orm";
import { GATE } from "@starterkit/shared/aidlc/home";
import type { RunState } from "@starterkit/shared/aidlc/run";
import type { RunRecord } from "@starterkit/shared/aidlc/store";
import type { db, InTx } from "../../kernel/db";
import { ApiError, errorDetail } from "../../kernel/errors";
import { boss } from "../../kernel/jobs";
import { log } from "../../kernel/log";
import { activity } from "../audit";
import { eventSubject, firstTime, foldNotices, notificationDefinition, notificationEvents as events, notify } from "../notifications";
import { spaces, withSpace } from "../spaces";
import { users } from "../users";
import { allProjectSpaces } from "./app-admin";
import { causedBy, decidersIn, NOTICES_FROM, OVERDUE, RunsWaiting, waitingRuns } from "./notice-types";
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

type Counted = { id: string; source: string; late: boolean };
/** One project's waits that were told already, for `newcomersIn`. */
type Settled = {
  project: { id: string; spaceId: string }; settled: { id: string; key: string; at: number; late?: unknown }[];
  /** The runs of a Stop AI lift, and who was told of them. */
  liftKey: string | null; liftTold: Set<string>; together: Set<string>;
  group: (t: InTx, eventKey: string, personId: string, why: "lift" | "new", runs: Counted[]) => Promise<unknown>;
};
/**
 * Who may decide only since (a role given, a permission turned on, a role lent): one notice for all of a project's runs that
 * wait for them, those past their time too. Everything is read at once, without the runs' logs; only a project with such a
 * person costs a transaction.
 */
async function newcomersIn(tx: InTx, all: Settled[]): Promise<[string, Todo][]> {
  const out: [string, Todo][] = [];
  const some = all.filter((x) => x.settled.length || x.liftTold.size), settled = new Map(some.flatMap((x) => x.settled.map((y) => [y.id, y] as const)));
  const ids = [...settled.keys(), ...some.flatMap((x) => (x.liftTold.size ? [...x.together] : []))];
  if (!ids.length) return out;
  const teams = await teamsOf(tx, some.map((x) => x.project.spaceId));
  const rows = await tx.select({ id: r.id, spaceId: r.spaceId, source: r.source, run: sql<RunState | null>`(${run}) - 'log'::text`, by: sql<unknown[]>`jsonb_path_query_array(${run}, '$.log[*] ? (@.at == $.at).person')` }).from(r).where(inArray(r.id, ids));
  const runs = Map.groupBy(rows, (x) => x.spaceId), knows = new Set<string>();
  const before = settled.size ? await tx.select({ runId: events.subjectId, type: events.type, key: events.eventKey, to: events.recipientIds }).from(events)
    .where(or(and(eq(events.type, "aidlc.decision_waiting"), inArray(events.eventKey, [...settled.values()].map((x) => x.key))), and(eq(events.type, "aidlc.gate_overdue"), inArray(events.subjectId, [...settled.keys()])))) : [];
  // A gate_overdue of an earlier wait of the same run told nobody of this one.
  for (const e of before) if (e.type === "aidlc.decision_waiting" || Number(e.key.slice(e.key.lastIndexOf(":") + 1)) >= settled.get(e.runId)!.at) for (const id of e.to) knows.add(`${e.runId}:${id}`);

  for (const { project, liftKey, liftTold, group } of some) {
    const theirs = new Map<string, (Counted & { key: string | null })[]>(), team = teams.get(project.spaceId)!;
    for (const x of runs.get(project.spaceId) ?? []) {
      const s = settled.get(x.id);
      if (!x.run || (s && s.at !== x.run.at)) continue; // unreadable, or moved on meanwhile
      let may: string[] = [];
      try { may = decidersIn(team, { ...x.run, log: [] }); }
      catch (e) { log.error({ run: x.id, err: errorDetail(e) }, "aidlc: who may decide on a run could not be read"); }
      for (const id of may) {
        if (s ? x.by.includes(id) || knows.has(`${x.id}:${id}`) : liftTold.has(id)) continue;
        theirs.set(id, [...(theirs.get(id) ?? []), { id: x.id, source: x.source, late: Boolean(s?.late), key: s?.key ?? null }]);
      }
    }
    for (const [personId, wait] of theirs) out.push([project.spaceId, { what: `${project.id}:new:${personId}`, run: async (t) => {
      const folded = await foldNotices(t, "aidlc.decision_waiting", wait.flatMap((x) => (x.key ? [x.key] : [])), personId), left = wait.filter((x) => !x.key || folded.includes(x.key));
      if (!left.length) return;
      const eventKey = left.some((x) => !x.key) ? `${liftKey}${personId}` : `${project.id}:new:${personId}:${folded[0]}`;
      try { await group(t, eventKey, personId, "new", left); }
      // Another worker told them in the same moment.
      catch (e) { if (folded.length || !(e instanceof ApiError && e.code === "duplicate")) throw e; }
    } }]);
  }
  return out;
}

/** What is missing in every project, by space, from one read of them all. */
async function missing(tx: InTx, spaceIds: string[], from: Date, orgStopped: boolean) {
  const projects = await tx.select({ id: p.id, spaceId: p.spaceId, name: p.name, killedAt: p.killedAt, killedBy: p.killedBy }).from(p)
    .innerJoin(spaces, eq(spaces.id, p.spaceId)).where(and(inArray(p.spaceId, spaceIds), ne(spaces.status, "archived")));
  const rows = await tx.select({
    id: r.id, number: r.number, spaceId: r.spaceId, stage: r.stage, source: r.source, updatedAt: r.updatedAt, at: sql<string>`${run}->>'at'`, cause: sql<string | null>`${run}->>'parkCause'`,
    escalated: sql<boolean>`${run}->'escalated' = 'true'::jsonb`, busy: sql<boolean>`coalesce(jsonb_typeof(${run}->'applying'), 'null') <> 'null'`,
  }).from(r).where(and(inArray(r.spaceId, projects.map((x) => x.spaceId)), inArray(r.stage, Object.keys(GATE)), ne(r.source, "recorded")));
  const waiting = rows.map((x) => {
    const at = Number(x.at), gate = GATE[x.stage as keyof typeof GATE]!, parked = gate === "parked" ? OVERDUE[x.cause ?? ""] : undefined;
    // A gate past its time (Q2): escalated, then parked for time.
    const late = parked ?? (x.escalated ? Object.values(OVERDUE).find((g) => g === x.stage) : undefined);
    return { ...x, at, gate, key: `${x.id}:${gate}:${at}`, quiet: x.updatedAt <= from || x.source !== "live", late: late && { gate: late, kind: parked ? "parked" as const : "escalated" as const } };
  });
  const stopKey = (x: { id: string; killedAt: Date | null }) => `${x.id}:${x.killedAt?.getTime()}`;
  const stops = await told(tx, "aidlc.ai_stopped", projects.filter((x) => x.killedAt).map(stopKey));
  const decisions = await told(tx, "aidlc.decision_waiting", waiting.map((x) => x.key));
  const lateIds = waiting.filter((x) => x.late).map((x) => x.id);
  const announced = lateIds.length ? await tx.select({ key: events.eventKey }).from(events).where(and(eq(events.type, "aidlc.gate_overdue"), inArray(events.subjectId, lateIds))) : [];
  /** Told already for this wait. Before F-A12 the key carried the moment it was told, a little after the wait began. */
  const lateTold = new Map<string, number>();
  for (const { key } of announced) {
    const cut = key.lastIndexOf(":"), what = key.slice(0, cut);
    lateTold.set(what, Math.max(lateTold.get(what) ?? 0, Number(key.slice(cut + 1))));
  }

  const bySpace = Map.groupBy(waiting, (x) => x.spaceId), todos: [string, Todo][] = [], seen: Settled[] = [];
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
    const liftKey = lift ? `${project.id}:${lift.id}:` : null, liftTold = new Set<string>(), covered = new Set<number>();
    for (const e of liftKey ? await tx.select().from(events).where(and(eq(events.type, "aidlc.runs_waiting"), like(events.eventKey, `${liftKey}%`))) : []) {
      liftTold.add(e.eventKey.slice(liftKey!.length));
      for (const n of RunsWaiting.parse(eventSubject(notificationDefinition(e.type)!, e).payload).covers.split(",")) if (n) covered.add(Number(n));
    }
    // Once a lift was told, what it covered is what its notices say: a run whose step ended in the stop only later is told
    // by itself. Never by its time against the lift's, which another machine's clock stamped.
    const together = new Set(byStop.filter((x) => stopped || (lift && (!liftTold.size || covered.has(x.number)))).map((x) => x.id));
    const group = (t: InTx, eventKey: string, personId: string, why: "lift" | "new", runs: Counted[], quiet = false) => {
      const covers = mine.filter((x) => together.has(x.id) && runs.some((y) => y.id === x.id)).map((x) => x.number).sort((a, b) => a - b).join(",");
      const real = quiet ? [] : runs.filter((x) => x.source === "live");
      return notify(t, null, { type: "aidlc.runs_waiting", eventKey, subjectId: project.id, spaceId, payload: { projectId: project.id, project: name, personId, why, covers, ...count(runs), mail: real.length ? count(real) : null } });
    };
    // Everyone's at once, so later "someone was told of this lift" means: whoever wasn't came after it.
    if (liftKey && together.size && !liftTold.size) todo.push({ what: liftKey, run: async (t) => {
      const theirs = new Map<string, Counted[]>();
      for (const x of (await waitingRuns(t, spaceId, true)).filter((y) => together.has(y.id))) for (const id of x.deciders) theirs.set(id, [...(theirs.get(id) ?? []), { ...x, late: false }]);
      for (const [personId, runs] of theirs) await group(t, `${liftKey}${personId}`, personId, "lift", runs, madeAt(lift!.id) <= from.getTime());
    } });

    // A decision waiting: at a gate, an agent's question, parked. Not while an earlier decision is still being applied.
    const own = mine.filter((x) => !together.has(x.id) && (x.gate === "parked" || !x.busy));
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

    seen.push({ project, liftKey, liftTold, together, group, settled: own.filter((x) => decisions.has(x.key) && !overdue.includes(x)) });
  }
  return { todos, seen };
}

const failedOnce = new Set<string>();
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
