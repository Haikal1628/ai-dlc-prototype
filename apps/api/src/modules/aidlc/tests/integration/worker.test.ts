// WB 5 (design ruling): the aidlc.advance worker runs one engine step per job through PgRunStore, on stub agents (live is
// off). Before a step: the run's lock (one active job per run, past pg-boss too), a recorded or ended run, the project's
// kill switch, live, and the repository resolved again; no cost, time or turn limit (PRD 1.27). A worker that dies during
// a step leaves the "step started" mark, and the next job logs "Step interrupted".
import { afterAll, beforeAll, beforeEach, describe, expect, it, setDefaultTimeout } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { roles, userRoles } from "../../../rbac";
import { users } from "../../../users";
import { decideG2, runCost, type RunState } from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord, type RunRecord } from "@starterkit/shared/aidlc/store";
import { readPreviewSlot, writePreviewSlot } from "@starterkit/engine/src/deploy";
import { Engine } from "@starterkit/engine/src/engine";
import { createFixture } from "@starterkit/engine/src/fixture";
import { git } from "@starterkit/engine/src/git";
import { stubAgents } from "@starterkit/engine/src/stub";
import { call } from "../../../../../test/helpers/app";
import { client, db } from "../../../../kernel/db";
import { boss, enqueue, QUEUES } from "../../../../kernel/jobs";
import { trySessionLock } from "../../../../kernel/locks";
import { notificationEvents, registerNotifications } from "../../../notifications";
import { sweepNotices } from "../../notice-sweep";
import { aidlcNotifications } from "../../notifications";
import { designSweep } from "../../figma-job";
import { aidlcActivity, aidlcDesigns, aidlcParts, aidlcProjects, aidlcRunEvents, aidlcRuns } from "../../schema";
import { PgRunStore } from "../../store";
import { advanceRun, deployHome, engineHome, liveAgentOptions, portsHome, slaSweep, stuckSweep } from "../../worker";
import { claudeAgents } from "@starterkit/engine/src/claude";
import { readProject } from "@starterkit/engine/src/project";
import { aidlcFixture } from "./fixture";

setDefaultTimeout(120_000);
const SCRATCH = path.resolve(import.meta.dir, "../../../../../../..", ".superpowers", "scratch");
/** This process's own folder: two of them may run parts of this file side by side. */
const DIR = `aidlc-worker-tests/${process.pid}`;
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
let f: Awaited<ReturnType<typeof aidlcFixture>>;
let projectId: string, repoDir: string, n = 0;
// The worker process registers them at start (src/worker.ts); a test that runs alone does the same.
beforeAll(() => registerNotifications(aidlcNotifications));
afterAll(() => rmSync(path.join(SCRATCH, DIR), { recursive: true, force: true }));
beforeEach(async () => {
  f = await aidlcFixture();
  const repo = `${DIR}/w-${n++}`;
  rmSync(path.join(SCRATCH, repo), { recursive: true, force: true });
  repoDir = path.join(SCRATCH, repo);
  await createFixture(repoDir);
  projectId = Bun.randomUUIDv7();
  await db.insert(aidlcProjects).values({ id: projectId, spaceId: f.spaceId, name: "Tasks app", repoPath: repo });
});

async function submit(number = 1, source: "simulation" | "live" | "recorded" = "simulation", area?: string) {
  const out = requestRecord({ id: number, ...LIGHT, requester: f.ids.rina, at: Date.now(), ...(area ? { area } : {}) });
  await new PgRunStore({ spaceId: f.spaceId, projectId, source }).create(out.record, out.events);
  const [row] = await db.select({ id: aidlcRuns.id }).from(aidlcRuns).where(and(eq(aidlcRuns.projectId, projectId), eq(aidlcRuns.number, number)));
  return row!.id;
}
const job = (runId: string) => ({ spaceId: f.spaceId, runId });
const runRow = async (id: string) => (await db.select().from(aidlcRuns).where(eq(aidlcRuns.id, id)))[0]!;
const titles = async (id: string) => (await db.select({ e: aidlcRunEvents.event }).from(aidlcRunEvents).where(eq(aidlcRunEvents.runId, id)).orderBy(asc(aidlcRunEvents.seq))).map((r) => (r.e as { title: string }).title);
const queued = async (id: string) => (await (await boss()).findJobs(QUEUES.aidlcAdvance, { key: id, queued: true }));
async function drain(id: string, agents = () => stubAgents()) {
  for (let i = 0; i < 40; i++) if (!(await advanceRun(db, job(id), { agents })).more) return;
  throw new Error("the run did not settle");
}

