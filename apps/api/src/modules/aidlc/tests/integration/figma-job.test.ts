// Bringing the design in Figma up to date after a merge (rancangan-figma.md, step 4), with agents that call nothing: who
// gets a job, what it draws and stores, how it ends, what stops it, and that the run and its merge never notice. The file
// key and the plan are made up.
import { designKeys, type DesignCheck, type DesignScreen } from "@starterkit/shared/aidlc/figma";
import { EVENT_TITLES } from "@starterkit/shared/aidlc/event-titles";
import type { RunState } from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord } from "@starterkit/shared/aidlc/store";
import type { AidlcRunDesignDto } from "@starterkit/shared/contracts/aidlc";
import { afterEach, beforeEach, describe, expect, it, setDefaultTimeout } from "bun:test";
import { and, asc, eq } from "drizzle-orm";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import path from "node:path";
import { call } from "../../../../../test/helpers/app";
import { asAppRole } from "../../../../../test/helpers/app-role";
import { db } from "../../../../kernel/db";
import { trySessionLock } from "../../../../kernel/locks";
import { activity } from "../../../audit";
import { spaces, withSpace } from "../../../spaces";
import { approvedPictures, designsRoot, purgeDesigns } from "../../designs";
import { designAfterMerge, designBeforePlan, designSweep, drawNext, type FigmaDeps, type FigmaTools, nextVersion } from "../../figma-job";
import { aidlcDecisions, aidlcDesignPictures, aidlcDesigns, aidlcOrg, aidlcProjects, aidlcRuns } from "../../schema";
import { deployHome, reposRoot } from "../../service";
import { PgRunStore } from "../../store";
import { aidlcFixture } from "./fixture";

setDefaultTimeout(60_000);
const KEY = "Fictional0File0Key0000", PLAN = "team::1";
const CART: DesignScreen = { id: "cart", name: "Cart" };
const CHECK: DesignCheck = { done: true, loose: [], unsure: [], contrast: [], contrastUnsure: [], controls: 1 };
let f: Awaited<ReturnType<typeof aidlcFixture>>, projectId = "", slug = "", dir = "", store: PgRunStore;
const at = () => ({ spaceIds: [f.spaceId], userId: null });
const git = (...a: string[]) => {
  const r = Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: dir });
  if (r.exitCode !== 0) throw new Error(r.stderr.toString());
  return r.stdout.toString().trim();
};
const set = (x: Partial<typeof aidlcProjects.$inferInsert>) => withSpace(at(), (tx) => tx.update(aidlcProjects).set(x).where(eq(aidlcProjects.id, projectId)));
const project = async () => (await withSpace(at(), (tx) => tx.select().from(aidlcProjects).where(eq(aidlcProjects.id, projectId))))[0]!;
const designs = () => withSpace(at(), (tx) => tx.select().from(aidlcDesigns).where(eq(aidlcDesigns.projectId, projectId)).orderBy(asc(aidlcDesigns.createdAt), asc(aidlcDesigns.id)));
const folders = () => (existsSync(path.join(designsRoot(), f.spaceId)) ? readdirSync(path.join(designsRoot(), f.spaceId)) : []);

