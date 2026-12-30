import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { eventsSince, readEvents, type RunEvent } from "@starterkit/shared/aidlc/events";
import type { QaOut } from "./agents";
import type { CiRun } from "./ci";
import { replaceFile } from "./proc";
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
    replaceFile(`${file}.tmp`, file);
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

/** One event as a screen line: local time, who, what, and the first part of the text. */
export function liveLine(e: RunEvent): string {
  const t = new Date(e.at).toLocaleTimeString("en-GB");
  const text = (e.text ?? "").replace(/\s+/g, " ").trim();
  const cost = typeof e.cost === "number" && e.cost > 0 ? ` ($${e.cost.toFixed(2)})` : "";
  return `${t}  ${e.actor.padEnd(14)} ${e.title}${cost}${text ? `: ${text.length > 160 ? `${text.slice(0, 157)}...` : text}` : ""}`;
}
/**
 * One thing an agent does while it works (`--live`), in the same columns as `liveLine`, marked as inside the step with `>`.
 * A block's further lines (an edit's lines, what a search found) sit under its text, indented to the same column.
 */
export function activityLine(actor: string, text: string, at = Date.now()): string {
  const [first = "", ...rest] = text.split("\n");
  const head = `${new Date(at).toLocaleTimeString("en-GB")}  ${actor.padEnd(14)} > `;
  return [`${head}${first}`, ...rest.map((l) => `${" ".repeat(head.length)}${l}`)].join("\n");
}
/** A FileRunStore that also prints every event it saves, as it saves it (`--live`): the run on screen while it works. */
export class LiveRunStore extends FileRunStore {
  constructor(dir: string, private readonly print: (line: string) => void = (l) => console.log(l)) { super(dir); }
  override async create(rec: EngineRecord, events: RunEvent[]) { await super.create(rec, events); for (const e of events) this.print(liveLine(e)); }
  override async save(rec: EngineRecord, events: RunEvent[], expectedSeq: number) { await super.save(rec, events, expectedSeq); for (const e of events) this.print(liveLine(e)); }
}