describe("aidlc.advance", () => {
  it("one job runs one step, saved through PgRunStore, and queues the next while more follows; the run reaches G2", async () => {
    const id = await submit();
    const first = await advanceRun(db, job(id), { agents: () => stubAgents() });
    expect(first).toEqual({ stepped: true, more: true });
    expect(await titles(id)).toContain("Run branch created");
    expect((await runRow(id)).stage).toBe("intake");
    expect(await queued(id)).toHaveLength(1);
    await drain(id);
    const row = await runRow(id);
    expect(row.stage).toBe("verified");
    // First real run findings: the app-made run records the agents' models, and the G2 facts ride on Verified PR.
    const run = (row.record as { run: { models: Record<string, string>; log: { title: string; evidence?: { ci: unknown } }[] } }).run;
    expect(run.models.Builder).not.toBe("not recorded");
    expect(run.log.find((e) => e.title === "Verified PR: waiting for G2")?.evidence?.ci).toEqual({ green: true, round: 1 });
    const [line] = await db.select({ e: aidlcRunEvents.event }).from(aidlcRunEvents).where(and(eq(aidlcRunEvents.runId, id), eq(aidlcRunEvents.seq, row.seq)));
    expect(JSON.stringify(line)).not.toContain("not recorded");
  });

  it("the agents are told where the ports of every project on this server are kept, under this project's own id (kontrak G3 section 9)", async () => {
    const id = await submit(), seen: unknown[] = [];
    await drain(id, () => { const s = stubAgents(); return { ...s, builder: (i) => { seen.push(i.ports); return s.builder(i); } }; });
    expect(seen).toEqual([portsHome(projectId)]);
    expect(portsHome(projectId)).toEqual({ dir: path.join(deployHome(projectId), "..", "ports"), project: projectId });
    // One folder for all: two projects never get the same pair, and none sees it as a project's own.
    expect(portsHome(Bun.randomUUIDv7()).dir).toBe(portsHome(projectId).dir);
  });

  it("a recorded or an ended run: nothing is waiting, so the job ends without a trace", async () => {
    const recorded = await submit(1, "recorded");
    expect(await advanceRun(db, job(recorded), { agents: () => stubAgents() })).toEqual({ stepped: false, more: false, why: "A recorded request is read-only." });
    const ended = await submit(2);
    await db.update(aidlcRuns).set({ stage: "merged" }).where(eq(aidlcRuns.id, ended));
    const seq = (await runRow(ended)).seq;
    expect(await advanceRun(db, job(ended), { agents: () => stubAgents() })).toMatchObject({ stepped: false, more: false });
    expect((await runRow(ended)).seq).toBe(seq);
  });

  // No silent skip (design ruling on WB 5, principle 11): the run parks for the project Admin, the card names the cause, and
  // the seq moves by the park's own events only. A second job finds it parked and adds nothing.
  it.each([
    ["repoMissing", "Repository not found", "Repository not found.", `No folder named ${DIR}/gone in the repositories root.`],
    ["liveOff", "Live mode not available", "Live mode is not available on this server. An Admin can turn on live mode.", "This project is set to live, and this worker runs simulations only."],
    ["killSwitch", "Kill switch is on", "The project's kill switch is on.", "Agents edited the wrong files."],
  ] as const)("%s: the run parks with the system cause and names who decides", async (cause, title, what, why) => {
    const id = await submit();
    // The kill switch parks a run already started; one not started yet waits instead (stopped-queue.test.ts).
    if (cause === "killSwitch") await advanceRun(db, job(id), { agents: () => stubAgents() });
    const set = cause === "repoMissing" ? { repoPath: `${DIR}/gone` } : cause === "liveOff" ? { live: true } : { killedAt: new Date(), killReason: "Agents edited the wrong files." };
    await db.update(aidlcProjects).set(set).where(eq(aidlcProjects.id, projectId));
    const before = await runRow(id);
    expect(await advanceRun(db, job(id), { agents: () => stubAgents(), live: false })).toEqual({ stepped: false, more: false, why });
    const after = await runRow(id);
    expect(after.stage).toBe("parked");
    const run = (after.record as { run: { parkCause: string; log: { card?: { what: string; cause: string; causedBy: string; next: string } }[] } }).run;
    expect(run.parkCause).toBe(cause);
    expect(run.log.at(-1)?.card).toMatchObject({ what, cause: why, causedBy: "system" });
    // Stopped with its project alone, its Product Owner may resume it (Alvien, 23 Dec 2026).
    expect(run.log.at(-1)?.card?.next).toMatch(cause === "killSwitch" ? /^An Owner decides/ : /^The project Admin decides/);
    const added = (await titles(id)).slice(before.seq);
    expect(added).toEqual([title, "Run parked"]);
    expect(after.seq).toBe(before.seq + added.length);
    expect(await advanceRun(db, job(id), { agents: () => stubAgents() })).toMatchObject({ stepped: false, more: false });
    expect((await runRow(id)).seq).toBe(after.seq);
  });

  // Every project runs live (Alvien, 22 Dec 2026): the stub runs only when the caller hands it over (a test), never by
  // default, so a project that is not live parks instead of being simulated. `{}` is what the production worker passes.
  it.each([["the production worker's deps", {}], ["the live switch off", { live: false }]] as const)("projectNotLive with %s: the run parks, takes no step and adds only the park's events", async (_, deps) => {
    const id = await submit();
    const before = await runRow(id);
    expect(await advanceRun(db, job(id), deps)).toEqual({ stepped: false, more: false, why: "This project is not live, and this worker runs live projects only." });
    const after = await runRow(id);
    expect(after.stage).toBe("parked");
    expect((after.record as { run: { parkCause: string; from: string } }).run).toMatchObject({ parkCause: "projectNotLive", from: before.stage });
    expect((await titles(id)).slice(before.seq)).toEqual(["Project not live", "Run parked"]);
    expect(after.seq).toBe(before.seq + 2);
  });

  it("projectNotLive: the decision route refuses a resume, which would only park again, and accepts a close", async () => {
    const id = await submit();
    await advanceRun(db, job(id), {});
    const decide = (choice: string) => call("POST", `${f.base}/runs/${id}/decisions`, { token: f.token.ana, body: { gate: "parked", choice, reason: "" } });
    expect((await decide("resume")).status).toBe(409);
    expect((await runRow(id)).stage).toBe("parked");
    expect((await decide("close")).status).toBe(200);
    expect((await runRow(id)).stage).toBe("rejected");
  });

  it("projectNotLive: an approved merge on a project that is not live still merges with no stub handed over, on agents that refuse", async () => {
    const id = await submit();
    await drain(id);
    const sha = ((await runRow(id)).record as { run: { reviewSha: string } }).run.reviewSha;
    expect((await call("POST", `${f.base}/runs/${id}/decisions`, { token: f.token.owen, body: { gate: "g2", choice: "approve", reason: "", sha } })).status).toBe(200);
    for (let i = 0; i < 10; i++) if (!(await advanceRun(db, job(id), {})).more) break;
    const row = await runRow(id);
    expect(row.stage).toBe("merged");
    expect(JSON.stringify(row.record)).not.toContain("Project not live");
  });

  // Live mode (design ruling on the first real run): real agents only with the AIDLC_LIVE switch on and a live run; the
  // switch off parks it as before. The test's "real" agents are the stub runner: no Claude call in the test suite.
  it("live with the AIDLC_LIVE switch on: the run works on the live agents and reaches G2; never the stub default", async () => {
    await db.update(aidlcProjects).set({ live: true }).where(eq(aidlcProjects.id, projectId));
    const id = await submit(1, "live");
    let made = 0;
    const live = async (dir: string) => { made++; expect(existsSync(dir)).toBe(true); return stubAgents({ cost: 0.01 }); };
    for (let i = 0; i < 40; i++) if (!(await advanceRun(db, job(id), { live: true, liveAgents: live })).more) break;
    expect((await runRow(id)).stage).toBe("verified");
    expect(made).toBeGreaterThan(0);
  });

  // PRD 1.27 (Alvien, 22 Dec 2026): no cost, time or turn limit; what each step cost stays in the log.
  it("a live run's agents run with no limit: Claude Code gets no --max-turns, no --max-budget-usd and no kill timer", async () => {
    const calls: { args: string[]; timeoutMs: number }[] = [];
    const runner = async (args: string[], _cwd: string, timeoutMs: number) => {
      calls.push({ args, timeoutMs });
      return { exit: 0, out: JSON.stringify({ result: "", total_cost_usd: 0, duration_ms: 1, structured_output: { verdict: "PASS", findings: [] } }), ms: 1 };
    };
    const run = ((await runRow(await submit())).record as { run: RunState }).run;
    const o = liveAgentOptions("2.1.352", await readProject(repoDir));
    expect(o.noLimits).toBe(true);
    await claudeAgents({ ...o, runner }).qa({ run, dir: repoDir, runDir: ".aidlc/runs/1/", attempt: 1, findings: [], ci: null });
    expect(calls.length).toBeGreaterThan(0);
    expect(calls[0]!.args).not.toContain("--max-turns");
    expect(calls[0]!.args).not.toContain("--max-budget-usd");
    expect(calls[0]!.timeoutMs).toBe(0);
  });

  it("a costly run is never stopped or warned for its cost, and its cost stays in the log", async () => {
    // Past the old $1 run cap and $10 day cap: it reaches G2 like any run, with no "Over the cost cap" and no park.
    await db.update(aidlcProjects).set({ live: true, runCapCents: 100, dayCapCents: 1000 }).where(eq(aidlcProjects.id, projectId));
    const id = await submit(1, "live");
    for (let i = 0; i < 40; i++) if (!(await advanceRun(db, job(id), { live: true, liveAgents: async () => stubAgents({ cost: 6 }) })).more) break;
    const row = await runRow(id);
    expect(row.stage).toBe("verified");
    expect(await titles(id)).not.toContain("Over the cost cap");
    expect(runCost((row.record as { run: RunState }).run)).toBeGreaterThan(10);
  });

  it("the project's conditional agents reach a run sent from the web: the Security Engineer is called on a high-risk change", async () => {
    // The Security Engineer is called when the change touches a high-risk path (PRD 4.5.1): here the stub's src/farewell.ts.
    await db.update(aidlcProjects).set({ agentRoles: ["Security"], highRiskPaths: ["src/farewell.ts"] }).where(eq(aidlcProjects.id, projectId));
    const sent = await call("POST", `${f.base}/runs`, { token: f.token.rina, body: LIGHT });
    expect(sent.status).toBe(201);
    const id = ((await sent.json()) as { id: string }).id;
    expect(((await runRow(id)).record as { run: RunState }).run.roles).toEqual(["Security"]);
    await drain(id);
    // A full-path run waits at G1: its requester approves the plan, then build, CI and the Security Engineer run.
    // The high-risk path always makes it a full run, so it always stops at G1 (review: no branch that may be skipped).
    const at = (await runRow(id)).record as { run: RunState };
    expect([at.run.stage, at.run.triage?.path]).toEqual(["g1", "full"]);
    const g1 = await call("POST", `${f.base}/runs/${id}/decisions`, { token: f.token.rina, body: { gate: "g1", choice: "approve", reason: "", version: at.run.baselineVersion } });
    expect(g1.status).toBe(200);
    await drain(id);
    const actors = (await db.select({ e: aidlcRunEvents.event }).from(aidlcRunEvents).where(eq(aidlcRunEvents.runId, id))).map((x) => (x.e as { actor: string }).actor);
    expect(actors).toContain("Security");
  });

  it("live with the switch off: parks with liveOff, and the live agents are never made", async () => {
    const id = await submit(1, "live");
    const liveAgents = async () => { throw new Error("no live agents without the switch"); };
    expect(await advanceRun(db, job(id), { live: false, liveAgents })).toMatchObject({ stepped: false, why: "This project is set to live, and this worker runs simulations only." });
    expect((await runRow(id)).stage).toBe("parked");
  });

  // Real runs 1 and 2 (design ruling A): a pending effect (an approved merge, a rebase, a lock, the start) is git work, not
  // an agent call, so it runs with the switch off; only an agent step needs AIDLC_LIVE.
  it("live with the switch off: an approved merge still merges, and no agent is made or called", async () => {
    await db.update(aidlcProjects).set({ live: true }).where(eq(aidlcProjects.id, projectId));
    const id = await submit(1, "live");
    for (let i = 0; i < 40; i++) if (!(await advanceRun(db, job(id), { live: true, liveAgents: async () => stubAgents() })).more) break;
    const sha = ((await runRow(id)).record as { run: { reviewSha: string } }).run.reviewSha;
    expect((await call("POST", `${f.base}/runs/${id}/decisions`, { token: f.token.owen, body: { gate: "g2", choice: "approve", reason: "", sha } })).status).toBe(200);
    const refuse = () => { throw new Error("no agent may be made for an effect"); };
    for (let i = 0; i < 10; i++) if (!(await advanceRun(db, job(id), { live: false, liveAgents: refuse, agents: refuse })).more) break;
    const row = await runRow(id);
    expect(row.stage).toBe("merged");
    expect(JSON.stringify(row.record)).not.toContain("Live mode not available");
  });

  it("a merge asks for the design in Figma by itself, and stands when that fails: the sweep asks again", async () => {
    await db.update(aidlcProjects).set({ live: true, figma: "on", agentRoles: ["Designer"] }).where(eq(aidlcProjects.id, projectId));
    const id = await submit(1, "live");
    await db.update(aidlcRuns).set({ figma: true }).where(eq(aidlcRuns.id, id));
    const live = { live: true, liveAgents: async () => stubAgents() };
    for (let i = 0; i < 40; i++) if (!(await advanceRun(db, job(id), live)).more) break;
    const designs = () => db.select({ state: aidlcDesigns.state, runId: aidlcDesigns.runId }).from(aidlcDesigns);
    expect(await designs()).toEqual([]);
    const sha = ((await runRow(id)).record as { run: { reviewSha: string } }).run.reviewSha;
    expect((await call("POST", `${f.base}/runs/${id}/decisions`, { token: f.token.owen, body: { gate: "g2", choice: "approve", reason: "", sha } })).status).toBe(200);
    await db.execute(sql`alter table aidlc_designs add constraint refuses_all check (false) not valid`);
    try {
      for (let i = 0; i < 10; i++) if (!(await advanceRun(db, job(id), live)).more) break;
    } finally {
      await db.execute(sql`alter table aidlc_designs drop constraint refuses_all`);
    }
    const merged = await runRow(id);
    expect([merged.stage, await designs()]).toEqual(["merged", []]);
    await designSweep(db);
    expect(await designs()).toEqual([{ state: "pending", runId: id }]);
    expect(await runRow(id)).toEqual(merged);

    const second = await submit(2, "live");
    await db.update(aidlcRuns).set({ figma: true }).where(eq(aidlcRuns.id, second));
    for (let i = 0; i < 40; i++) if (!(await advanceRun(db, job(second), live)).more) break;
    const sha2 = ((await runRow(second)).record as { run: { reviewSha: string } }).run.reviewSha;
    expect((await call("POST", `${f.base}/runs/${second}/decisions`, { token: f.token.owen, body: { gate: "g2", choice: "approve", reason: "", sha: sha2 } })).status).toBe(200);
    for (let i = 0; i < 10; i++) if (!(await advanceRun(db, job(second), live)).more) break;
    expect((await designs()).map((d) => d.runId).sort()).toEqual([id, second].sort());
  });

  it("a run parked with its approved merge pending: the Admin resumes it and it merges, with no second approval", async () => {
    const id = await submit();
    await drain(id);
    const sha = ((await runRow(id)).record as { run: { reviewSha: string } }).run.reviewSha;
    expect((await call("POST", `${f.base}/runs/${id}/decisions`, { token: f.token.owen, body: { gate: "g2", choice: "approve", reason: "", sha } })).status).toBe(200);
    await db.update(aidlcProjects).set({ killedAt: new Date(), killReason: "Paused." }).where(eq(aidlcProjects.id, projectId));
    await advanceRun(db, job(id), { agents: () => stubAgents() });
    expect((await runRow(id)).stage).toBe("parked");
    await db.update(aidlcProjects).set({ killedAt: null, killReason: null }).where(eq(aidlcProjects.id, projectId));
    const resumed = await call("POST", `${f.base}/runs/${id}/decisions`, { token: f.token.ana, body: { gate: "parked", choice: "resume", reason: "" } });
    expect(resumed.status).toBe(200);
    await drain(id);
    expect((await runRow(id)).stage).toBe("merged");
  });

  it("the engine home is scratch only: it exists while the run works and is removed when the run ends", async () => {
    const id = await submit();
    await drain(id);
    const home = engineHome(projectId, 1);
    expect(existsSync(home)).toBe(true);
    const sha = ((await runRow(id)).record as { run: { reviewSha: string } }).run.reviewSha;
    const decided = await call("POST", `${f.base}/runs/${id}/decisions`, { token: f.token.owen, body: { gate: "g2", choice: "approve", reason: "", sha } });
    expect(decided.status).toBe(200);
    await drain(id);
    expect((await runRow(id)).stage).toBe("merged");
    expect(existsSync(home)).toBe(false);
  });

  it("the day's cap never stops a run (Alvien's ruling, 2026-12-17): a project past its $0.10 day cap still reaches G2", async () => {
    await db.update(aidlcProjects).set({ dayCapCents: 10 }).where(eq(aidlcProjects.id, projectId));
    const id = await submit();
    await drain(id, () => stubAgents({ cost: 0.2 }));
    const row = await runRow(id);
    expect(row.stage).toBe("verified");
    const record = row.record as { run: { log: { cost?: number }[] } };
    expect(record.run.log.reduce((s, e) => s + (e.cost ?? 0), 0)).toBeGreaterThan(0.1);
  });

  it("one active job per run: the queue keeps one queued per run, and a job that finds the run locked steps nothing and queues itself again", async () => {
    const id = await submit();
    const other = Bun.randomUUIDv7();
    expect(await enqueue(QUEUES.aidlcAdvance, job(other), { key: other })).not.toBeNull();
    expect(await enqueue(QUEUES.aidlcAdvance, job(other), { key: other })).toBeNull();
    const seq = (await runRow(id)).seq;
    let inner: unknown;
    await trySessionLock(client, "aidlcRun", id, async () => {
      inner = await advanceRun(db, job(id), { agents: () => stubAgents() });
    });
    expect(inner).toEqual({ stepped: false, more: false, why: "Another job is working on this run." });
    expect((await runRow(id)).seq).toBe(seq);
    const again = await queued(id);
    expect(again).toHaveLength(1);
    expect(new Date(again[0]!.startAfter).getTime()).toBeGreaterThan(Date.now());
    // Released: the next job steps.
    expect((await advanceRun(db, job(id), { agents: () => stubAgents() })).stepped).toBe(true);
  });

  it("a worker that died during an agent step: the next job logs 'Step interrupted, cost unknown' once and the run goes on", async () => {
    const id = await submit();
    const [p] = await db.select().from(aidlcProjects).where(eq(aidlcProjects.id, projectId));
    // The first worker: reaches the Builder, saves "Step started", then never returns (its process is gone).
    const hang = { ...stubAgents(), builder: () => new Promise<never>(() => {}) };
    const dead = new Engine({ dir: path.join(SCRATCH, p!.repoPath), home: path.join(SCRATCH, DIR, `home-${n}`), agents: hang, store: new PgRunStore({ spaceId: f.spaceId, projectId }) });
    // One step at a time, however slow the computer: only the hung one is never waited for.
    const started = async () => (await titles(id)).includes("Step started");
    for (let i = 0; i < 4 && !(await started()); i++) {
      const step = dead.step(1).then(() => true);
      while (!(await Promise.race([step, Bun.sleep(200)])) && !(await started()));
    }
    expect((await titles(id)).filter((t) => t === "Step started")).toHaveLength(1);
    await drain(id);
    const after = await titles(id);
    expect(after.filter((t) => t === "Step interrupted, cost unknown")).toHaveLength(1);
    const row = await runRow(id);
    expect(row.stage).toBe("verified");
    expect((row.record as { run: { costLowerBound?: boolean } }).run.costLowerBound).toBe(true);
  });

  describe("one run per project at a time (Q1, PRD keputusan 14)", () => {
    const slot = async () => (await db.select({ s: aidlcProjects.slotRunId }).from(aidlcProjects).where(eq(aidlcProjects.id, projectId)))[0]!.s;
    it("a second run waits its turn (Queued, once), and starts when the first reaches a person's gate", async () => {
      const a = await submit(1), b = await submit(2);
      expect((await advanceRun(db, job(a), { agents: () => stubAgents() })).stepped).toBe(true);
      expect(await slot()).toBe(a);
      const waited = await advanceRun(db, job(b), { agents: () => stubAgents() });
      expect(waited).toEqual({ stepped: false, more: false, why: "Another run of this project is working; this one waits its turn." });
      expect((await titles(b)).at(-1)).toBe("Queued");
      // Asked again while it waits: no second "Queued" line.
      await advanceRun(db, job(b), { agents: () => stubAgents() });
      expect((await titles(b)).filter((t) => t === "Queued")).toHaveLength(1);
      await drain(a);
      expect((await runRow(a)).stage).toBe("verified");
      // The first left the slot at G2: the next in line was woken, and it works now.
      expect(await queued(b)).toHaveLength(1);
      expect((await advanceRun(db, job(b), { agents: () => stubAgents() })).stepped).toBe(true);
      expect(await slot()).toBe(b);
      expect((await titles(b)).at(-1)).not.toBe("Queued");
    });
    // Q65: a run whose job fails for good never keeps the project's turn. The run parks with the cause
    // stepFailed, its turn is freed, the next run woken and the Admin told.
    const failing = () => { throw new Error("git checkout -q aidlc/run-1 failed: pathspec did not match"); };
    const stepFailedSent = async (id: string) => db.select().from(notificationEvents).where(and(eq(notificationEvents.type, "aidlc.step_failed"), eq(notificationEvents.subjectId, id)));
    it("Q65: a failing step that pg-boss will retry keeps the turn and tells nobody; its last attempt frees the turn, wakes the next run and tells the Admin", async () => {
      const a = await submit(1), b = await submit(2);
      await advanceRun(db, job(a), { agents: () => stubAgents() });
      await advanceRun(db, job(b), { agents: () => stubAgents() });
      expect(await slot()).toBe(a);
      expect(await advanceRun(db, job(a), { agents: failing }, false).catch((e: Error) => e.message)).toMatch(/pathspec/);
      expect(await slot()).toBe(a);
      expect(await stepFailedSent(a)).toHaveLength(0);
      expect(await advanceRun(db, job(a), { agents: failing }, true).catch((e: Error) => e.message)).toMatch(/pathspec/);
      expect(await slot()).toBeNull();
      expect(await queued(b)).toHaveLength(1);
      const sent = await stepFailedSent(a);
      expect(sent).toHaveLength(1);
      // Parked for the Admin, in plain words; resumed, it goes on at the step that failed.
      const failed = await runRow(a);
      expect(failed.stage).toBe("parked");
      const rec = (failed.record as { run: { parkCause: string; from: string; log: { card?: { cause: string } }[] } }).run;
      expect(rec.parkCause).toBe("stepFailed");
      expect(rec.log.at(-1)?.card?.cause).not.toMatch(/git|pathspec/);
      // The cause stays in the server log: the notice carries the run's number and title only, never git's text.
      const def = aidlcNotifications.find((d) => d.type === "aidlc.step_failed")!;
      expect(() => def.schema.parse({ runId: a, number: 1, title: "x", cause: "pathspec" })).toThrow();
      expect(def.render({ id: a, spaceId: f.spaceId, payload: { runId: a, number: 1, title: "Fix typo" } }).body).not.toMatch(/git|pathspec/);
      // The next run takes the turn.
      expect((await advanceRun(db, job(b), { agents: () => stubAgents() })).stepped).toBe(true);
      expect(await slot()).toBe(b);
    });
    it("Q65: the sweep on worker start finds a run whose last job already failed for good, frees its turn, wakes the next and tells the Admin once", async () => {
      const a = await submit(1), b = await submit(2);
      await advanceRun(db, job(a), { agents: () => stubAgents() });
      await advanceRun(db, job(b), { agents: () => stubAgents() });
      const q = await boss();
      for (const j of await q.findJobs(QUEUES.aidlcAdvance, { key: a, queued: true })) await q.cancel(QUEUES.aidlcAdvance, j.id);
      const dead = await q.send(QUEUES.aidlcAdvance, job(a), { singletonKey: a, retryLimit: 0 });
      await q.fail(QUEUES.aidlcAdvance, dead!, { message: "git failed" });
      expect(await stuckSweep(db)).toEqual([a]);
      expect(await slot()).toBeNull();
      expect(await queued(b)).toHaveLength(1);
      expect(await stepFailedSent(a)).toHaveLength(1);
      expect((await runRow(a)).stage).toBe("parked");
      // Once: parked, it is no longer stuck, and a second start tells nobody again.
      expect(await stuckSweep(db)).toEqual([]);
      expect(await stepFailedSent(a)).toHaveLength(1);
      expect(await stuckSweep(db)).not.toContain(b);
    });
    it("an agent's step that died with its worker for good: its cost is said to be unknown before a person may close the run", async () => {
      const a = await submit(1);
      await advanceRun(db, job(a), { agents: () => stubAgents() });
      const store = new PgRunStore({ spaceId: f.spaceId, projectId, on: db }), rec = (await store.load(1))!;
      await store.save({ ...rec, open: { agent: "Builder", attempt: 1 } }, [], rec.seq);
      const failed = () => advanceRun(db, job(a), { agents: failing }, true).catch((e: Error) => e.message);
      expect(await failed()).toMatch(/pathspec/);
      const parked = (await runRow(a)).record as RunRecord;
      expect(parked.run).toMatchObject({ stage: "parked", parkCause: "stepFailed", costLowerBound: true });
      expect([parked.open, parked.lost]).toEqual([null, { Builder: 1 }]);
      const lost = parked.run.log.filter((e) => e.title === "Step interrupted, cost unknown");
      expect(lost.map((e) => e.text)).toEqual(["Software Engineer, attempt 1, ended without saying what it cost. Its cost is unknown, so the run's cost is shown as a lower bound."]);
      // Said once: parked already, a second job that fails changes nothing.
      await failed();
      expect(((await runRow(a)).record as RunRecord).run.log).toHaveLength(parked.run.log.length);
    });
    it("an approved merge that fails for good waits for the Admin: no job goes on with it by itself", async () => {
      const a = await submit(1);
      await drain(a);
      const sha = ((await runRow(a)).record as { run: { reviewSha: string } }).run.reviewSha;
      expect((await call("POST", `${f.base}/runs/${a}/decisions`, { token: f.token.owen, body: { gate: "g2", choice: "approve", reason: "", sha } })).status).toBe(200);
      const q = await boss();
      for (const j of await q.findJobs(QUEUES.aidlcAdvance, { key: a, queued: true })) await q.cancel(QUEUES.aidlcAdvance, j.id);
      const before = (await git(repoDir, "rev-parse", "main")).out;
      expect(await advanceRun(db, job(a), { agents: failing }, true).catch((e: Error) => e.message)).toMatch(/pathspec/);
      expect(await runRow(a)).toMatchObject({ stage: "parked", record: { run: { parkCause: "stepFailed", applying: { kind: "merge" } } } });
      expect(await queued(a)).toHaveLength(0);
      // Nor does a job that comes by all the same (the sweep's, one left over).
      expect(await advanceRun(db, job(a), { agents: () => stubAgents() })).toMatchObject({ stepped: false, more: false });
      expect((await git(repoDir, "rev-parse", "main")).out).toBe(before);
      expect((await runRow(a)).stage).toBe("parked");
    });
    /** The run as it stands once a person released it: the release is the next step. */
    const toRelease = async (id: string) => {
      const row = await runRow(id), rec = row.record as { run: Record<string, unknown> };
      const run = { ...rec.run, stage: "releasing", applying: { kind: "release", by: f.ids.owen, sha: "d".repeat(40) } };
      await db.update(aidlcRuns).set({ stage: "releasing", record: { ...rec, run } as typeof row.record }).where(eq(aidlcRuns.id, id));
      const q = await boss();
      for (const j of await q.findJobs(QUEUES.aidlcAdvance, { key: id, queued: true })) await q.cancel(QUEUES.aidlcAdvance, j.id);
    };
    it("a release that fails for good is not left releasing: the version before goes back next, and when that fails too the Admin decides", async () => {
      const a = await submit(1);
      await advanceRun(db, job(a), { agents: () => stubAgents() });
      await toRelease(a);
      expect(await advanceRun(db, job(a), { agents: failing }, true).catch((e: Error) => e.message)).toMatch(/pathspec/);
      expect(await runRow(a)).toMatchObject({ stage: "releasing", record: { run: { applying: { kind: "rollback", by: null } } } });
      expect((await titles(a)).slice(-2)).toEqual(["Release failed", "Rolling back"]);
      expect(await queued(a)).toHaveLength(1);
      expect(await advanceRun(db, job(a), { agents: failing }, true).catch((e: Error) => e.message)).toMatch(/pathspec/);
      expect(await runRow(a)).toMatchObject({ stage: "parked", record: { run: { parkCause: "rollbackFailed", from: "releasing" } } });
    });
    it("a release waits while the worker is starting the live app again: production is changed by one of them at a time", async () => {
      const a = await submit(1);
      await advanceRun(db, job(a), { agents: () => stubAgents() });
      await toRelease(a);
      const before = await titles(a);
      await trySessionLock(db.$client, "aidlcProduction", projectId, async () => {
        expect(await advanceRun(db, job(a), { agents: () => stubAgents() })).toEqual({ stepped: false, more: false, why: "The worker is looking at the project's live app; this step goes on in a moment." });
      });
      expect(await runRow(a)).toMatchObject({ stage: "releasing", record: { run: { applying: { kind: "release" } } } });
      expect(await titles(a)).toEqual(before);
      expect(await queued(a)).toHaveLength(1);
      await advanceRun(db, job(a), { agents: () => stubAgents() });
      expect((await titles(a)).length).toBeGreaterThan(before.length);
    });
    it("a release whose repository is gone goes on the same way, a step at a time", async () => {
      const a = await submit(1);
      await advanceRun(db, job(a), { agents: () => stubAgents() });
      await toRelease(a);
      await db.update(aidlcProjects).set({ repoPath: `${DIR}/gone` }).where(eq(aidlcProjects.id, projectId));
      const why = `No folder named ${DIR}/gone in the repositories root.`;
      expect(await advanceRun(db, job(a), { agents: () => stubAgents() })).toEqual({ stepped: false, more: true, why });
      expect((await titles(a)).slice(-2)).toEqual(["Release failed", "Rolling back"]);
      expect(await queued(a)).toHaveLength(1);
      expect(await advanceRun(db, job(a), { agents: () => stubAgents() })).toEqual({ stepped: false, more: false, why });
      expect(await runRow(a)).toMatchObject({ stage: "parked", record: { run: { parkCause: "rollbackFailed" } } });
    });
    // A notice that cannot be sent never keeps the turn: the turn is freed first, in its own transaction.
    const brokenNotice = () => { throw new Error("notification store unavailable"); };
    it("Q65: when the step_failed notice fails, the last attempt still frees the turn, wakes the next and throws the step's own error", async () => {
      const a = await submit(1), b = await submit(2);
      await advanceRun(db, job(a), { agents: () => stubAgents() });
      await advanceRun(db, job(b), { agents: () => stubAgents() });
      expect(await slot()).toBe(a);
      expect(await advanceRun(db, job(a), { agents: failing, notifyFailed: brokenNotice }, true).catch((e: Error) => e.message)).toMatch(/pathspec/);
      expect(await slot()).toBeNull();
      expect(await queued(b)).toHaveLength(1);
      expect(await stepFailedSent(a)).toHaveLength(0);
    });
    it("Q65: a notice that fails never stops the sweep: the stuck run is let go and the next woken", async () => {
      const a = await submit(1), b = await submit(2);
      await advanceRun(db, job(a), { agents: () => stubAgents() });
      await advanceRun(db, job(b), { agents: () => stubAgents() });
      const q = await boss();
      for (const id of [a, b]) {
        for (const j of await q.findJobs(QUEUES.aidlcAdvance, { key: id, queued: true })) await q.cancel(QUEUES.aidlcAdvance, j.id);
        const dead = await q.send(QUEUES.aidlcAdvance, job(id), { singletonKey: id, retryLimit: 0 });
        await q.fail(QUEUES.aidlcAdvance, dead!, { message: "git failed" });
      }
      // a's turn is freed and b woken (so b, with a live job again, is no longer stuck); the failed notice never stops the sweep.
      expect(await stuckSweep(db, { notifyFailed: brokenNotice })).toEqual([a]);
      expect(await slot()).toBeNull();
      expect(await queued(b)).toHaveLength(1);
    });
    it("the global limits: with both agent slots and the CI slot taken elsewhere, a run's agent step waits and tries again", async () => {
      const a = await submit(1);
      await advanceRun(db, job(a), { agents: () => stubAgents() }); // start
      // Up to the first agent step (the light path skips planning).
      const agentNext = async () => { const x = await runRow(a); return ["planning", "building"].includes(x.stage) && !(x.record as { run: { applying?: unknown } }).run.applying; };
      for (let i = 0; i < 10 && !(await agentNext()); i++) await advanceRun(db, job(a), { agents: () => stubAgents() });
      expect(await agentNext()).toBe(true);
      const seq = (await runRow(a)).seq;
      let inner: unknown;
      await trySessionLock(client, "aidlcAgent", "0", () => trySessionLock(client, "aidlcAgent", "1", async () => {
        inner = await advanceRun(db, job(a), { agents: () => stubAgents() });
      }));
      expect(inner).toEqual({ stepped: false, more: false, why: "Two agent steps are already running; this one tries again shortly." });
      expect((await runRow(a)).seq).toBe(seq);
      expect(await queued(a)).toHaveLength(1);
    });
    it("a project's queue holds 5 waiting requests: the 6th is refused in plain words", async () => {
      const base = `/v1/spaces/${f.spaceId}/aidlc`;
      const NEED = { title: "Add a due date to tasks", text: "People want to see when a task is due." };
      for (let i = 0; i < 6; i++) expect((await call("POST", `${base}/runs`, { token: f.token.rina, body: NEED })).status).toBe(201);
      // 6 runs, none started: one will take the turn, 5 wait. The 7th would be the 6th waiting.
      const r = await call("POST", `${base}/runs`, { token: f.token.rina, body: NEED });
      expect(r.status).toBe(409);
      expect(((await r.json()) as { error: { message: string } }).error.message).toBe("This project already has 5 requests waiting for their turn. Send this one once one of them starts.");
    });
  });


  describe("one run per part at a time (PRD 1.08, pesanan B3)", () => {
    /** Two parts on the repository's main and in the app, as the Parts tab writes them. */
    async function withParts() {
      const file = path.join(repoDir, ".aidlc/project.json");
      const areas = [{ id: "billing", name: "Billing", paths: ["src/billing/"] }, { id: "reports", name: "Reports", paths: ["src/reports/"] }];
      writeFileSync(file, `${JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), areas }, null, 2)}\n`);
      await git(repoDir, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qam", "parts");
      await db.insert(aidlcParts).values(areas.map((a, i) => ({ id: Bun.randomUUIDv7(), spaceId: f.spaceId, projectId, key: a.id, name: a.name, sentence: `${a.name} of the app.`, paths: a.paths, position: i })));
    }
    const partSlot = async (key: string) => (await db.select({ s: aidlcParts.slotRunId }).from(aidlcParts).where(and(eq(aidlcParts.projectId, projectId), eq(aidlcParts.key, key))))[0]!.s;
    const step = (id: string) => advanceRun(db, job(id), { agents: () => stubAgents() });
    it("runs of two parts work at once; a second run of one part waits its turn, in words about the part", async () => {
      await withParts();
      const a = await submit(1, "simulation", "billing"), b = await submit(2, "simulation", "reports"), c = await submit(3, "simulation", "billing");
      expect((await step(a)).stepped).toBe(true);
      expect((await step(b)).stepped).toBe(true);
      expect([await partSlot("billing"), await partSlot("reports")]).toEqual([a, b]);
      expect(await step(c)).toEqual({ stepped: false, more: false, why: "Another run of this part of the app is working; this one waits its turn." });
      const queuedLine = (await db.select({ e: aidlcRunEvents.event }).from(aidlcRunEvents).where(eq(aidlcRunEvents.runId, c))).map((x) => x.e as { title: string; text: string }).find((e) => e.title === "Queued");
      expect(queuedLine?.text).toBe("Waiting for its turn: #1 is ahead of it. Runs of one part go one at a time, in the order they came.");
      // Each run works in its own folder: the second part's run moves on while the first's holds its turn.
      expect((await step(b)).stepped).toBe(true);
    });
    it("a part's run that touched shared code waits for the other parts, and the run behind it in its part goes on (review B3)", async () => {
      await withParts();
      const a = await submit(1, "simulation", "billing"), b = await submit(2, "simulation", "reports");
      expect((await step(a)).stepped).toBe(true);
      expect((await step(b)).stepped).toBe(true);
      const c = await submit(3, "simulation", "billing");
      expect((await step(c)).stepped).toBe(false);
      // The Software Engineer's step said a's change reaches shared code: a is now a change to the whole app.
      const [row] = await db.select({ record: aidlcRuns.record }).from(aidlcRuns).where(eq(aidlcRuns.id, a));
      const rec = row!.record as { run: { log: { actor: string; title: string; text: string; at: number }[] } };
      rec.run.log.push({ actor: "Orchestrator", title: "Touches shared code", text: "src/lib/x.ts", at: Date.now() });
      await db.update(aidlcRuns).set({ record: rec }).where(eq(aidlcRuns.id, a));
      const before = (await queued(c)).length;
      expect(await step(a)).toEqual({ stepped: false, more: false, why: "Another run of this project is working; this one waits its turn." });
      const line = (await db.select({ e: aidlcRunEvents.event }).from(aidlcRunEvents).where(eq(aidlcRunEvents.runId, a))).map((x) => x.e as { title: string; text: string }).findLast((e) => e.title === "Queued");
      expect(line?.text).toBe("Waiting for its turn: #2 is ahead of it. A change to the whole app goes alone, once every part is free, in the order requests came.");
      // a let billing go, and c, queued behind it there, was woken and takes it.
      expect(await partSlot("billing")).toBeNull();
      expect((await queued(c)).length).toBe(before + 1);
      expect((await step(c)).stepped).toBe(true);
      expect(await partSlot("billing")).toBe(c);
    });
    it("a run given its turn holds it while its first step runs, though its last line still reads Queued (review B3)", async () => {
      await withParts();
      const a = await submit(1, "simulation", "billing"), w = await submit(2);
      expect((await step(a)).stepped).toBe(true);
      expect((await step(w)).stepped).toBe(false);
      await drain(a);
      // w was woken and took the whole app's turn; its step (a long CI, say) has not saved yet, so it still reads Queued.
      await db.update(aidlcProjects).set({ slotRunId: w }).where(eq(aidlcProjects.id, projectId));
      const p = await submit(3, "simulation", "reports");
      expect(await step(p)).toEqual({ stepped: false, more: false, why: "Another run of this part of the app is working; this one waits its turn." });
      // p's wait freed nothing: w keeps the whole app, and p is told what it waits for.
      expect((await db.select({ s: aidlcProjects.slotRunId }).from(aidlcProjects).where(eq(aidlcProjects.id, projectId)))[0]!.s).toBe(w);
      const line = (await db.select({ e: aidlcRunEvents.event }).from(aidlcRunEvents).where(eq(aidlcRunEvents.runId, p))).map((x) => x.e as { title: string; text: string }).findLast((e) => e.title === "Queued");
      expect(line?.text).toBe("Waiting for its turn: #2 is ahead of it. Runs of one part go one at a time, in the order they came.");
      expect(await partSlot("reports")).toBeNull();
    });
    it("a change to the whole app waits until every part is free, and goes before part runs that came after it", async () => {
      await withParts();
      const a = await submit(1, "simulation", "billing"), w = await submit(2), later = await submit(3, "simulation", "reports");
      expect((await step(a)).stepped).toBe(true);
      expect(await step(w)).toEqual({ stepped: false, more: false, why: "Another run of this project is working; this one waits its turn." });
      expect((await step(later)).stepped).toBe(false);
      await drain(a);
      expect(["intake", "triage", "planning", "building", "ci", "qa"]).not.toContain((await runRow(a)).stage);
      // The part's run left its turn: the whole-app run is woken first and works alone.
      expect(await queued(w)).toHaveLength(1);
      expect((await step(w)).stepped).toBe(true);
      expect((await db.select({ s: aidlcProjects.slotRunId }).from(aidlcProjects).where(eq(aidlcProjects.id, projectId)))[0]!.s).toBe(w);
      expect((await step(later)).stepped).toBe(false);
    });
  });

  it("the gate clock (Q2): the sweep wakes a run at G2 past its time; it escalates, the Admin is told, and it parks after the next SLA", async () => {
    const id = await submit();
    await drain(id);
    const at = ((await runRow(id)).record as { run: { at: number } }).run.at, H = 3_600_000;
    // Not yet due: the sweep wakes nothing.
    expect(await slaSweep(db, () => at + 23 * H)).not.toContain(id);
    expect(await slaSweep(db, () => at + 24 * H + 1)).toContain(id);
    expect(await queued(id)).toHaveLength(1);
    await advanceRun(db, job(id), { agents: () => stubAgents(), now: () => at + 24 * H + 1 });
    expect(await titles(id)).toContain("G2 escalated");
    const sent = async () => (await sweepNotices(db), db.select()).from(notificationEvents).where(and(eq(notificationEvents.type, "aidlc.gate_overdue"), eq(notificationEvents.subjectId, id)));
    expect(await sent()).toHaveLength(1);
    // The app's Admins (PRD 4.2: an app role, not a project one): every active Admin and Superadmin, Ana included (Q17).
    const admins = (await db.select({ id: users.id }).from(users).innerJoin(userRoles, eq(userRoles.userId, users.id)).innerJoin(roles, eq(roles.id, userRoles.roleId))
      .where(and(inArray(roles.name, ["Admin", "Superadmin"]), eq(users.isActive, true)))).map((x) => x.id);
    expect(admins.length).toBeGreaterThan(0);
    expect([...(await sent())[0]!.recipientIds].sort()).toEqual([...new Set(admins)].sort());
    expect((await sent())[0]!.recipientIds).toContain(f.ids.ana);
    // Escalated: the next due time is the second SLA.
    expect(await slaSweep(db, () => at + 47 * H)).not.toContain(id);
    expect(await slaSweep(db, () => at + 48 * H + 1)).toContain(id);
    await advanceRun(db, job(id), { agents: () => stubAgents(), now: () => at + 48 * H + 1 });
    const row = await runRow(id);
    expect(row.stage).toBe("parked");
    expect((row.record as { run: { parkCause: string } }).run.parkCause).toBe("g2Timeout");
    expect(await sent()).toHaveLength(2);
    // Parked: no clock any more.
    expect(await slaSweep(db, () => at + 99 * H)).not.toContain(id);
  });
});

/**
 * The run's own test server at G2 (kontrak-agent-0.79 section 5, review B4): a decision the route stores (reject) and the
 * kill switch's park never reach the engine's save, so the worker stops it by its PID. The "server" is a process this test
 * starts and keeps by its handle; it is stopped by that handle whatever the test finds.
 */
describe("the run's test server when the run leaves G2 outside the engine (review B4)", () => {
  async function atG2WithServer() {
    const id = await submit();
    await drain(id);
    const store = new PgRunStore({ spaceId: f.spaceId, projectId });
    const rec = (await store.load(1))!;
    expect(rec.run.stage).toBe("verified");
    const proc = Bun.spawn([process.execPath, "-e", "setInterval(() => {}, 1000)"], { stdout: "ignore", stderr: "ignore" });
    const startedAt = Date.now(), home = deployHome(projectId), dir = path.join(home, "preview", "run-1");
    const url = "http://127.0.0.1:41999/health";
    mkdirSync(dir, { recursive: true });
    writePreviewSlot(home, 1, { pid: proc.pid, startedAt, dir, url });
    const out = recordWith(rec, { ...rec.run, preview: { url, healthy: true } } as RunState);
    await store.save(out.record, out.events, rec.seq);
    return { id, proc, home, store };
  }
  const gone = async (proc: { exited: Promise<number> }) => Promise.race([proc.exited.then(() => true), Bun.sleep(10_000).then(() => false)]);

  it("rejected through the route: the worker stops its server, drops its record and clears the run's field", async () => {
    const { id, proc, home, store } = await atG2WithServer();
    try {
      const rec = (await store.load(1))!;
      const rejected = decideG2(rec.run, { person: f.ids.dimas, role: "Approver" }, "reject", "Not what we need.", Date.now(), undefined, rec.run.reviewSha!)!;
      const out = recordWith(rec, rejected);
      await store.save(out.record, out.events, rec.seq);
      expect((await runRow(id)).stage).toBe("rejected");
      expect(await advanceRun(db, job(id), { agents: () => stubAgents() })).toMatchObject({ stepped: false, why: "The run has ended." });
      expect(await gone(proc)).toBe(true);
      expect(readPreviewSlot(home, 1)).toBeNull();
      expect((await store.load(1))!.run.preview ?? null).toBeNull();
    } finally { proc.kill(); }
  });

  it("parked by the kill switch: its server stops too", async () => {
    const { id, proc, home, store } = await atG2WithServer();
    try {
      await db.update(aidlcProjects).set({ killedAt: new Date(), killedBy: f.ids.ana, killReason: "Stop everything" }).where(eq(aidlcProjects.id, projectId));
      await advanceRun(db, job(id), { agents: () => stubAgents() });
      const after = (await store.load(1))!.run;
      expect([after.stage, after.parkCause, after.preview ?? null]).toEqual(["parked", "killSwitch", null]);
      expect(await gone(proc)).toBe(true);
      expect(readPreviewSlot(home, 1)).toBeNull();
    } finally { proc.kill(); }
  });
});

// Live activity through the worker (design ruling, 23 Dec 2026): every block the agents report is censored by the engine
// before it is stored, and a step that fails still stores what it reported.
describe("live activity", () => {
  type Fn = (i: { onActivity?: (line: string) => void }, ...rest: unknown[]) => Promise<unknown>;
  /** The stub agents, each first reporting `blocks` as activity; `fail` makes every call throw after reporting. */
  const reporting = (blocks: string[], fail = false) => () => {
    const s = stubAgents();
    return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, typeof v !== "function" ? v : async (i: Parameters<Fn>[0], ...rest: unknown[]) => {
      for (const b of blocks) i?.onActivity?.(b);
      if (fail) throw new Error("agent failed");
      return (v as Fn).call(s, i, ...rest);
    }])) as ReturnType<typeof stubAgents>;
  };
  const stored = async (id: string) => (await db.select({ seq: aidlcActivity.seq, block: aidlcActivity.block }).from(aidlcActivity).where(eq(aidlcActivity.runId, id))).sort((a, b) => a.seq - b.seq).map((x) => x.block);
  const TOKEN = `ghp_${"A1b2C3d4".repeat(5)}`;

  it("a token, a secret= value and an .env file's content never reach the store; the blocks' headers do", async () => {
    const id = await submit();
    await drain(id, reporting([
      "Reading .env\nDATABASE_URL=postgres://app:hunter2pass@db/x\nAPI_KEY=abcd1234efgh",
      `Running git push\nexport GITHUB_TOKEN=${TOKEN}`,
      "Saying\nThe value is secret=opensesame99 for now.",
    ]));
    const text = (await stored(id)).join("\n");
    expect(text).toContain("Reading .env");
    expect(text).toContain("Running git push");
    for (const leaked of ["hunter2pass", "abcd1234efgh", TOKEN, "opensesame99"]) expect(text).not.toContain(leaked);
  });

  // A known limit (design ruling (i) + (iii), 23 Dec 2026): redaction reads one block at a time. A token the model splits
  // over two blocks loses its prefixed half (known prefixes are censored from a short length); the other half has no
  // prefix and reads like any text, so it stays. Blocks are whole messages or tool calls, so transport never splits one.
  it("a token split over two blocks: the half with its prefix is censored, the other half stays (a known limit)", async () => {
    const id = await submit();
    await drain(id, reporting([`Saying\nThe key starts ${TOKEN.slice(0, 14)}`, `Saying\nand ends ${TOKEN.slice(14)}`]));
    const text = (await stored(id)).join("\n");
    expect(text).not.toContain(TOKEN.slice(0, 14));
    expect(text).toContain(TOKEN.slice(14));
  });

  it("a secret across the 4 KB line is censored whole before the block is cut, so no unrecognised half is kept", async () => {
    const jwt = `eyJhbGciOiJIUzI1NiJ9.${"eyJzdWIiOiIxMjM0NTY3ODkwIn0".repeat(4)}.${"SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV".repeat(2)}`;
    const id = await submit();
    await drain(id, reporting([`Writing src/big.ts\n${"a".repeat(4096 - 60)} ${jwt} tail`]));
    const text = (await stored(id)).join("\n");
    expect(text).toContain("Writing src/big.ts");
    expect(text).not.toContain("eyJhbGciOi");
    expect(text).not.toContain("SflKxwRJ");
  });

  it("a step whose agent fails still stores the blocks it reported", async () => {
    const id = await submit();
    for (let i = 0; i < 10; i++) {
      const out = await advanceRun(db, job(id), { agents: reporting(["Reading src/greeting.ts"], true) }).catch(() => ({ more: false }));
      if ((await stored(id)).length || !out.more) break;
    }
    expect(await stored(id)).toContain("Reading src/greeting.ts");
  });
});
