import { existsSync, mkdirSync, readFileSync, rmdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isEnded, waitingOn, type ConditionalAgent, type RunState, type Stage, type Viewer } from "@starterkit/shared/aidlc/run";
import type { Agents } from "./agents";
import { Engine } from "./engine";

/**
 * Parallel runs across projects (level 1). Each target project has its own working copy and Engine, and its runs stay
 * serial behind a per-project lock; runs of different projects advance at the same time, at most `cap` at once (a run
 * over the cap waits queued, with a `queue` event). Shared between projects: the run counter (safe across processes),
 * the kill switch and this folder. Each run still has one Builder and one writer (PRD principle 2).
 * Level 2 (several runs in one project) is not here.
 *
 * The numbers are keputusan 14's, the same the web worker runs under (apps/api aidlc `rules.ts`: AGENT_SLOTS, QUEUE_MAX;
 * pesanan A7): in a project one run works and at most QUEUE_MAX wait their turn, across projects at most DEFAULT_RUN_CAP
 * runs work at once, and the automatic checks run one at a time. Per part instead of per project comes with Parts (B3).
 */
export const DEFAULT_RUN_CAP = 2;
/** The runs that may wait their turn in one project; one more is refused. */
export const QUEUE_MAX = 5;

/** Runs the jobs given to it one after another, in the order they came; a job that throws frees the slot. */
export function oneAtATime(): <T>(f: () => Promise<T>) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve();
  return (f) => {
    const run = tail.then(f);
    tail = run.catch(() => undefined);
    return run;
  };
}

/** The next run number from `<home>/counter.json`, under a lock directory (mkdir is atomic), so separate processes never share one. */
export async function nextRunId(home: string): Promise<number> {
  mkdirSync(home, { recursive: true });
  const lock = path.join(home, "counter.lock"), file = path.join(home, "counter.json");
  for (let i = 0; ; i++) {
    try { mkdirSync(lock); break; } catch {
      if (i > 2000) throw new Error("The run counter stayed locked for 10 s.");
      await Bun.sleep(5);
    }
  }
  try {
    const next = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as { next: number }).next : 1;
    writeFileSync(file, JSON.stringify({ next: next + 1 }));
    return next;
  } finally { rmdirSync(lock); }
}

export interface FleetOptions {
  home: string;
  /** Agents for a project's working copy (the Claude adapter reads that project's paths). */
  agents: (dir: string) => Agents;
  cap?: number;
  now?: () => number;
  gateSlaMs?: number;
  /** The conditional roles new runs may call in every project (PRD §4.5); none by default. */
  roles?: readonly ConditionalAgent[];
}
export interface FleetSummary {
  projects: number;
  runs: number;
  active: string[];
  queued: string[];
  byStage: Partial<Record<Stage, number>>;
  waitingOnHumans: number;
  parked: number;
  merged: number;
}

export class Fleet {
  private readonly engines = new Map<string, { dir: string; engine: Engine; tail: Promise<unknown>; turns: number }>();
  /** The automatic checks of every project share one slot. */
  private readonly ciSlot = oneAtATime();
  private readonly cap: number;
  private busy = 0;
  private readonly waiters: (() => void)[] = [];
  private readonly activeRuns = new Set<string>();
  private readonly queuedRuns = new Set<string>();
  constructor(private readonly o: FleetOptions) {
    this.cap = Math.max(1, o.cap ?? DEFAULT_RUN_CAP);
    mkdirSync(o.home, { recursive: true });
  }
  private get killFile() { return path.join(this.o.home, "KILL"); }