/** Run `n` with its change merged on the project's main, as the engine leaves it. */
async function merged(n = 1, o: { figma?: boolean; title?: string } = {}) {
  git("checkout", "-q", "-b", `run-${n}`);
  writeFileSync(path.join(dir, `cart-${n}.txt`), `run ${n}`);
  git("add", "-A");
  git("commit", "-q", "-m", "work");
  git("checkout", "-q", "main");
  git("merge", "-q", "--no-ff", "-m", `Merge run ${n}: change ${n}`, `run-${n}`);
  const sha = git("rev-parse", "main"), a = requestRecord({ id: n, title: `Change ${n}`, text: "Show the total.", requester: f.ids.rina, at: 1 });
  await store.create(a.record, a.events);
  const rec = (await store.load(n))!;
  const out = recordWith(rec, { ...rec.run, stage: "merged", applying: null, log: [...rec.run.log, { actor: "Orchestrator", title: o.title ?? EVENT_TITLES.merged, text: `Merged into main as ${sha.slice(0, 7)}.`, at: 2 }] });
  await store.save(out.record, out.events, rec.seq);
  const [run] = await withSpace(at(), (tx) => tx.update(aidlcRuns).set({ figma: o.figma ?? true }).where(and(eq(aidlcRuns.projectId, projectId), eq(aidlcRuns.number, n))).returning());
  return { id: run!.id, sha };
}
/** The UI/UX Designer turned on or off, in the project or by an Admin everywhere, as their own pages do it. */
const agentEverywhere = async (on: boolean) => {
  const { version } = (await (await call("GET", "/v1/aidlc/admin/agents", { token: f.superadmin })).json()) as { version: number | null };
  expect((await call("POST", "/v1/aidlc/admin/agents", { token: f.superadmin, body: { baseVersion: version, agent: "Designer", on } })).status).toBe(200);
};
const AGENT_OFF: [string, () => Promise<unknown>, () => Promise<unknown>][] = [
  ["the UI/UX Designer off in the project", () => set({ agentRoles: ["Architect"] }), () => set({ agentRoles: ["Designer"] })],
  ["the UI/UX Designer off everywhere, by an Admin", () => agentEverywhere(false), () => agentEverywhere(true)],
];
type Draw = Parameters<FigmaTools["draw"]>[0];
type Drawn = Awaited<ReturnType<FigmaTools["draw"]>>;
type Read = Awaited<ReturnType<FigmaTools["screens"]>>;
const paid = (cost: number) => ({ cost, ms: 1_000, costLowerBound: false });
/** What the engine's drawing leaves: every picture in its folder. */
async function drawAll(j: Draw): Promise<Drawn> {
  if ("planKey" in j.file) await j.onFile(KEY);
  const pictures = designKeys(j.screens).map((key, i) => {
    const file = `${key}.png`;
    mkdirSync(path.dirname(path.join(j.outDir, file)), { recursive: true });
    writeFileSync(path.join(j.outDir, file), `a fictional picture of ${key}`);
    return { key, file, nodeId: `1:${i}`, width: 1440, height: 900 };
  });
  await j.onCall({ step: "version", ...paid(0) });
  await j.onCall({ step: "draw", ...paid(1) });
  return { ok: true, pictures: pictures.reverse(), check: CHECK, notInCode: ["cart/stale"] };
}
/** Drawing begun, then ended by the kill switch before it said what it cost. */
async function cutShort(j: Draw): Promise<Drawn> {
  await j.onCall({ step: "version", ...paid(0) });
  await untilStopped(j.signal);
  await j.onCall({ step: "draw", cost: 0, ms: 5, costLowerBound: true });
  return { ok: false, reason: "stopped" };
}
function deps(o: { screens?: (j: Parameters<FigmaTools["screens"]>[0]) => Promise<Read>; draw?: (j: Draw) => Promise<Drawn> } & Partial<Omit<FigmaDeps, "tools">> = {}) {
  const { screens, draw, ...more } = o, seen = { read: [] as Parameters<FigmaTools["screens"]>[0][], drawn: [] as Draw[], released: 0 };
  const tools: FigmaTools = {
    checkout: async (repo, to, sha) => { rmSync(to, { recursive: true, force: true }); mkdirSync(path.dirname(to), { recursive: true }); git("worktree", "prune"); expect(repo).toBe(dir); git("worktree", "add", "--detach", "--force", to, sha); },
    release: async (_repo, to) => { seen.released++; git("worktree", "remove", "--force", to); },
    screens: async (j) => { seen.read.push(j); return screens ? screens(j) : { ok: true, screens: [CART], ...paid(0.25) }; },
    draw: async (j) => { seen.drawn.push(j); return (draw ?? drawAll)(j); },
  };
  return { seen, deps: { tools, live: true, plan: PLAN, pollMs: 20, ...more } satisfies FigmaDeps };
}
const job = () => ({ spaceId: f.spaceId, projectId });
/** Until the kill switch reaches the call under way. */
const untilStopped = (signal: AbortSignal) => new Promise<void>((done) => (signal.aborted ? done() : signal.addEventListener("abort", () => done(), { once: true })));

beforeEach(async () => {
  f = await aidlcFixture();
  slug = `figma-job-${Math.random().toString(36).slice(2, 8)}`;
  dir = path.join(reposRoot()!, slug);
  mkdirSync(dir, { recursive: true });
  git("init", "-q", "-b", "main");
  writeFileSync(path.join(dir, "index.html"), "<p>hi</p>");
  git("add", "-A");
  git("commit", "-q", "-m", "init");
  projectId = Bun.randomUUIDv7();
  await withSpace(at(), (tx) => tx.insert(aidlcProjects).values({ id: projectId, spaceId: f.spaceId, name: "Tasks app", repoPath: slug, live: true, agentRoles: ["Designer"], figma: "on" }));
  store = new PgRunStore({ spaceId: f.spaceId, projectId, on: db });
});
afterEach(() => {
  if (slug) rmSync(dir, { recursive: true, force: true });
  if (projectId) rmSync(deployHome(projectId), { recursive: true, force: true });
  if (f) rmSync(path.join(designsRoot(), f.spaceId), { recursive: true, force: true });
});

