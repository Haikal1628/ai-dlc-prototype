import { and, desc, eq, inArray, ne, or, sql } from "drizzle-orm";
import { GATE } from "@starterkit/shared/aidlc/home";
import type { RunRecord } from "@starterkit/shared/aidlc/store";
import type { db, InTx } from "../../kernel/db";
import { errorDetail } from "../../kernel/errors";
import { boss } from "../../kernel/jobs";
import { log } from "../../kernel/log";
import { isUuid } from "../../kernel/parse";
import { activity } from "../audit";
import { notificationEvents as events, notify, tellNewcomers } from "../notifications";
import { isSpaceArchived, withSpace } from "../spaces";
import { users } from "../users";
import { allProjectSpaces } from "./app-admin";
import { OVERDUE, parkedByStop } from "./notice-types";
import { notifyGateOverdue } from "./notifications";
import { aidlcOrg, aidlcProjects as p, aidlcRuns as r } from "./schema";

/**
 * Who must know now (F-A12), read from what is already stored: the runs waiting on a person, a gate past its time, Stop
 * AI and its lift. The worker looks every SWEEP_MS and makes the notices that are missing, each under its event key, so
 * nothing is told twice however often or on however many workers it runs. Saving a run and the two Stop AI switches know
 * nothing of it: a notice that fails, is slow or finds the queue down can never stop, delay or undo them; it is made on a
 * later look.
 */
const SWEEP_MS = 15_000;
/** Someone who may decide only since the wait began (a role given, a permission turned on) is looked for once a minute. */
const NEWCOMERS_EVERY = 4;
type Todo = { what: string; run: (tx: InTx) => Promise<unknown> };

const told = async (tx: InTx, type: string, keys: string[]) => new Set(keys.length
  ? (await tx.select({ key: events.eventKey }).from(events).where(and(eq(events.type, type), inArray(events.eventKey, keys)))).map((x) => x.key) : []);
const nameOf = async (tx: InTx, id: string | null) => ((id && (await tx.select({ name: users.name }).from(users).where(eq(users.id, id)))[0]?.name) || "An Admin").slice(0, 200);

/** What is missing in one project's space, from one read of it. */
async function missing(tx: InTx, spaceId: string, orgStopped: boolean, newcomers: boolean): Promise<Todo[]> {
  const [project] = await tx.select().from(p).where(eq(p.spaceId, spaceId));
  if (!project || (await isSpaceArchived(tx, spaceId))) return [];
  const todo: Todo[] = [], name = project.name.slice(0, 200), run = sql`${r.record}->'run'`;

  if (project.killedAt) {
    const at = project.killedAt.getTime(), eventKey = `${project.id}:${at}`;
    if (!(await told(tx, "aidlc.ai_stopped", [eventKey])).has(eventKey)) {
      const payload = { projectId: project.id, project: name, by: project.killedBy, byName: await nameOf(tx, project.killedBy), at };
      todo.push({ what: eventKey, run: (t) => notify(t, null, { type: "aidlc.ai_stopped", eventKey, subjectId: project.id, spaceId, payload }) });
    }
  }

  const waiting = (await tx.select({
    id: r.id, stage: r.stage, at: sql<string>`${run}->>'at'`, cause: sql<string | null>`${run}->>'parkCause'`, escalated: sql<boolean>`${run}->'escalated' = 'true'::jsonb`,
    busy: sql<boolean>`coalesce(jsonb_typeof(${run}->'applying'), 'null') <> 'null'`,
  }).from(r).where(and(eq(r.spaceId, spaceId), inArray(r.stage, Object.keys(GATE)), ne(r.source, "recorded")))).map((x) => ({ ...x, at: Number(x.at), gate: GATE[x.stage as keyof typeof GATE]! }));

  // A gate past its time (Q2): escalated, then parked for time.
  const overdue = waiting.flatMap((x) => {
    const parked = x.gate === "parked" ? OVERDUE[x.cause ?? ""] : undefined;
    const gate = parked ?? (x.escalated && Object.values(OVERDUE).find((g) => g === x.stage));
    return gate ? [{ id: x.id, at: x.at, gate, kind: parked ? "parked" as const : "escalated" as const }] : [];
  });
  const late = await told(tx, "aidlc.gate_overdue", overdue.map((x) => `${x.id}:${x.kind}:${x.at}`));
  for (const x of overdue.filter((y) => !late.has(`${y.id}:${y.kind}:${y.at}`))) {
    todo.push({ what: `${x.id}:${x.kind}`, run: async (t) => {
      const [row] = await t.select({ number: r.number, title: r.title }).from(r).where(eq(r.id, x.id));
      if (row) await notifyGateOverdue(t, spaceId, x.at, { runId: x.id, number: row.number, title: row.title.slice(0, 200), gate: x.gate, kind: x.kind });
    } });
  }

  // Runs Stop AI parked: not one by one, but once per person when AI is on again (ruling of 23 Dec 2026). Whoever turned it
  // on is told too: only an Admin may decide these runs, so with one Admin nobody else would know that they wait.
  const stopped = Boolean(project.killedAt) || orgStopped, byStop = waiting.filter((x) => x.cause === "killSwitch" && x.gate === "parked");
  const [lift] = byStop.length && !stopped ? await tx.select({ id: activity.id, at: activity.at }).from(activity)
    .where(or(and(eq(activity.action, "aidlc.kill_lift"), eq(activity.targetId, project.id)), eq(activity.action, "aidlc.kill_org_lift"))).orderBy(desc(activity.at), desc(activity.id)).limit(1) : [];
  const together = new Set(byStop.filter((x) => stopped || (lift && x.at <= lift.at.getTime())).map((x) => x.id));
  if (lift && together.size) {
    const runs = (await parkedByStop(tx, spaceId)).filter((x) => together.has(x.id));
    const theirs = new Map<string, string[]>();
    for (const x of runs) for (const person of x.deciders) theirs.set(person, [...(theirs.get(person) ?? []), x.id]);
    const key = (person: string) => `${project.id}:${lift.id}:${person}`;
    const has = await told(tx, "aidlc.runs_waiting", [...theirs.keys()].map(key));
    for (const [personId, ids] of theirs) {
      if (has.has(key(personId))) continue;
      const payload = { projectId: project.id, project: name, personId, runs: ids.length, runId: ids.length === 1 ? ids[0]! : null };
      todo.push({ what: key(personId), run: (t) => notify(t, null, { type: "aidlc.runs_waiting", eventKey: key(personId), subjectId: project.id, spaceId, payload }) });
    }
  }

  // A decision waiting: at a gate, an agent's question, parked. Not while an earlier decision is still being applied.
  const own = waiting.filter((x) => !together.has(x.id) && (x.gate === "parked" || !x.busy)).map((x) => ({ ...x, key: `${x.id}:${x.gate}:${x.at}` }));
  const has = await told(tx, "aidlc.decision_waiting", own.map((x) => x.key));
  for (const x of own) {
    if (has.has(x.key)) {
      if (newcomers) todo.push({ what: x.key, run: (t) => tellNewcomers(t, "aidlc.decision_waiting", x.key) });
      continue;
    }
    todo.push({ what: x.key, run: async (t) => {
      const [row] = await t.select({ number: r.number, record: r.record }).from(r).where(eq(r.id, x.id));
      const now = (row?.record as RunRecord | undefined)?.run;
      if (!row || !now || now.stage !== x.stage || now.at !== x.at) return; // moved on meanwhile
      // Who caused it (a decision that parked the run): the people on the entries of that very moment.
      const by = [...new Set(now.log.flatMap((e) => (e.at === now.at && e.person && isUuid(e.person) ? [e.person] : [])))].sort();
      await notify(t, null, {
        type: "aidlc.decision_waiting", eventKey: x.key, subjectId: x.id, spaceId,
        payload: { runId: x.id, number: row.number, title: now.title.slice(0, 200), project: name, gate: x.gate, at: x.at, by },
      });
    } });
  }
  return todo;
}

