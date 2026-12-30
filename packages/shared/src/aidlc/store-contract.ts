/**
 * The RunStore contract (design ruling E5.2b, condition 4): every store runs these same cases, so the CLI and the web
 * cannot drift. Plain async functions that take a store factory and throw on a failure; each test runner wraps them (bun
 * test in the engine, the API's runner in WB). No test runner is imported, so shared stays pure.
 */
import { makeEvent, type RunEvent } from "./events";
import { newRun } from "./run";
import { StaleWrite, type RunRecord, type RunStore } from "./store";

const T = 1_800_000_000_000;
export const contractRecord = (id: number, seq = 0, head = "a".repeat(40)): RunRecord => ({
  run: newRun({ id, title: `Run ${id}`, text: "A request.", requester: "Rina", at: T }),
  base: head, lockedAt: head, head, seq, logged: 0, attempts: { Planner: 0, Builder: 0, QA: 0 }, open: null, findings: [], lastCi: null, lastQa: null,
  effort: {}, exported: null,
});
export const contractEvents = (id: number, from: number, n: number): RunEvent[] =>
  Array.from({ length: n }, (_, i) => makeEvent({ run: id, seq: from + i, at: T + (from + i) * 1000, actor: "Orchestrator", kind: "step", title: `e${from + i}`, text: "", policyVersion: "p" }));

type Make = () => Promise<RunStore>;
/** JSON with object keys sorted: a store may keep an object's keys in any order (Postgres jsonb does); array order counts. */
const canonical = (x: unknown): string => JSON.stringify(x, (_k, v: unknown) =>
  v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : v);
const same = (a: unknown, b: unknown, what: string) => {
  if (canonical(a) !== canonical(b)) throw new Error(`${what}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
};
async function refused(p: Promise<unknown>, what: string, test: (e: unknown) => boolean) {
  const e = await p.then(() => null, (x: unknown) => x);
  if (!e) throw new Error(`${what}: expected a refusal, the store accepted it`);
  if (!test(e)) throw new Error(`${what}: refused for the wrong reason: ${String(e)}`);
}
const message = (re: RegExp) => (e: unknown) => e instanceof Error && re.test(e.message);
const rec = contractRecord, evs = contractEvents;

export const RUN_STORE_CONTRACT: Record<string, (make: Make) => Promise<void>> = {
  "a new run reads back with its events; an unknown run is null; ids lists runs oldest first": async (make) => {
    const s = await make();
    await s.create(rec(2, 2), evs(2, 1, 2));
    await s.create(rec(1, 1), evs(1, 1, 1));
    same(await s.load(2), rec(2, 2), "load");
    same(await s.load(9), null, "unknown run");
    same(await s.ids(), [1, 2], "ids");
    same((await s.events(2)).events.map((e) => e.title), ["e1", "e2"], "events");
  },
  "creating a run that exists is refused": async (make) => {
    const s = await make();
    await s.create(rec(1), []);
    await refused(s.create(rec(1), []), "second create", message(/already exists/));
  },
  "a save writes the state and appends its events in one step; events continue the sequence": async (make) => {
    const s = await make();
    await s.create(rec(1, 1), evs(1, 1, 1));
    const next = { ...rec(1, 3), findings: ["AC-1 not met"] };
    await s.save(next, evs(1, 2, 2), 1);
    same(await s.load(1), next, "saved record");
    same((await s.events(1)).events.map((e) => e.seq), [1, 2, 3], "event seqs");
  },
  "a save from a stale read is refused and changes nothing (first writer wins)": async (make) => {
    const s = await make();
    await s.create(rec(1, 1), evs(1, 1, 1));
    await s.save(rec(1, 2), evs(1, 2, 1), 1);
    await refused(s.save({ ...rec(1, 2), findings: ["late"] }, evs(1, 2, 1), 1), "stale save", (e) => e instanceof StaleWrite || (e instanceof Error && e.name === "StaleWrite"));
    same((await s.load(1))?.findings, [], "record after the refused save");
    same((await s.events(1)).events.map((e) => e.seq), [1, 2], "events after the refused save");
  },
  "events that do not continue the sequence, or a record whose seq does not match them, are refused": async (make) => {
    const s = await make();
    await s.create(rec(1, 1), evs(1, 1, 1));
    await refused(s.save(rec(1, 3), evs(1, 3, 1), 1), "gap in the sequence", message(/sequence/));
    await refused(s.save(rec(1, 5), evs(1, 2, 1), 1), "record seq past its events", message(/sequence/));
    same((await s.load(1))?.seq, 1, "record after the refused saves");
  },
  "events after a sequence number or a time, in order, with no refused lines": async (make) => {
    const s = await make();
    await s.create(rec(1, 4), evs(1, 1, 4));
    same((await s.events(1, { seq: 2 })).events.map((e) => e.seq), [3, 4], "after seq 2");
    same((await s.events(1, { at: T + 3000 })).events.map((e) => e.seq), [4], "after a time");
    same((await s.events(1)).refused, 0, "refused lines");
  },
};
