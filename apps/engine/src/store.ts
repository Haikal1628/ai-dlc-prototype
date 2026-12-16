import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { eventsSince, readEvents, type RunEvent } from "@starterkit/shared/aidlc/events";
import type { QaOut } from "./agents";
import type { CiRun } from "./ci";
import { checkSequence, StaleWrite, type RunRecord, type RunStore } from "@starterkit/shared/aidlc/store";

/** The engine's record: its last CI run and QA answer are the engine's own types. */
export type EngineRecord = RunRecord<CiRun, QaOut>;

/**
 * One folder per run under `dir`: record.json and events.jsonl, each replaced whole through a temporary file and a rename,
 * events first. A write cut short between the two leaves events past the record's seq; they are never served, and the next
 * save replaces them. One writer per project (the engine and the fleet hold a per-project lock).
 */
export class FileRunStore implements RunStore<CiRun, QaOut> {
  constructor(private readonly dir: string) { mkdirSync(dir, { recursive: true }); }
  private f(id: number, name: string) { return path.join(this.dir, String(id), name); }
  private put(file: string, text: string) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, text);
    renameSync(`${file}.tmp`, file);
  }
  private lines(id: number) {
    const file = this.f(id, "events.jsonl");
    return existsSync(file) ? readFileSync(file, "utf8") : "";
  }
  async ids() {
    return readdirSync(this.dir).filter((d) => /^\d+$/.test(d) && existsSync(this.f(Number(d), "record.json"))).map(Number).sort((a, b) => a - b);
  }
  async load(id: number) {
    const file = this.f(id, "record.json");
    return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as EngineRecord) : null;
  }
  async create(rec: EngineRecord, events: RunEvent[]) {
    if (await this.load(rec.run.id)) throw new Error(`Run ${rec.run.id} already exists.`);
    checkSequence(rec, events, 1);
    this.put(this.f(rec.run.id, "events.jsonl"), events.map((e) => `${JSON.stringify(e)}\n`).join(""));
    this.put(this.f(rec.run.id, "record.json"), `${JSON.stringify(rec, null, 2)}\n`);
  }
  async save(rec: EngineRecord, events: RunEvent[], expectedSeq: number) {
    const id = rec.run.id, now = await this.load(id);
    if (!now) throw new Error(`Run ${id} does not exist.`);
    if (now.seq !== expectedSeq) throw new StaleWrite(id, expectedSeq, now.seq);
    checkSequence(rec, events, expectedSeq + 1);
    const kept = this.lines(id).split("\n").filter((l) => {
      if (!l.trim()) return false;
      try { return (JSON.parse(l) as { seq?: number }).seq! <= expectedSeq; } catch { return true; }
    });
    this.put(this.f(id, "events.jsonl"), [...kept, ...events.map((e) => JSON.stringify(e))].map((l) => `${l}\n`).join(""));
    this.put(this.f(id, "record.json"), `${JSON.stringify(rec, null, 2)}\n`);
  }
  async events(id: number, after: { at?: number; seq?: number } = {}) {
    const rec = await this.load(id);
    if (!rec) throw new Error(`Run ${id} does not exist.`);
    const { events, refused } = readEvents(this.lines(id));
    return { events: eventsSince(events.filter((e) => e.seq <= rec.seq), after), refused };
  }
}
