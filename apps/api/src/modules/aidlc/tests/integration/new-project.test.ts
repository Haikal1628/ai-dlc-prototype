// New project (F-A5, PRD 0.74 "Project baru", design option C and its additions): POST /v1/aidlc/projects checks the
// location first (400 under the field, 409 for a taken name, nothing made), then makes the space, the creator its Product
// Owner and the project, live, with a setup job that makes its folder. Until that job is done no request starts; a failed
// setup can be tried again or removed, and Remove deletes only what New order made.
import { BRAND } from "@starterkit/shared/brand";
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { activity } from "../../../audit";
import { spaceMembers, spaces, withSpace } from "../../../spaces";
import { setupProjectJob, setupSweep } from "../../new-project";
import { reposRoot } from "../../service";
import { aidlcProjects } from "../../schema";
import { advanceRun } from "../../worker";
import { boss, enqueue, QUEUES } from "../../../../kernel/jobs";
import { aidlcFixture } from "./fixture";

let f: Awaited<ReturnType<typeof aidlcFixture>>;
let base = "";
const made: string[] = [];
const unique = () => `np ${Math.random().toString(36).slice(2, 8)}`;
const slugOf = (name: string) => name.replace(" ", "-");
const git = (cwd: string, ...a: string[]) => {
  const r = Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd });
  if (r.exitCode !== 0) throw new Error(r.stderr.toString());
  return r.stdout.toString().trim();
};
const sourceRepo = (branch = "main") => {
  const dir = path.join(base, `src-${Math.random().toString(36).slice(2, 7)}`);
  mkdirSync(dir);
  git(dir, "init", "-q", "-b", branch);
  writeFileSync(path.join(dir, "index.html"), "<p>hi</p>");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "init");
  return dir.replaceAll("\\", "/");
};
const create = async (token: string, name: string, location: string | null = null) => {
  made.push(slugOf(name));
  return call("POST", "/v1/aidlc/projects", { token, body: { name, location } });
};
const projectIn = async (spaceId: string) =>
  (await withSpace({ spaceIds: [spaceId], userId: null }, (tx) => tx.select().from(aidlcProjects).where(eq(aidlcProjects.spaceId, spaceId))))[0];
const spaceCalled = async (code: string) => (await db.select().from(spaces).where(eq(spaces.code, code)))[0];
const job = (spaceId: string, projectId: string) => setupProjectJob(db, { spaceId, projectId, by: f.ids.ana });

beforeEach(async () => {
  f = await aidlcFixture();
  base = realpathSync(mkdtempSync(path.join(tmpdir(), "aidlc-np-")));
});
afterEach(() => {
  if (base) rmSync(base, { recursive: true, force: true }); // still "" when beforeEach timed out, and rmSync("") empties the working folder
  for (const slug of made.splice(0)) rmSync(path.join(reposRoot()!, slug), { recursive: true, force: true });
});

describe("who may create a project", () => {
  it("the app's Admin may; a Product Owner, a Member or no session may not, before anything is read or made", async () => {
    expect((await call("POST", "/v1/aidlc/projects", { body: { name: unique(), location: null } })).status).toBe(401);
    for (const who of ["owen", "rina", "mira"] as const) {
      const name = unique();
      expect((await create(f.token[who], name)).status).toBe(403);
      expect(await spaceCalled(slugOf(name))).toBeUndefined();
    }
    expect((await create(f.token.ana, unique())).status).toBe(201);
  });

  it("Home says whether the caller may, so the Projects page enables + New project or says why not", async () => {
    const may = async (token: string) => ((await (await call("GET", "/v1/aidlc/home", { token })).json()) as { canCreateProject: boolean }).canCreateProject;
    expect(await may(f.token.ana)).toBe(true);
    expect(await may(f.token.owen)).toBe(false);
    expect(await may(f.token.rina)).toBe(false);
    // The dialog shows where the folder will be made; only to someone who may make one.
    const root = async (token: string) => ((await (await call("GET", "/v1/aidlc/home", { token })).json()) as { projectsRoot: string | null }).projectsRoot;
    expect(await root(f.token.ana)).toBe(reposRoot()!.replaceAll("\\", "/"));
    expect(await root(f.token.owen)).toBeNull();
    // Whether this server sends merges to GitHub (AIDLC_GITHUB_PUSH, off by default), so the dialog promises nothing more.
    const gh = (await (await call("GET", "/v1/aidlc/home", { token: f.token.ana })).json()) as { githubPush: boolean };
    expect(gh.githubPush).toBe(false);
  });

  it("Home's project row says its setup, so New request can be blocked with why while it is pending or failed", async () => {
    const x = (await (await create(f.token.ana, unique())).json()) as { project: { id: string } };
    const home = (await (await call("GET", "/v1/aidlc/home", { token: f.token.ana })).json()) as { projects: { id: string; setup: string }[] };
    expect(home.projects.find((p) => p.id === x.project.id)?.setup).toBe("pending");
    expect(home.projects.filter((p) => p.id !== x.project.id).every((p) => p.setup === "ready")).toBe(true);
  });
});

