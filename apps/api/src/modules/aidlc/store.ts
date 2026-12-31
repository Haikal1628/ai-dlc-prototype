import { and, asc, desc, eq, gt, isNull } from "drizzle-orm";
import { eventsSince, parseEvent, type RunEvent } from "@starterkit/shared/aidlc/events";
import { EVENT_TITLES } from "@starterkit/shared/aidlc/event-titles";
import { workLog } from "@starterkit/shared/aidlc/human-review";
import { checkSequence, StaleWrite, type RunRecord, type RunStore } from "@starterkit/shared/aidlc/store";
import type { RunSource } from "@starterkit/shared/contracts/aidlc";
import { db, type InTx, type Tx } from "../../kernel/db";
import { withSpace } from "../spaces";
import { runChanged } from "./stream";
import { aidlcArtifacts, aidlcQuestions, aidlcRunEvents, aidlcRuns } from "./schema";

const SHA256 = /^[0-9a-f]{64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The Postgres RunStore (DEC-066, design ruling E5.2b option A): one AI-DLC project's runs, read and written through
 * `withSpace` for that project's space, so row level security bounds every query. It passes RUN_STORE_CONTRACT
 * (`tests/integration/store.test.ts`). A save locks the run's row, compares the seq the caller read and writes the record
 * and its events in one transaction: of two writers from one read, the second is a StaleWrite.
 */
export class PgRunStore<Ci = unknown, Qa = unknown> implements RunStore<Ci, Qa> {
  /** `source`: what a run this store creates is (simulation by default); saves never change it. */
  constructor(private readonly at: { spaceId: string; projectId: string; on?: Tx; source?: RunSource }) {}
  /** The newest seq of each run this store read or wrote; noted before a write, so its own save never looks like another's. */
  private readonly known = new Map<number, number>();
  /** Whether run `id`, found at `seq` now, was changed by someone else since this store last read or wrote it. */
  movedOn(id: number, seq: number): boolean { return seq > (this.known.get(id) ?? Infinity); }

  private tx<T>(fn: (tx: InTx) => Promise<T>): Promise<T> {
    return withSpace({ spaceIds: [this.at.spaceId], userId: null }, fn, this.at.on ?? db);
  }
  private row(tx: InTx, id: number) {
    return tx.select().from(aidlcRuns).where(and(eq(aidlcRuns.projectId, this.at.projectId), eq(aidlcRuns.number, id)));
  }
  /**
   * Q6 (decision 15): what the new events and the record add as rows of their own, in the run's transaction. Each
   * handed-over file with its sha256 (path and hash only, once per run, path and hash); an agent's question when it
   * opens (one row), and its answer, who and when once a person answers it.
   */
  private async mirror(tx: InTx, runId: string, before: RunRecord<Ci, Qa>["run"] | null, rec: RunRecord<Ci, Qa>, events: RunEvent[]) {
    const files = events.flatMap((e) => e.handoff?.artifacts ?? []).filter((a) => SHA256.test(a.version));
    if (files.length) {
      await tx.insert(aidlcArtifacts).values(files.map((a) => ({ id: Bun.randomUUIDv7(), spaceId: this.at.spaceId, runId, kind: "handoff", path: a.path, sha256: a.version })))
        .onConflictDoNothing();
    }
    const q = rec.run.question, was = before?.question ?? null;
    if (q && q.answer === undefined && (!was || was.text !== q.text || was.answer !== undefined)) {
      const asked = [...events].reverse().find((e) => e.title === EVENT_TITLES.blockingQuestion);
      await tx.insert(aidlcQuestions).values({ id: Bun.randomUUIDv7(), spaceId: this.at.spaceId, runId, askedBy: asked?.actor ?? "Builder", text: q.text, options: [...q.options],
        ...(asked ? { askedAt: new Date(asked.at) } : {}) });
    } else if (q?.answer !== undefined && was && was.answer === undefined) {
      const by = [...events].reverse().find((e) => e.title === EVENT_TITLES.questionAnswered);
      const [open] = await tx.select({ id: aidlcQuestions.id }).from(aidlcQuestions)
        .where(and(eq(aidlcQuestions.runId, runId), isNull(aidlcQuestions.answer))).orderBy(desc(aidlcQuestions.askedAt)).limit(1);
      if (open) {
        await tx.update(aidlcQuestions).set({ answer: q.answer, answeredBy: by?.person && UUID.test(by.person) ? by.person : null, answeredAt: by ? new Date(by.at) : new Date() })
          .where(eq(aidlcQuestions.id, open.id));
      }
    }
  }
  private eventRows(runId: string, events: RunEvent[]) {
    return events.map((e) => ({ spaceId: this.at.spaceId, runId, seq: e.seq, at: new Date(e.at), event: e }));
  }

  async ids(): Promise<number[]> {
    const rows = await this.tx((tx) => tx.select({ n: aidlcRuns.number }).from(aidlcRuns).where(eq(aidlcRuns.projectId, this.at.projectId)).orderBy(asc(aidlcRuns.number)));
    return rows.map((r) => r.n);
  }

  async load(id: number): Promise<RunRecord<Ci, Qa> | null> {
    const [row] = await this.tx((tx) => this.row(tx, id));
    if (row) this.known.set(id, row.seq);
    return row ? (row.record as RunRecord<Ci, Qa>) : null;
  }

  async create(rec: RunRecord<Ci, Qa>, events: RunEvent[]): Promise<void> {
    checkSequence(rec, events, 1);
    this.known.set(rec.run.id, rec.seq);
    await this.tx(async (tx) => {
      const id = Bun.randomUUIDv7();
      const made = await tx.insert(aidlcRuns).values({
        id, spaceId: this.at.spaceId, projectId: this.at.projectId, number: rec.run.id, title: rec.run.title,
        requester: rec.run.requester, stage: rec.run.stage, source: this.at.source ?? "simulation", seq: rec.seq, record: rec,
      }).onConflictDoNothing({ target: [aidlcRuns.projectId, aidlcRuns.number] }).returning({ id: aidlcRuns.id });
      if (!made.length) throw new Error(`Run ${rec.run.id} already exists.`);
      if (events.length) await tx.insert(aidlcRunEvents).values(this.eventRows(id, events));
      await this.mirror(tx, id, null, rec, events);
      await runChanged(tx, this.at.spaceId, id, rec.seq);
    });
  }

  async save(rec: RunRecord<Ci, Qa>, events: RunEvent[], expectedSeq: number): Promise<void> {
    this.known.set(rec.run.id, rec.seq);
    await this.tx(async (tx) => {
      const [row] = await this.row(tx, rec.run.id).for("update");
      if (!row) throw new Error(`Run ${rec.run.id} does not exist.`);
      if (row.seq !== expectedSeq) throw new StaleWrite(rec.run.id, expectedSeq, row.seq);
      checkSequence(rec, events, expectedSeq + 1);
      if (events.length) await tx.insert(aidlcRunEvents).values(this.eventRows(row.id, events));
      // A person's check of QA's result does not move the run: lists, spending and "the latest run" read `updatedAt`.
      const moved = events.length === 0 || workLog(events).length > 0;
      await tx.update(aidlcRuns).set({ title: rec.run.title, stage: rec.run.stage, seq: rec.seq, record: rec, ...(moved ? { updatedAt: new Date() } : {}) }).where(eq(aidlcRuns.id, row.id));
      await this.mirror(tx, row.id, (row.record as RunRecord<Ci, Qa>).run, rec, events);
      await runChanged(tx, this.at.spaceId, row.id, rec.seq); // after commit only: the run stream's invalidation
    });
  }

  async events(id: number, after: { at?: number; seq?: number } = {}): Promise<{ events: RunEvent[]; refused: number }> {
    return this.tx(async (tx) => {
      const [run] = await this.row(tx, id);
      if (!run) throw new Error(`Run ${id} does not exist.`);
      const rows = await tx.select({ event: aidlcRunEvents.event }).from(aidlcRunEvents)
        .where(and(eq(aidlcRunEvents.runId, run.id), gt(aidlcRunEvents.seq, after.seq ?? 0))).orderBy(asc(aidlcRunEvents.seq));
      const parsed = rows.map((r) => parseEvent(r.event));
      const ok = parsed.filter((e): e is RunEvent => e !== null);
      return { events: eventsSince(ok, after), refused: parsed.length - ok.length };
    });
  }
}

/**
 * A project's folder was just made and its repository brings runs of its own along, up to number `last`: the requests sent with
 * the project, which nothing has worked on yet, move behind them, or the engine would take the old run's files for theirs. Their
 * events are written anew under the new number, since a row of the log is never changed.
 */
export async function moveBehind(tx: InTx, projectId: string, last: number): Promise<void> {
  const rows = await tx.select().from(aidlcRuns).where(eq(aidlcRuns.projectId, projectId)).orderBy(desc(aidlcRuns.number)).for("update");
  if (!rows.some((x) => x.number <= last)) return;
  for (const x of rows) {
    const number = x.number + last, rec = x.record as RunRecord;
    const events = await tx.delete(aidlcRunEvents).where(eq(aidlcRunEvents.runId, x.id)).returning();
    if (events.length) await tx.insert(aidlcRunEvents).values(events.map((e) => ({ ...e, event: { ...(e.event as RunEvent), run: number } })));
    await tx.update(aidlcRuns).set({ number, record: { ...rec, run: { ...rec.run, id: number } } }).where(eq(aidlcRuns.id, x.id));
    await runChanged(tx, x.spaceId, x.id, x.seq);
  }
}