  add(name: string, dir: string): void {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(name) || this.engines.has(name)) throw new Error(`Project name ${name} is taken or not a lower-case slug.`);
    const engine = new Engine({
      dir, home: path.join(this.o.home, "projects", name), agents: this.o.agents(dir), killFile: this.killFile, ids: () => nextRunId(this.o.home), ciSlot: this.ciSlot,
      ports: { dir: path.join(this.o.home, "ports"), project: name },
      ...(this.o.now ? { now: this.o.now } : {}), ...(this.o.gateSlaMs != null ? { gateSlaMs: this.o.gateSlaMs } : {}), ...(this.o.roles ? { roles: this.o.roles } : {}),
    });
    this.engines.set(name, { dir, engine, tail: Promise.resolve(), turns: 0 });
  }
  private entry(name: string) {
    const e = this.engines.get(name);
    if (!e) throw new Error(`Unknown project: ${name}.`);
    return e;
  }
  dir(name: string): string { return this.entry(name).dir; }
  runsOf(name: string): Promise<number[]> { return this.entry(name).engine.runs(); }
  queued(): string[] { return [...this.queuedRuns]; }
  active(): string[] { return [...this.activeRuns]; }

  /** Runs `f` on the project's engine after every earlier call on that project: one working copy, one caller at a time. */
  with<T>(name: string, f: (e: Engine) => Promise<T>): Promise<T> {
    const e = this.entry(name);
    const run = e.tail.then(() => f(e.engine));
    e.tail = run.catch(() => undefined);
    return run;
  }
  private async slot(): Promise<void> {
    if (this.busy < this.cap) { this.busy++; return; }
    await new Promise<void>((ok) => this.waiters.push(ok));
  }
  private release() {
    const next = this.waiters.shift();
    if (next) next(); else this.busy--;
  }

  submit(project: string, v: Viewer, title: string, text: string, o: { area?: string } = {}): Promise<RunState> {
    return this.with(project, (e) => e.submit(v, title, text, o));
  }
  /**
   * Advances one run: waits for its project, then for a run slot (queued meanwhile), then works until a person is needed.
   * In a project one run works and QUEUE_MAX wait; a call past that is refused, and may be made again once there is room.
   */
  advance(project: string, id: number): Promise<RunState> {
    const p = this.entry(project);
    if (p.turns > QUEUE_MAX) return Promise.reject(new Error(`The queue of project ${project} is full: ${QUEUE_MAX} runs already wait their turn. Try run ${id} again once one has finished.`));
    p.turns++;
    return this.turn(project, id).finally(() => { p.turns--; });
  }
  private turn(project: string, id: number): Promise<RunState> {
    return this.with(project, async (e) => {
      const key = `${project}:${id}`;
      if (this.busy >= this.cap) {
        this.queuedRuns.add(key);
        await e.note(id, "queue", "Queued", `Waiting for a run slot: ${this.busy} of ${this.cap} runs are working across projects.`);
      }
      await this.slot();
      this.queuedRuns.delete(key);
      if (existsSync(this.killFile)) { this.release(); return e.peek(id); }
      this.activeRuns.add(key);
      try { return await e.advance(id); } finally { this.activeRuns.delete(key); this.release(); }
    });
  }
  /** Advances every open run of every project; projects in parallel, runs of one project one after another. */
  async advanceAll(): Promise<RunState[]> {
    const per = await Promise.all([...this.engines.keys()].map(async (p) => {
      const out: RunState[] = [];
      for (const id of await this.runsOf(p)) {
        const r = await this.entry(p).engine.peek(id);
        // Ended means nothing left to apply: a cancelled release still stops its test server (isEnded, kontrak G3).
        out.push(isEnded(r) ? r : await this.advance(p, id));
      }
      return out;
    }));
    return per.flat();
  }
  /** The kill switch for every project: active runs stop at their next step, queued ones never start, no new run opens. */
  async killAll(v: Viewer, reason: string): Promise<void> {
    if (v.role !== "Admin") throw new Error(`The kill switch is for an Admin. You act as ${v.role}.`);
    writeFileSync(this.killFile, `${v.person}: ${reason}\n`);
    await Promise.all([...this.engines.keys()].map((p) => this.with(p, (e) => e.killAll(v, reason))));
  }
  /** A cross-project view the web Home can read: every value read from the stores, without touching git. */
  async summary(): Promise<FleetSummary> {
    const runs = (await Promise.all([...this.engines.keys()].map((p) => this.runsOf(p).then((ids) => Promise.all(ids.map((id) => this.entry(p).engine.peek(id))))))).flat();
    const byStage: Partial<Record<Stage, number>> = {};
    for (const r of runs) byStage[r.stage] = (byStage[r.stage] ?? 0) + 1;
    return {
      projects: this.engines.size, runs: runs.length, active: [...this.activeRuns], queued: this.queued(), byStage,
      waitingOnHumans: runs.filter((r) => r.stage !== "parked" && waitingOn(r) != null).length,
      parked: byStage.parked ?? 0, merged: byStage.merged ?? 0,
    };
  }
}