describe("the quick check: a problem is shown under the field and nothing is made", () => {
  it("a bad address, a missing folder or one without main is 400 with the reason", async () => {
    for (const location of ["https://gitlab.com/a/b", path.join(base, "gone").replaceAll("\\", "/"), sourceRepo("dev")]) {
      const name = unique();
      const r = await create(f.token.ana, name, location);
      expect(r.status).toBe(400);
      expect(((await r.json()) as { error: { message: string } }).error.message.length).toBeGreaterThan(10);
      expect(await spaceCalled(slugOf(name))).toBeUndefined();
      expect(existsSync(path.join(reposRoot()!, slugOf(name)))).toBe(false);
    }
  });

  it("a name whose folder or space code is taken is 409 duplicate", async () => {
    const name = unique();
    mkdirSync(path.join(reposRoot()!, slugOf(name)));
    made.push(slugOf(name));
    expect((await create(f.token.ana, name)).status).toBe(409);
    // The fixture's space has the code aidlc-demo.
    expect((await create(f.token.ana, "aidlc demo")).status).toBe(409);
    expect((await db.select().from(spaces).where(eq(spaces.code, "aidlc-demo"))).length).toBe(1);
  });
});

describe("Create", () => {
  it("Start empty: the space, the creator as Product Owner, a live project waiting for its folder, then ready", async () => {
    const name = unique();
    const r = await create(f.token.ana, name);
    expect(r.status).toBe(201);
    const out = (await r.json()) as { spaceId: string; project: { id: string; live: boolean; setup: { state: string; error: string | null; source: string | null } } };
    // A new app starts with the UI/UX Designer on, the other two off (Alvien, 28 Dec 2026).
    expect(out.project).toMatchObject({ live: true, agentRoles: ["Designer"], setup: { state: "pending", error: null, source: "empty" } });
    expect(await spaceCalled(slugOf(name))).toMatchObject({ id: out.spaceId, name });
    expect((await db.select({ role: spaceMembers.role }).from(spaceMembers).where(and(eq(spaceMembers.spaceId, out.spaceId), eq(spaceMembers.userId, f.ids.ana)))).map((x) => x.role)).toEqual(["aidlc_owner"]);
    const actions = (await db.select({ action: activity.action }).from(activity).where(eq(activity.actorId, f.ids.ana))).map((x) => x.action);
    expect(actions).toEqual(expect.arrayContaining(["space.create", "space.member_set", "aidlc.project_create"]));

    // No request starts while the folder is being made, with the reason in words.
    const early = await call("POST", `/v1/spaces/${out.spaceId}/aidlc/runs`, { token: f.token.ana, body: { title: "Add a page", text: "A page that says hello to visitors." } });
    expect(early.status).toBe(409);
    expect(((await early.json()) as { error: { message: string } }).error.message).toContain("being set up");

    await job(out.spaceId, out.project.id);
    expect(await projectIn(out.spaceId)).toMatchObject({ setup: "ready", setupError: null });
    expect(git(path.join(reposRoot()!, slugOf(name)), "log", "--format=%s", "main")).toBe(`chore: ${BRAND.name} starter settings`);
    // Turned off meanwhile, it stays off: a second run of the job (a retry after a crash) changes nothing.
    expect(await (await call("PATCH", `/v1/spaces/${out.spaceId}/aidlc/project`, { token: f.token.ana, body: { agentRoles: [] } })).json()).toMatchObject({ agentRoles: [] });
    await job(out.spaceId, out.project.id);
    expect(git(path.join(reposRoot()!, slugOf(name)), "log", "--format=%s", "main")).toBe(`chore: ${BRAND.name} starter settings`);
    expect((await projectIn(out.spaceId))!.agentRoles).toEqual([]);
  });

  it("a new app with its idea (PRD 1.53): the plan is sent with it, waits for the folder and starts by itself; Remove takes both", async () => {
    const send = (name: string, body: object) => { made.push(slugOf(name)); return call("POST", "/v1/aidlc/projects", { token: f.token.ana, body: { name, location: null, ...body } }); };
    const idea = "Patients take a queue number from their phone.";
    const out = (await (await send(unique(), { idea, buildWith: "flutter" })).json()) as { spaceId: string; project: { id: string; agentRoles: string[]; buildWith: unknown }; plan: { runId: string; number: number } };
    expect([out.project.agentRoles, out.plan.number, out.project.buildWith]).toEqual([["Architect", "Designer"], 1, { chosen: "flutter" }]);
    const at = { spaceId: out.spaceId, runId: out.plan.runId };
    const queued = () => boss().then(async (q) => (await q.findJobs(QUEUES.aidlcAdvance, { key: out.plan.runId })).length > 0);
    expect(await advanceRun(db, at)).toMatchObject({ more: false });
    expect(await queued()).toBe(false);
    await job(out.spaceId, out.project.id);
    expect(await projectIn(out.spaceId)).toMatchObject({ setup: "ready" });
    expect(await queued()).toBe(true);
    await withSpace({ spaceIds: [out.spaceId], userId: null }, (tx) => tx.update(aidlcProjects).set({ setup: "failed", setupError: "x" }).where(eq(aidlcProjects.id, out.project.id)));
    expect((await call("DELETE", `/v1/spaces/${out.spaceId}/aidlc/project`, { token: f.token.ana })).status).toBe(204);
    expect(await projectIn(out.spaceId)).toBeUndefined();
    // An idea is for a new app only, and long enough to plan from.
    for (const body of [{ idea: "Too short" }, { idea, location: "D:/work/x" }, { location: "D:/work/x", buildWith: "web" }]) expect((await send(unique(), body)).status).toBe(400);
  });

  // PRD 1.33 (4.2): a new app's screens are made from nothing, so its first request already meets the UI/UX Designer.
  it("an app started empty has the UI/UX Designer on, which its Product Owner can turn off; code that was there keeps the three off", async () => {
    const roles = async (r: Response) => ((await r.json()) as { spaceId: string; project: { agentRoles: string[] } });
    const fresh = await roles(await create(f.token.ana, unique()));
    expect(fresh.project.agentRoles).toEqual(["Designer"]);
    expect((await roles(await create(f.token.ana, unique(), sourceRepo()))).project.agentRoles).toEqual([]);
    const off = await call("PATCH", `/v1/spaces/${fresh.spaceId}/aidlc/project`, { token: f.token.ana, body: { agentRoles: [] } });
    expect(off.status).toBe(200);
    expect((await projectIn(fresh.spaceId))?.agentRoles ?? []).toEqual([]);
  });

  it("a folder on this computer: copied, and last the source takes pushes to its main, in the activity log", async () => {
    const src = sourceRepo();
    const r = await create(f.token.ana, unique(), src);
    expect(r.status).toBe(201);
    const out = (await r.json()) as { spaceId: string; project: { id: string; agentRoles: string[]; setup: { source: string } } };
    expect(out.project.setup.source).toBe("folder");
    expect(out.project.agentRoles).toEqual([]);
    await job(out.spaceId, out.project.id);
    expect(git(src, "config", "receive.denyCurrentBranch")).toBe("updateInstead");
    expect((await db.select().from(activity).where(eq(activity.action, "aidlc.setup_push"))).length).toBe(1);
    // Nothing is pushed at Create: the source keeps its one commit.
    expect(git(src, "log", "--format=%s", "main")).toBe("init");
  });

  it("a repository the AI worked in before: a new request is numbered after its runs, so it opens none of their files", async () => {
    const src = sourceRepo();
    for (const n of ["1", "2", "notes", "99999999999"]) {
      mkdirSync(path.join(src, ".aidlc/runs", n), { recursive: true });
      writeFileSync(path.join(src, ".aidlc/runs", n, "request.md"), `# An older request ${n}\n`);
    }
    git(src, "add", "-A");
    git(src, "commit", "-q", "-m", "older runs");
    const out = (await (await create(f.token.ana, unique(), src)).json()) as { spaceId: string; project: { id: string } };
    await job(out.spaceId, out.project.id);
    const send = async () => {
      const r = await call("POST", `/v1/spaces/${out.spaceId}/aidlc/runs`, { token: f.token.ana, body: { title: "Add a page", text: "A page that says hello to visitors." } });
      expect(r.status).toBe(201);
      return ((await r.json()) as { number: number }).number;
    };
    expect([await send(), await send()]).toEqual([3, 4]);
  });
});