describe("who gets a design after a merge", () => {
  it("a run sent with Figma, once, however often it is asked", async () => {
    const run = await merged();
    expect(await Promise.all([designAfterMerge(db, f.spaceId, run.id), designAfterMerge(db, f.spaceId, run.id)]).then((x) => x.sort())).toEqual([false, true]);
    await designSweep(db);
    expect(await designs()).toMatchObject([{ runId: run.id, state: "pending", screens: [], attempts: 1, costUsd: 0 }]);
  });

  it("never one when the run was sent without Figma, or before the merge", async () => {
    const without = await merged(2, { figma: false }), before = await merged(3, { title: "Built" });
    for (const id of [without.id, before.id]) expect(await designAfterMerge(db, f.spaceId, id)).toBe(false);
    expect(await designs()).toEqual([]);
  });

  for (const [name, off, on] of [...AGENT_OFF, ["Figma off", () => set({ figma: "off" }), () => set({ figma: "on" })] satisfies (typeof AGENT_OFF)[number]]) {
    it(`merges with ${name} are written down as not drawn, so turning it on again draws none of them, and costs nothing`, async () => {
      const asked = await merged(), swept = await merged(2);
      await off();
      // One merge told by the worker, one whose worker died: the sweep writes that one down while it is still off.
      expect(await designAfterMerge(db, f.spaceId, asked.id)).toBe(false);
      await designSweep(db);
      const skipped = (runId: string) => ({ runId, state: "skipped", reason: "off", costUsd: 0, calls: [], commit: null });
      expect(await designs()).toMatchObject([skipped(asked.id), skipped(swept.id)]);
      await on();
      await designSweep(db);
      const x = deps();
      expect([await drawNext(db, job(), x.deps), x.seen.read.length, x.seen.drawn.length, (await designs()).length]).toEqual([null, 0, 0, 2]);
      const { design } = (await (await call("GET", `${f.base}/runs/${asked.id}/design`, { token: f.token.owen })).json()) as AidlcRunDesignDto;
      expect(design).toMatchObject({ state: "skipped", reason: "off", mayRetry: false });
      // The next merge is drawn as ever.
      const next = await merged(3);
      await designSweep(db);
      expect(await drawNext(db, job(), deps().deps)).toBe("done");
      expect((await designs()).at(-1)).toMatchObject({ runId: next.id, state: "done", version: "1.0.0" });
    });
  }

  it("the sweep asks for the one a stopped worker never asked for; an old merge is left alone", async () => {
    const run = await merged();
    await designSweep(db, () => Date.now() + 8 * 86_400_000);
    expect(await designs()).toEqual([]);
    await designSweep(db);
    await designSweep(db);
    const x = deps();
    expect([await drawNext(db, job(), x.deps), await drawNext(db, job(), x.deps), x.seen.drawn.length]).toEqual(["done", null, 1]);
    expect(await designs()).toMatchObject([{ runId: run.id, state: "done" }]);
  });

  it("the sweep and the clean-up see every space's designs as the worker's own database role", async () => {
    await merged();
    await db.transaction(async (tx) => {
      await asAppRole(tx);
      await designSweep(tx);
    });
    expect(await designs()).toMatchObject([{ state: "pending" }]);
    await drawNext(db, job(), deps().deps);
    const [d] = await designs(), old = new Date(Date.now() - 2 * 86_400_000);
    utimesSync(path.join(designsRoot(), f.spaceId, d!.id), old, old);
    expect(await db.transaction(async (tx) => { await asAppRole(tx); return purgeDesigns(tx); })).toBe(0);
  });
});

describe("drawing it", () => {
  it("reads the screens of this run's merge, makes the project's file, stores every picture and is v1.0.0; the run stays as it was", async () => {
    const run = await merged(), before = await store.load(1);
    await merged(2);
    await designAfterMerge(db, f.spaceId, run.id);
    const x = deps();
    expect(await drawNext(db, job(), x.deps)).toBe("done");
    expect(x.seen.read[0]).toMatchObject({ files: ["cart-1.txt"], known: [], brief: "Change 1\n\nShow the total." });
    const j = x.seen.drawn[0]!;
    expect(j).toMatchObject({ file: { planKey: PLAN, name: "Tasks app" }, screens: [CART], version: { now: "1.0.0", before: null }, basis: "app", runDir: ".aidlc/runs/1/", project: "Tasks app" });
    expect(j.frames).toBeUndefined();
    expect((await project()).figmaFileKey).toBe(KEY);
    const [d] = await designs();
    expect(d).toMatchObject({ state: "done", version: "1.0.0", screens: [CART], checked: CHECK, notInCode: ["cart/stale"], costUsd: 1.25, ms: 3_000, costLowerBound: false, reason: null, basis: "app", keptVersion: "Before v1.0.0" });
    expect(d!.calls).toEqual([{ step: "screens", ...paid(0.25) }, { step: "version", ...paid(0) }, { step: "draw", ...paid(1) }]);
    const pictures = await withSpace(at(), (tx) => tx.select().from(aidlcDesignPictures).where(eq(aidlcDesignPictures.designId, d!.id)).orderBy(asc(aidlcDesignPictures.position)));
    expect(pictures.map((y) => y.key)).toEqual(designKeys([CART]));
    // Seen through the web's own route, which checks each picture's bytes.
    const { design } = (await (await call("GET", `${f.base}/runs/${run.id}/design`, { token: f.token.obi })).json()) as AidlcRunDesignDto;
    const one = await call("GET", `${f.base}/designs/${d!.id}/pictures/${design!.pictures[2]!.id}`, { token: f.token.obi });
    expect([one.status, await one.text()]).toEqual([200, "a fictional picture of cart/data-light"]);
    expect(await store.load(1)).toEqual(before);
    expect([x.seen.released, existsSync(path.join(deployHome(projectId), "design"))]).toEqual([1, false]);
    expect(readdirSync(path.join(designsRoot(), f.spaceId, d!.id)).every((n) => n.endsWith(".png"))).toBe(true);
  });

  it("the next one is the next patch in the same file, and names the screens drawn before", async () => {
    for (const n of [1, 2]) await designAfterMerge(db, f.spaceId, (await merged(n)).id);
    const x = deps();
    expect([await drawNext(db, job(), x.deps), await drawNext(db, job(), x.deps), await drawNext(db, job(), x.deps)]).toEqual(["done", "done", null]);
    expect(x.seen.drawn[1]).toMatchObject({ file: { key: KEY }, version: { now: "1.0.1", before: "1.0.0" } });
    expect(x.seen.read[1]!.known).toEqual([CART]);
    expect((await designs()).map((d) => d.version)).toEqual(["1.0.0", "1.0.1"]);
  });

  it("a merge that changed no screen draws nothing, and says what the reading cost", async () => {
    await designAfterMerge(db, f.spaceId, (await merged()).id);
    const x = deps({ screens: async () => ({ ok: true, screens: [], ...paid(0.1) }) });
    expect(await drawNext(db, job(), x.deps)).toBe("skipped");
    expect([x.seen.drawn.length, x.seen.released]).toEqual([0, 1]);
    expect(await designs()).toMatchObject([{ state: "skipped", costUsd: 0.1, version: null }]);
  });
});

