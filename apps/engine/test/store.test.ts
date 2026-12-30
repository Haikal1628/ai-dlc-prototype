import { appendFileSync, rmSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "bun:test";
import { contractEvents as evs, contractRecord as record, RUN_STORE_CONTRACT } from "@starterkit/shared/aidlc/store-contract";
import { FileRunStore, type EngineRecord } from "../src/store";
import { SCRATCH, track } from "./helpers";

let n = 0;
const fresh = () => {
  const dir = track(path.join(SCRATCH, `store-${process.pid}-${++n}`));
  rmSync(dir, { recursive: true, force: true });
  return dir;
};

describe("RunStore contract: file store", () => {
  for (const [name, check] of Object.entries(RUN_STORE_CONTRACT)) test(name, () => check(async () => new FileRunStore(fresh())));
});

describe("file store: what only a file can get wrong", () => {
  test("a line that does not parse is counted, never guessed", async () => {
    const dir = fresh(), store = new FileRunStore(dir);
    await store.create(record(1, 1) as EngineRecord, evs(1, 1, 1));
    appendFileSync(path.join(dir, "1", "events.jsonl"), "{broken\n");
    expect(await store.events(1)).toMatchObject({ refused: 1, events: [{ seq: 1 }] });
  });
  test("events written past the recorded sequence (a write cut short) are not served and are replaced by the next save", async () => {
    const dir = fresh(), store = new FileRunStore(dir);
    await store.create(record(1, 1) as EngineRecord, evs(1, 1, 1));
    appendFileSync(path.join(dir, "1", "events.jsonl"), evs(1, 2, 1).map((e) => `${JSON.stringify({ ...e, title: "orphan" })}\n`).join(""));
    expect((await store.events(1)).events.map((e) => e.title)).toEqual(["e1"]);
    await store.save(record(1, 2) as EngineRecord, evs(1, 2, 1), 1);
    expect((await store.events(1)).events.map((e) => e.title)).toEqual(["e1", "e2"]);
  });
});