describe("a failed setup: Retry and Remove", () => {
  const failed = async () => {
    const src = sourceRepo();
    const name = unique();
    const out = (await (await create(f.token.ana, name, src)).json()) as { spaceId: string; project: { id: string } };
    rmSync(src, { recursive: true, force: true });
    await job(out.spaceId, out.project.id);
    return { ...out, name, src };
  };

  it("says why in words; Retry is for a failed setup only; New request stays refused", async () => {
    const x = await failed();
    expect(await projectIn(x.spaceId)).toMatchObject({ setup: "failed", setupError: expect.stringContaining("no folder at that path") });
    // The page gets the sentence's key beside it, so it can say it in its own language.
    const shown = (await (await call("GET", `/v1/spaces/${x.spaceId}/aidlc/project`, { token: f.token.ana })).json()) as { setup: { reason: unknown } };
    expect(shown.setup.reason).toEqual({ key: "location.problem.noFolder", values: {} });
    const run = await call("POST", `/v1/spaces/${x.spaceId}/aidlc/runs`, { token: f.token.ana, body: { title: "Add a page", text: "A page that says hello to visitors." } });
    expect(run.status).toBe(409);
    expect((await call("POST", `/v1/spaces/${x.spaceId}/aidlc/project/setup/retry`, { token: f.token.rina })).status).toBe(403);
    expect((await call("POST", `/v1/spaces/${x.spaceId}/aidlc/project/setup/retry`, { token: f.token.ana })).status).toBe(200);
    expect(await projectIn(x.spaceId)).toMatchObject({ setup: "pending", setupError: null });
    expect((await call("POST", `/v1/spaces/${x.spaceId}/aidlc/project/setup/retry`, { token: f.token.ana })).status).toBe(409);
    expect((await db.select().from(activity).where(eq(activity.action, "aidlc.setup_retry"))).length).toBe(1);
  });

  it(`Remove: only while failed; it deletes the space, the project, its members and only the folder ${BRAND.name} made`, async () => {
    const x = await failed();
    // A folder at the project's place that the app didn't make stays.
    const slug = slugOf(x.name);
    mkdirSync(path.join(reposRoot()!, slug));
    writeFileSync(path.join(reposRoot()!, slug, "keep.txt"), "not ours");
    expect((await call("DELETE", `/v1/spaces/${x.spaceId}/aidlc/project`, { token: f.token.rina })).status).toBe(403);
    expect((await call("DELETE", `/v1/spaces/${x.spaceId}/aidlc/project`, { token: f.token.ana })).status).toBe(204);
    expect(await spaceCalled(slug)).toBeUndefined();
    expect((await db.select().from(spaceMembers).where(eq(spaceMembers.spaceId, x.spaceId))).length).toBe(0);
    expect(existsSync(path.join(reposRoot()!, slug, "keep.txt"))).toBe(true);
    expect((await db.select().from(activity).where(eq(activity.action, "aidlc.project_remove"))).length).toBe(1);
  });

  it("Remove deletes the folder the job made; it is gone before the answer (review I6)", async () => {
    const out = (await (await create(f.token.ana, unique())).json()) as { spaceId: string; project: { id: string; name: string } };
    const slug = slugOf(out.project.name);
    await job(out.spaceId, out.project.id);
    expect(existsSync(path.join(reposRoot()!, slug, ".git"))).toBe(true);
    await withSpace({ spaceIds: [out.spaceId], userId: null }, (tx) => tx.update(aidlcProjects).set({ setup: "failed", setupError: "x" }).where(eq(aidlcProjects.id, out.project.id)));
    expect((await call("DELETE", `/v1/spaces/${out.spaceId}/aidlc/project`, { token: f.token.ana })).status).toBe(204);
    expect(existsSync(path.join(reposRoot()!, slug))).toBe(false);
  });

  it("Remove is refused for a project that is set up", async () => {
    const out = (await (await create(f.token.ana, unique())).json()) as { spaceId: string; project: { id: string } };
    await job(out.spaceId, out.project.id);
    expect((await call("DELETE", `/v1/spaces/${out.spaceId}/aidlc/project`, { token: f.token.ana })).status).toBe(409);
    expect(await projectIn(out.spaceId)).toBeDefined();
  });
});
describe("the review's checks (23 Dec 2026)", () => {
  it("a name whose folder an older project already uses is a duplicate, even with that folder gone (I7)", async () => {
    const older = (await (await create(f.token.ana, unique())).json()) as { spaceId: string; project: { name: string } };
    await withSpace({ spaceIds: [older.spaceId], userId: null }, (tx) => tx.update(aidlcProjects).set({ repoPath: "np-taken" }).where(eq(aidlcProjects.spaceId, older.spaceId)));
    const r = await create(f.token.ana, "np taken");
    expect(r.status).toBe(409);
  });

  it("the job checks the folder again: one swapped since Create for a pointer to another repository fails, and that one is untouched (I3)", async () => {
    const src = sourceRepo();
    const other = sourceRepo();
    const out = (await (await create(f.token.ana, unique(), src)).json()) as { spaceId: string; project: { id: string } };
    rmSync(src, { recursive: true, force: true });
    mkdirSync(src);
    writeFileSync(path.join(src, ".git"), `gitdir: ${other}/.git\n`);
    await job(out.spaceId, out.project.id);
    expect(await projectIn(out.spaceId)).toMatchObject({ setup: "failed", setupError: expect.stringContaining("own .git folder") });
    expect(Bun.spawnSync(["git", "config", "receive.denyCurrentBranch"], { cwd: other }).stdout.toString().trim()).toBe("");
  });
});