describe("when it does not work", () => {
  const one = async (o: Parameters<typeof deps>[0]) => { const x = deps(o); return { x, end: await drawNext(db, job(), x.deps), d: (await designs()).at(-1)! }; };

  it("fails with the engine's reason, its cost and the frames it had, and no picture on disk; nothing tries again by itself", async () => {
    await designAfterMerge(db, f.spaceId, (await merged()).id);
    const { end, d } = await one({ draw: async (j) => { await drawAll(j); return { ok: false, reason: "pictures", frames: { "cart/data-light": "1:2" }, notInCode: ["cart/stale"] }; } });
    expect([end, d]).toMatchObject(["failed", { state: "failed", reason: "pictures", frames: { "cart/data-light": "1:2" }, notInCode: ["cart/stale"], costUsd: 1.25, screens: [CART] }]);
    expect(folders()).toEqual([]);
    // The file it made is the project's from now on, never a second one.
    expect((await project()).figmaFileKey).toBe(KEY);
    await designSweep(db);
    expect(await drawNext(db, job(), deps().deps)).toBeNull();
    expect((await store.load(1))!.run.stage).toBe("merged");
  });

  it("no plan to make the first file in, or no merge to be found: fails before anything costs money", async () => {
    await designAfterMerge(db, f.spaceId, (await merged()).id);
    const a = await one({ plan: "" });
    expect([a.d.reason, a.d.costUsd, a.x.seen.read.length]).toEqual(["noPlan", 0, 0]);
    await designAfterMerge(db, f.spaceId, (await merged(2)).id);
    await set({ repoPath: `${slug}-gone` });
    const b = await one({});
    expect([b.d.reason, b.x.seen.read.length]).toEqual(["noMerge", 0]);
  });

  it("the screens can't be read, or the call throws: failed, the cost known to be higher when it was cut", async () => {
    await designAfterMerge(db, f.spaceId, (await merged()).id);
    expect((await one({ screens: async () => ({ ok: false, reason: "screens", ...paid(0.2) }) })).d).toMatchObject({ reason: "screens", costUsd: 0.2, costLowerBound: false });
    await designAfterMerge(db, f.spaceId, (await merged(2)).id);
    expect((await one({ draw: async () => { throw new Error("secret words"); } })).d).toMatchObject({ reason: "failed", costUsd: 0.25, costLowerBound: true });
  });

  it("a drawing that lacks a picture is not done", async () => {
    await designAfterMerge(db, f.spaceId, (await merged()).id);
    const { d } = await one({ draw: async (j) => { const r = await drawAll(j); return r.ok ? { ...r, pictures: r.pictures.slice(1) } : r; } });
    expect(d).toMatchObject({ state: "failed", reason: "pictures" });
    expect(folders()).toEqual([]);
  });

  it("one a dead worker left running ends as interrupted, and the next in line is drawn", async () => {
    await designAfterMerge(db, f.spaceId, (await merged()).id);
    await withSpace(at(), (tx) => tx.update(aidlcDesigns).set({ state: "running", startedAt: new Date() }).where(eq(aidlcDesigns.projectId, projectId)));
    await designAfterMerge(db, f.spaceId, (await merged(2)).id);
    expect(await drawNext(db, job(), deps().deps)).toBe("done");
    expect(await designs()).toMatchObject([{ state: "failed", reason: "interrupted", costLowerBound: true }, { state: "done", version: "1.0.0" }]);
  });

  it("while another worker draws for the project, nothing starts and its row is left alone", async () => {
    await designAfterMerge(db, f.spaceId, (await merged()).id);
    await withSpace(at(), (tx) => tx.update(aidlcDesigns).set({ state: "running", startedAt: new Date() }).where(eq(aidlcDesigns.projectId, projectId)));
    const { $client } = db;
    await trySessionLock($client, "aidlcDesign", projectId, async () => { expect(await drawNext(db, job(), deps().deps)).toBeNull(); });
    expect(await designs()).toMatchObject([{ state: "running" }]);
  });

  it("a row ended meanwhile takes no result: no picture stays", async () => {
    await designAfterMerge(db, f.spaceId, (await merged()).id);
    const { end, d } = await one({ draw: async (j) => { await withSpace(at(), (tx) => tx.update(aidlcDesigns).set({ state: "failed", reason: "interrupted", finishedAt: new Date() }).where(eq(aidlcDesigns.projectId, projectId))); return drawAll(j); } });
    expect([end, d.reason, folders()]).toEqual(["failed", "interrupted", []]);
  });
});

