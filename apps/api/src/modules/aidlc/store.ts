import { and, asc, eq, gt } from "drizzle-orm";
import { eventsSince, parseEvent, type RunEvent } from "@starterkit/shared/aidlc/events";
import { checkSequence, StaleWrite, type RunRecord, type RunStore } from "@starterkit/shared/aidlc/store";
import type { RunSource } from "@starterkit/shared/contracts/aidlc";
import { db, type InTx, type Tx } from "../../kernel/db";
import { withSpace } from "../spaces";
import { runChanged } from "./stream";
import { aidlcRunEvents, aidlcRuns } from "./schema";

/**
 * The Postgres RunStore (DEC-066, design ruling E5.2b option A): one AI-DLC project's runs, read and written through
 * `withSpace` for that project's space, so row level security bounds every query. It passes RUN_STORE_CONTRACT
 * (`tests/integration/store.test.ts`). A save locks the run's row, compares the seq the caller read and writes the record
 * and its events in one transaction: of two writers from one read, the second is a StaleWrite.
 */
export class PgRunStore<Ci = unknown, Qa = unknown> implements RunStore<Ci, Qa> {
  /** `source`: what a run this store creates is (simulation by default); saves never change it. */
  constructor(private readonly at: { spaceId: string; projectId: string; on?: Tx; source?: RunSource }) {}

  private tx<T>(fn: (tx: InTx) => Promise<T>): Promise<T> {
    return withSpace({ spaceIds: [this.at.spaceId], userId: null }, fn, this.at.on ?? db);
  }
  private row(tx: InTx, id: number) {
    return tx.select().from(aidlcRuns).where(and(eq(aidlcRuns.projectId, this.at.projectId), eq(aidlcRuns.number, id)));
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
    return row ? (row.record as RunRecord<Ci, Qa>) : null;
  }

  async create(rec: RunRecord<Ci, Qa>, events: RunEvent[]): Promise<void> {
    checkSequence(rec, events, 1);
    await this.tx(async (tx) => {
      const id = Bun.randomUUIDv7();
      const made = await tx.insert(aidlcRuns).values({
        id, spaceId: this.at.spaceId, projectId: this.at.projectId, number: rec.run.id, title: rec.run.title,
        requester: rec.run.requester, stage: rec.run.stage, source: this.at.source ?? "simulation", seq: rec.seq, record: rec,
      }).onConflictDoNothing({ target: [aidlcRuns.projectId, aidlcRuns.number] }).returning({ id: aidlcRuns.id });
      if (!made.length) throw new Error(`Run ${rec.run.id} already exists.`);
      if (events.length) await tx.insert(aidlcRunEvents).values(this.eventRows(id, events));
      await runChanged(tx, this.at.spaceId, id, rec.seq);
    });
  }

  async save(rec: RunRecord<Ci, Qa>, events: RunEvent[], expectedSeq: number): Promise<void> {
    await this.tx(async (tx) => {
      const [row] = await this.row(tx, rec.run.id).for("update");
      if (!row) throw new Error(`Run ${rec.run.id} does not exist.`);
      if (row.seq !== expectedSeq) throw new StaleWrite(rec.run.id, expectedSeq, row.seq);
      checkSequence(rec, events, expectedSeq + 1);
      if (events.length) await tx.insert(aidlcRunEvents).values(this.eventRows(row.id, events));
      await tx.update(aidlcRuns).set({ title: rec.run.title, stage: rec.run.stage, seq: rec.seq, record: rec, updatedAt: new Date() }).where(eq(aidlcRuns.id, row.id));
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