const failedOnce = new Set<string>();
/** One look at every project. Each notice is a transaction of its own: one that fails is logged and left for a later look. */
export async function sweepNotices(on: typeof db, newcomers = true): Promise<void> {
  // The queue is started before any transaction, so none waits for it with rows locked.
  await boss();
  const attempt = async (what: string, f: () => Promise<unknown>) => {
    try { await f(); failedOnce.delete(what); }
    catch (e) { if (!failedOnce.has(what)) log.error({ what, err: errorDetail(e) }, "aidlc: a notice could not be made; tried again shortly"); failedOnce.add(what); }
  };
  const [org] = await on.select().from(aidlcOrg);
  if (org?.killedAt) await attempt("org", () => withSpace({ spaceIds: [], userId: null }, async (tx) => {
    const at = org.killedAt!.getTime(), eventKey = String(at);
    if ((await told(tx, "aidlc.ai_stopped_everywhere", [eventKey])).size) return;
    // No person to point at when an account is gone: the subject is only a key here.
    await notify(tx, null, { type: "aidlc.ai_stopped_everywhere", eventKey, subjectId: org.killedBy ?? Bun.randomUUIDv7(), payload: { by: org.killedBy, byName: await nameOf(tx, org.killedBy), at } });
  }, on));
  for (const spaceId of await allProjectSpaces(on)) {
    const at = { spaceIds: [spaceId], userId: null };
    await attempt(spaceId, async () => {
      for (const x of await withSpace(at, (tx) => missing(tx, spaceId, Boolean(org?.killedAt), newcomers), on)) await attempt(x.what, () => withSpace(at, x.run, on));
    });
  }
}

/** The worker's loop: now and every SWEEP_MS, one look at a time. Returns stop, which waits for the look under way. */
export function startNoticeSweep(on: typeof db, look: (newcomers: boolean) => Promise<void> = (n) => sweepNotices(on, n)): () => Promise<void> {
  let running: Promise<void> | null = null, n = 0;
  const tick = () => {
    running ??= look(n++ % NEWCOMERS_EVERY === 0)
      .catch((e: unknown) => log.error({ err: errorDetail(e) }, "aidlc: the notice sweep failed")).finally(() => (running = null));
  };
  tick();
  const timer = setInterval(tick, SWEEP_MS);
  return async () => {
    clearInterval(timer);
    await running;
  };
}