describe("Try again", () => {
  const retry = (id: string, token = f.token.owen) => call("POST", `/v1/spaces/${f.spaceId}/aidlc/runs/${id}/design/retry`, { token });
  const frames = { "cart/light": "1:0" };
  const pictures = async (j: Draw): Promise<Drawn> => { await j.onCall({ step: "version", ...paid(0) }); return { ok: false, reason: "pictures", frames, notInCode: ["cart/stale"] }; };
  const activityOf = (id: string) => db.select({ action: activity.action, after: activity.after }).from(activity).where(and(eq(activity.targetId, id), eq(activity.action, "aidlc.run_design")));

  it("a Product Owner only; no session is 401, an unknown run 404; a refused press writes nothing", async () => {
    const run = await merged();
    await designAfterMerge(db, f.spaceId, run.id);
    await drawNext(db, job(), deps({ draw: pictures }).deps);
    expect((await call("POST", `/v1/spaces/${f.spaceId}/aidlc/runs/${run.id}/design/retry`, {})).status).toBe(401);
    for (const who of ["rina", "obi", "mira"] as const) expect((await retry(run.id, f.token[who])).status, who).toBe(403);
    expect((await retry(Bun.randomUUIDv7())).status).toBe(404);
    expect((await retry("nope")).status).toBe(404);
    // The page offers the button by the same permission the route asks for, not by a role: a Superadmin holds it without one.
    const mayRetry = async (token: string) => ((await (await call("GET", `${f.base}/runs/${run.id}/design`, { token })).json()) as AidlcRunDesignDto).design!.mayRetry;
    expect([await mayRetry(f.token.owen), await mayRetry(f.superadmin), await mayRetry(f.token.obi)]).toEqual([true, true, false]);
    expect(await designs()).toHaveLength(1);
    expect(await activityOf(run.id)).toEqual([]);
  });

  it("only a failed one: none yet, waiting, done and skipped are refused, and so is a project that left Figma", async () => {
    const run = await merged();
    const code = async () => { const x = await retry(run.id); return [x.status, ((await x.json()) as { error?: { code: string } }).error?.code]; };
    expect(await code()).toEqual([409, "invalid_state"]);
    await designAfterMerge(db, f.spaceId, run.id);
    expect(await code()).toEqual([409, "invalid_state"]);
    await drawNext(db, job(), deps().deps);
    expect(await code()).toEqual([409, "invalid_state"]);
    const skipped = await merged(2);
    await designAfterMerge(db, f.spaceId, skipped.id);
    expect(await drawNext(db, job(), deps({ screens: async () => ({ ok: true, screens: [], ...paid(0.1) }) }).deps)).toBe("skipped");
    expect((await retry(skipped.id)).status).toBe(409);
    const failed = await merged(3);
    await designAfterMerge(db, f.spaceId, failed.id);
    expect(await drawNext(db, job(), deps({ draw: pictures }).deps)).toBe("failed");
    await set({ figma: "off" });
    expect((await retry(failed.id)).status).toBe(409);
    expect(await designs()).toHaveLength(3);
    await set({ figma: "on" });
    expect((await retry(failed.id)).status).toBe(202);
  });

  for (const [name, off, on] of AGENT_OFF) {
    it(`refused with ${name}, naming the agent, and nothing is written`, async () => {
      const run = await merged();
      await designAfterMerge(db, f.spaceId, run.id);
      await drawNext(db, job(), deps({ draw: pictures }).deps);
      await off();
      const x = await retry(run.id);
      expect([x.status, await x.json()]).toMatchObject([409, { error: { code: "invalid_state", message: expect.stringContaining("UI/UX Designer") } }]);
      expect([(await designs()).length, await activityOf(run.id)]).toEqual([1, []]);
      await on();
      expect((await retry(run.id)).status).toBe(202);
    });
  }

  it("pictures that were missing are taken again of the same frames, screens not read again; two presses make one", async () => {
    const run = await merged();
    await designAfterMerge(db, f.spaceId, run.id);
    await drawNext(db, job(), deps({ draw: pictures }).deps);
    await set({ figmaFileKey: KEY });
    // The app moved on, by a request that changed no screen: the same frames still show the commit they were drawn from.
    await merged(2);
    const both = await Promise.all([retry(run.id), retry(run.id)]);
    expect(both.map((x) => x.status).sort()).toEqual([202, 409]);
    expect(await activityOf(run.id)).toEqual([{ action: "aidlc.run_design", after: { attempt: 2 } }]);
    const { seen, deps: d } = deps();
    expect(await drawNext(db, job(), d)).toBe("done");
    expect(seen.read).toHaveLength(0);
    expect(seen.drawn[0]).toMatchObject({ frames, notInCode: ["cart/stale"], screens: [CART] });
    expect((await designs()).map((x) => [x.state, x.attempts, x.requestedBy])).toEqual([["failed", 1, null], ["done", 2, f.ids.owen]]);
    expect((await designs()).map((x) => x.commit)).toEqual([run.sha, run.sha]);
  });

  it("once a later design came between, it is drawn anew from the app as it is now, never of frames that may be gone", async () => {
    const first = await merged();
    await designAfterMerge(db, f.spaceId, first.id);
    await drawNext(db, job(), deps({ draw: pictures }).deps);
    await set({ figmaFileKey: KEY });
    const second = await merged(2);
    await designAfterMerge(db, f.spaceId, second.id);
    expect(await drawNext(db, job(), deps().deps)).toBe("done");
    expect((await retry(first.id)).status).toBe(202);
    let now = "";
    const { seen, deps: d } = deps({ draw: async (j) => { now = readFileSync(path.join(j.dir, "cart-2.txt"), "utf8"); return drawAll(j); } });
    expect(await drawNext(db, job(), d)).toBe("done");
    expect(seen.drawn[0]).not.toHaveProperty("frames");
    expect([now, seen.drawn[0]!.version]).toEqual(["run 2", { now: "1.0.1", before: "1.0.0" }]);
    const read = async (id: string) => ((await (await call("GET", `/v1/spaces/${f.spaceId}/aidlc/runs/${id}/design`, { token: f.token.owen })).json()) as AidlcRunDesignDto).design!;
    expect(await read(first.id)).toMatchObject({ commit: second.sha, laterApp: true });
    expect(await read(second.id)).toMatchObject({ commit: second.sha, laterApp: false });
  });
});