describe("while the setup is pending or failed, nothing else touches the folder (design, 23 Dec 2026)", () => {
  it("saving or writing the parts and importing a run are refused in words", async () => {
    const x = (await (await create(f.token.ana, unique())).json()) as { spaceId: string };
    const parts = await call("PUT", `/v1/spaces/${x.spaceId}/aidlc/parts`, { token: f.token.ana, body: { parts: [] } });
    expect(parts.status).toBe(409);
    expect(((await parts.json()) as { error: { message: string } }).error.message).toContain("being set up");
    expect((await call("POST", `/v1/spaces/${x.spaceId}/aidlc/parts/write`, { token: f.token.ana })).status).toBe(409);
    const imp = await call("POST", `/v1/spaces/${x.spaceId}/aidlc/runs/import`, { token: f.token.ana, body: { title: "A run", events: [{ type: "x" }] } });
    expect([400, 409]).toContain(imp.status);
  });
});

describe("a setup that never ends (design, 23 Dec 2026): the project is never stuck pending", () => {
  const pending = async () => (await (await create(f.token.ana, unique())).json()) as { spaceId: string; project: { id: string } };
  it("a job that throws is tried again; on its last attempt the setup fails in words", async () => {
    const x = await pending();
    const boom = async () => { throw new Error("disk full"); };
    const err = await setupProjectJob(db, { spaceId: x.spaceId, projectId: x.project.id, by: f.ids.ana }, { setup: boom }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(await projectIn(x.spaceId)).toMatchObject({ setup: "pending" });
    await setupProjectJob(db, { spaceId: x.spaceId, projectId: x.project.id, by: f.ids.ana }, { setup: boom, final: true });
    expect(await projectIn(x.spaceId)).toMatchObject({ setup: "failed", setupError: expect.stringContaining("stopped") });
  });

  it("the sweep fails a setup whose job is gone (expired or lost) and leaves one whose job still waits", async () => {
    const gone = await pending();
    const waiting = await pending();
    const jobIs = (spaceId: string, projectId: string, job: string | null) => withSpace({ spaceIds: [spaceId], userId: null }, (tx) =>
      tx.update(aidlcProjects).set({ setupSource: { kind: "empty", job } }).where(eq(aidlcProjects.id, projectId)));
    await jobIs(gone.spaceId, gone.project.id, Bun.randomUUIDv7());
    const alive = await enqueue(QUEUES.aidlcSetup, { spaceId: waiting.spaceId, projectId: waiting.project.id, by: f.ids.ana }, { key: `${waiting.project.id}-t` });
    await jobIs(waiting.spaceId, waiting.project.id, alive);
    await setupSweep(db);
    expect(await projectIn(gone.spaceId)).toMatchObject({ setup: "failed", setupError: expect.stringContaining("stopped") });
    expect(await projectIn(waiting.spaceId)).toMatchObject({ setup: "pending" });
  });
});