describe("the kill switches", () => {
  const org = (on: boolean) => db.transaction((tx) => tx.insert(aidlcOrg).values({ killedAt: on ? new Date() : null, killReason: on ? "stop" : null }).onConflictDoUpdate({ target: aidlcOrg.id, set: { killedAt: on ? new Date() : null, killReason: on ? "stop" : null } }));
  const STOPS: [string, () => Promise<unknown>, () => Promise<unknown>][] = [
    ["the project's", () => set({ killedAt: new Date(), killReason: "stop" }), () => set({ killedAt: null, killReason: null })],
    ["the organisation's", () => org(true), () => org(false)],
    ["Figma turned off", () => set({ figma: "off" }), () => set({ figma: "on" })],
    ...AGENT_OFF,
    ["an archived space", () => db.update(spaces).set({ status: "archived" }).where(eq(spaces.id, f.spaceId)), () => db.update(spaces).set({ status: "active" }).where(eq(spaces.id, f.spaceId))],
  ];
  for (const [name, stop, lift] of STOPS) {
    it(`${name}: a waiting design waits, and one being drawn is stopped`, async () => {
      await designAfterMerge(db, f.spaceId, (await merged()).id);
      await stop();
      const x = deps();
      expect(await drawNext(db, job(), x.deps)).toBeNull();
      expect([x.seen.read.length, (await designs())[0]!.state]).toEqual([0, "pending"]);
      await lift();
      const y = deps({ draw: async (j) => { await stop(); return cutShort(j); } });
      expect(await drawNext(db, job(), y.deps)).toBe("failed");
      expect(await designs()).toMatchObject([{ state: "failed", reason: "stopped", costUsd: 0.25, costLowerBound: true, keptVersion: "Before v1.0.0" }]);
      await lift();
    });
  }

  it("a worker that shuts down stops it too; with the live switch off nothing starts", async () => {
    await designAfterMerge(db, f.spaceId, (await merged()).id);
    expect(await drawNext(db, job(), deps({ live: false }).deps)).toBeNull();
    const down = new AbortController();
    const x = deps({ signal: down.signal, draw: async (j) => { down.abort(); return cutShort(j); } });
    expect(await drawNext(db, job(), x.deps)).toBe("failed");
    // What the web needs to say that a page may be left in Figma, and which version has the file from before.
    const run = (await designs())[0]!.runId, { design } = (await (await call("GET", `${f.base}/runs/${run}/design`, { token: f.token.obi })).json()) as AidlcRunDesignDto;
    expect(design).toMatchObject({ state: "failed", reason: "stopped", basis: "app", begun: true, keptVersion: "Before v1.0.0" });
  });

  it("a worker that dies half way leaves what was spent so far", async () => {
    await designAfterMerge(db, f.spaceId, (await merged()).id);
    let seen: unknown;
    await drawNext(db, job(), deps({ draw: async (j) => { await j.onCall({ step: "version", ...paid(0.1) }); seen = (await designs())[0]; return { ok: false, reason: "failed" }; } }).deps);
    expect(seen).toMatchObject({ state: "running", costUsd: 0.35, keptVersion: "Before v1.0.0", calls: [{ step: "screens" }, { step: "version" }] });
  });
});

it("the version after the last one, by number", () => {
  expect(nextVersion([])).toEqual({ now: "1.0.0", before: null });
  expect(nextVersion(["1.0.9", "1.0.10", "1.0.2"])).toEqual({ now: "1.0.11", before: "1.0.10" });
});

it("clears picture folders no design holds after a day, and nothing else", async () => {
  await designAfterMerge(db, f.spaceId, (await merged()).id);
  await drawNext(db, job(), deps().deps);
  const root = path.join(designsRoot(), f.spaceId), old = new Date(Date.now() - 2 * 86_400_000), [d] = await designs();
  const [left, fresh, other] = [Bun.randomUUIDv7(), Bun.randomUUIDv7(), "notes"];
  for (const n of [left, fresh, other]) { mkdirSync(path.join(root, n)); writeFileSync(path.join(root, n, "x.png"), "x"); }
  for (const n of [left, other, d!.id]) utimesSync(path.join(root, n), old, old);
  expect(await purgeDesigns(db)).toBe(1);
  expect(folders().sort()).toEqual([d!.id, fresh, other].sort());
  expect(readFileSync(path.join(root, other, "x.png"), "utf8")).toBe("x");
});

describe("a new app: its design is drawn before the plan is approved (step 6)", () => {
  const BASE = "b".repeat(64);
  /** Run `n` where the engine leaves it: its plan and design on its own branch, waiting for the plan's approval. */
  async function waiting(n = 1, more: Partial<RunState> = {}) {
    git("checkout", "-q", "-b", `aidlc/run-${n}`, "main");
    mkdirSync(path.join(dir, `.aidlc/runs/${n}`), { recursive: true });
    writeFileSync(path.join(dir, `.aidlc/runs/${n}/design.md`), `# Design ${n}`);
    git("add", "-A");
    git("commit", "-q", "-m", "design");
    const sha = git("rev-parse", "HEAD"), a = requestRecord({ id: n, title: `New app ${n}`, text: "Build a cart.", requester: f.ids.rina, at: 1, roles: ["Designer"], designFirst: true });
    git("checkout", "-q", "main");
    await store.create(a.record, a.events);
    await put(n, { stage: "g1", applying: null, designRound: 1, baselineVersion: BASE, roster: [{ agent: "Designer", assigned: true, reason: "uiTasks" }], ...more });
    const [run] = await withSpace(at(), (tx) => tx.update(aidlcRuns).set({ figma: true }).where(and(eq(aidlcRuns.projectId, projectId), eq(aidlcRuns.number, n))).returning());
    return { id: run!.id, sha };
  }
  const put = async (n: number, x: Partial<RunState>) => {
    const rec = (await store.load(n))!, out = recordWith(rec, { ...rec.run, ...x, log: [...(x.log ?? rec.run.log), { actor: "Orchestrator", title: "Step", text: "", at: 2 }] });
    await store.save(out.record, out.events, rec.seq);
  };
  const seen = async (id: string) => (await (await call("GET", `${f.base}/runs/${id}/design`, { token: f.token.obi })).json()) as AidlcRunDesignDto;
  const decide = (id: string, body: object) => call("POST", `${f.base}/runs/${id}/decisions`, { token: f.token.owen, body: { gate: "g1", reason: "", version: BASE, ...body } });

  it("asked once per round, drawn from the run's own branch, its screens read from design.md", async () => {
    const run = await waiting(), { deps: d, seen: s } = deps({ screens: async () => ({ ok: true, screens: [CART], ...paid(0.1) }) });
    expect(await Promise.all([designBeforePlan(db, f.spaceId, run.id), designBeforePlan(db, f.spaceId, run.id)]).then((x) => x.sort())).toEqual([false, true]);
    await designSweep(db);
    expect(await designs()).toMatchObject([{ state: "pending", basis: "design", round: 1 }]);
    expect((await seen(run.id)).plan).toBe("waiting");
    expect(await drawNext(db, job(), d)).toBe("done");
    expect(s.read[0]).toMatchObject({ files: [], planned: ".aidlc/runs/1/design.md" });
    expect(s.drawn[0]).toMatchObject({ basis: "design", runDir: ".aidlc/runs/1/", version: { now: "1.0.0", before: null } });
    expect(await designs()).toMatchObject([{ state: "done", commit: run.sha }]);
    expect(await seen(run.id)).toMatchObject({ plan: "ready", design: { laterApp: false, state: "done" } });
  });

  it("a worker that died before asking, or Figma turned on again, is made up for by the sweep", async () => {
    const run = await waiting();
    await set({ figma: "off" });
    await designSweep(db);
    expect([await designs(), (await seen(run.id)).plan]).toEqual([[], "none"]);
    await set({ figma: "on" });
    await designSweep(db);
    expect(await designs()).toHaveLength(1);
  });

  it("the plan is approved with the design that was seen, and never before its pictures are there", async () => {
    const run = await waiting(), { deps: d } = deps();
    expect((await decide(run.id, { choice: "approve" })).status).toBe(409);
    await designBeforePlan(db, f.spaceId, run.id);
    const early = await decide(run.id, { choice: "approve" });
    expect([early.status, ((await early.json()) as { error: { reason: { key: string } } }).error.reason.key]).toEqual([409, "refusal.designNotReady"]);
    await drawNext(db, job(), d);
    const [row] = await designs();
    for (const design of [undefined, Bun.randomUUIDv7()]) {
      const other = await decide(run.id, { choice: "approve", ...(design ? { design } : {}) });
      expect([other.status, ((await other.json()) as { error: { reason: { key: string } } }).error.reason.key]).toEqual([409, "refusal.designChanged"]);
    }
    expect((await decide(run.id, { choice: "approve", design: row!.id })).status).toBe(200);
    const [kept] = await withSpace(at(), (tx) => tx.select().from(aidlcDecisions).where(eq(aidlcDecisions.runId, run.id)));
    expect(kept).toMatchObject({ gate: "g1", choice: "approve", designId: row!.id });
    expect((await store.load(1))!.run.log.at(-1)!.text).toContain("design v1.0.0");
    expect((await seen(run.id)).plan).toBe("none");
    // What was approved reaches who builds and who checks; a picture changed on disk does not.
    const given = await approvedPictures(db, f.spaceId, run.id);
    expect([given.length, given[0]!.name, given.map((x) => x.name).includes("cart-loading-dark.png")]).toEqual([designKeys([CART]).length, "design-system-light.png", true]);
    writeFileSync(given[0]!.file, "changed");
    expect(await approvedPictures(db, f.spaceId, run.id)).toHaveLength(given.length - 1);
  });

  it("a change asked at G1 does not wait for the design; the next round is drawn anew as the next version", async () => {
    const run = await waiting(), { deps: d } = deps();
    await designBeforePlan(db, f.spaceId, run.id);
    await drawNext(db, job(), d);
    expect((await decide(run.id, { choice: "change", reason: "Bigger buttons" })).status).toBe(200);
    await put(1, { stage: "g1", designRound: 2 });
    expect((await seen(run.id)).plan).toBe("waiting");
    expect(await designBeforePlan(db, f.spaceId, run.id)).toBe(true);
    await drawNext(db, job(), d);
    expect((await designs()).map((x) => [x.round, x.version, x.state])).toEqual([[1, "1.0.0", "done"], [2, "1.0.1", "done"]]);
  });

  it("one that waits for a plan that moved on is not drawn; one whose run is parked there is held", async () => {
    const run = await waiting(), { deps: d, seen: s } = deps();
    await designBeforePlan(db, f.spaceId, run.id);
    await put(1, { stage: "parked", from: "g1", parkCause: "stopped" });
    expect(await drawNext(db, job(), d)).toBeNull();
    expect(await designs()).toMatchObject([{ state: "pending" }]);
    await put(1, { stage: "planning", from: null, parkCause: null });
    expect(await drawNext(db, job(), d)).toBeNull();
    expect(await designs()).toMatchObject([{ state: "skipped", reason: null }]);
    expect(s.drawn).toHaveLength(0);
  });

  it("a plan changed while it is drawn stops the drawing, and a failed one is tried again only while its plan waits", async () => {
    const run = await waiting(), again = () => call("POST", `${f.base}/runs/${run.id}/design/retry`, { token: f.token.owen });
    await designBeforePlan(db, f.spaceId, run.id);
    const { deps: d } = deps({ draw: async (j) => { await decide(run.id, { choice: "change", reason: "Another look" }); return cutShort(j); } });
    expect(await drawNext(db, job(), d)).toBe("failed");
    expect((await designs())[0]).toMatchObject({ state: "failed", reason: "stopped" });
    expect([(await again()).status, (await seen(run.id)).design?.mayRetry]).toEqual([409, false]);
    await put(1, { stage: "g1", designRound: 1 });
    expect((await seen(run.id)).plan).toBe("failed");
    expect((await again()).status).toBeLessThan(300);
    expect((await designs()).map((x) => [x.state, x.round, x.attempts])).toEqual([["failed", 1, 1], ["pending", 1, 2]]);
  });

  it("without a design on its branch, or a design without screens, it fails with that reason", async () => {
    const run = await waiting(), none = deps({ screens: async () => ({ ok: true, screens: [], ...paid(0.1) }) });
    await designBeforePlan(db, f.spaceId, run.id);
    expect(await drawNext(db, job(), none.deps)).toBe("failed");
    git("branch", "-D", "aidlc/run-1");
    await waitingAgain(run.id);
    expect(await drawNext(db, job(), deps().deps)).toBe("failed");
    expect((await designs()).map((x) => x.reason)).toEqual(["noDesign", "noDesign"]);
  });
  const waitingAgain = async (id: string) => expect((await call("POST", `${f.base}/runs/${id}/design/retry`, { token: f.token.owen })).status).toBeLessThan(300);

  it("the app built from an approved design is not drawn again after its merge", async () => {
    const run = await waiting(), { deps: d } = deps();
    await designBeforePlan(db, f.spaceId, run.id);
    await drawNext(db, job(), d);
    expect((await decide(run.id, { choice: "approve", design: (await designs())[0]!.id })).status).toBe(200);
    await put(1, { stage: "merged", log: [...(await store.load(1))!.run.log, { actor: "Orchestrator", title: EVENT_TITLES.merged, text: "Merged into main as abcdef1.", at: 3 }] });
    expect(await designAfterMerge(db, f.spaceId, run.id)).toBe(false);
  });

  it("a design of a plan that was sent back does not stand for the app: approved without one, the merge is drawn, also by the sweep", async () => {
    const run = await waiting(), { deps: d } = deps();
    await designBeforePlan(db, f.spaceId, run.id);
    await drawNext(db, job(), d);
    expect((await decide(run.id, { choice: "change", reason: "Another look" })).status).toBe(200);
    await put(1, { stage: "g1", designRound: 2, applying: null });
    await designBeforePlan(db, f.spaceId, run.id);
    await set({ figma: "off" });
    // Its plan is approved without a design, so the drawing that waited is closed even while nothing may be drawn.
    expect((await decide(run.id, { choice: "approve" })).status).toBe(200);
    expect(await drawNext(db, job(), d)).toBeNull();
    expect((await designs()).map((x) => x.state)).toEqual(["done", "skipped"]);
    await set({ figma: "on" });
    await put(1, { stage: "merged", log: [...(await store.load(1))!.run.log, { actor: "Orchestrator", title: EVENT_TITLES.merged, text: "Merged into main as abcdef1.", at: 3 }] });
    await designSweep(db);
    expect((await designs()).map((x) => [x.basis, x.state])).toEqual([["design", "done"], ["design", "skipped"], ["app", "pending"]]);
  });

  it("a closed drawing does not hold its plan for ever: back at the same round, a new one is asked for", async () => {
    const run = await waiting(), { deps: d } = deps();
    await designBeforePlan(db, f.spaceId, run.id);
    await put(1, { stage: "planning" });
    await drawNext(db, job(), d);
    await put(1, { stage: "g1" });
    expect(await designBeforePlan(db, f.spaceId, run.id)).toBe(true);
    expect((await designs()).map((x) => x.state)).toEqual(["skipped", "pending"]);
  });

  it("only a request to a new app nothing was built in yet is designed first", async () => {
    const first = async () => {
      const r = await call("POST", `${f.base}/runs`, { token: f.token.rina, body: { title: "Add a guest book", text: "A page where visitors leave a note." } });
      const { id, number } = (await r.json()) as { id: string; number: number };
      return { id, number, first: (await store.load(number))!.run.designFirst ?? false };
    };
    expect((await first()).first).toBe(false);
    await set({ setupSource: { kind: "empty" } });
    const x = await first();
    expect(x.first).toBe(true);
    await withSpace(at(), (tx) => tx.update(aidlcRuns).set({ stage: "live" }).where(eq(aidlcRuns.id, x.id)));
    expect((await first()).first).toBe(false);
    // Merged and then closed: its change is in the app all the same.
    const rec = (await store.load(x.number))!, closed = recordWith(rec, { ...rec.run, stage: "rejected", log: [...rec.run.log, { actor: "Orchestrator", title: EVENT_TITLES.merged, text: "Merged into main as abcdef1.", at: 3 }] });
    await store.save(closed.record, closed.events, rec.seq);
    expect((await first()).first).toBe(false);
    await withSpace(at(), (tx) => tx.update(aidlcRuns).set({ stage: "building" }).where(eq(aidlcRuns.id, x.id)));
    await set({ figma: "off" });
    expect((await first()).first).toBe(false);
  });
});
