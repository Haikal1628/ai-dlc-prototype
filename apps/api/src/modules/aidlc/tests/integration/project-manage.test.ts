// What a project that is set up can have done to it (PRD 1.31): connected to an empty GitHub repository of the one owner
// this computer signs in for, archived and restored, deleted by the app's Admin with its name typed. No test reaches
// GitHub: `ls-remote` is a stand-in.
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { requestRecord } from "@starterkit/shared/aidlc/store";
import { and, eq } from "drizzle-orm";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { trySessionLock } from "../../../../kernel/locks";
import { activity } from "../../../audit";
import type { Ctx } from "../../../auth";
import { spaceMembers, spaces, withSpace } from "../../../spaces";
import { attachmentsRoot } from "../../attachments";
import { designsRoot } from "../../designs";
import { setupProjectJob } from "../../new-project";
import { connectProject, serverRuns } from "../../project-manage";
import { aidlcProjects, aidlcRuns } from "../../schema";
import { deployHome, reposRoot } from "../../service";
import { PgRunStore } from "../../store";
import { aidlcFixture } from "./fixture";

let f: Awaited<ReturnType<typeof aidlcFixture>>;
let clean: string[] = [];
type Made = { spaceId: string; id: string; name: string; slug: string; url: string };

/** A project made through New project, its folder made by the setup job; Owen is its Product Owner, Rina a Member. */
async function project(): Promise<Made> {
  const name = `pm ${Math.random().toString(36).slice(2, 8)}`;
  const out = (await (await call("POST", "/v1/aidlc/projects", { token: f.token.ana, body: { name, location: null } })).json()) as { spaceId: string; project: { id: string; repoPath: string } };
  clean.push(path.join(reposRoot()!, out.project.repoPath), deployHome(out.project.id), path.join(attachmentsRoot(), out.spaceId));
  await setupProjectJob(db, { spaceId: out.spaceId, projectId: out.project.id, by: f.ids.ana });
  await db.insert(spaceMembers).values([{ spaceId: out.spaceId, userId: f.ids.owen, role: "aidlc_owner" }, { spaceId: out.spaceId, userId: f.ids.rina, role: "aidlc_member" }]);
  return { spaceId: out.spaceId, id: out.project.id, name, slug: out.project.repoPath, url: `/v1/spaces/${out.spaceId}/aidlc/project` };
}
const inIt = <T>(x: Made, q: (tx: Parameters<Parameters<typeof withSpace>[1]>[0]) => Promise<T>) => withSpace({ spaceIds: [x.spaceId], userId: null }, q);
async function run(x: Made, stage: string, n = 1) {
  const a = requestRecord({ id: n, title: `change ${n}`, text: "t", requester: f.ids.ana, at: 1 });
  await new PgRunStore({ spaceId: x.spaceId, projectId: x.id, on: db }).create(a.record, a.events);
  await inIt(x, (tx) => tx.update(aidlcRuns).set({ stage }).where(and(eq(aidlcRuns.projectId, x.id), eq(aidlcRuns.number, n))));
}
const log = (action: string) => db.select().from(activity).where(eq(activity.action, action));
const message = async (r: Response) => ((await r.json()) as { error: { message: string } }).error.message;
const post = (x: Made, what: string, token: string | undefined, body: unknown) => call("POST", `${x.url}/${what}`, { ...(token ? { token } : {}), body });

beforeEach(async () => { f = await aidlcFixture(); clean = []; });
afterEach(() => { for (const d of clean) rmSync(d, { recursive: true, force: true }); });

describe("Connect GitHub repository", () => {
  /** A signed-in caller's context as the guard gives it, for the one test hook (`lsRemote`) a route can't take. */
  const ctxFor = async (x: Made): Promise<Ctx> => {
    const { users } = await import("../../../users"), { sessions } = await import("../../../auth");
    const [u] = await db.select().from(users).where(eq(users.id, f.ids.owen));
    const [s] = await db.select().from(sessions).where(eq(sessions.userId, u!.id));
    return { user: { ...u!, roles: [] }, sid: s!.id, perms: new Set(), client: { ip: "unknown", ua: "" }, requestId: "t", space: { id: x.spaceId, roles: ["aidlc_owner"], can: new Set(["aidlc.manage"]) } } as unknown as Ctx;
  };
  const EMPTY = "https://github.com/new-order-aidlc/booking";

  it("the Product Owner connects an empty repository; it is where changes go from then on, once", async () => {
    const x = await project();
    await run(x, "merged");
    const out = await connectProject(await ctxFor(x), { location: EMPTY }, { lsRemote: async () => ({ ok: true, out: "" }) });
    expect(out.setup).toMatchObject({ source: "github", sentTo: `${EMPTY}.git` });
    const [row] = await inIt(x, (tx) => tx.select().from(aidlcProjects).where(eq(aidlcProjects.id, x.id)));
    expect(row!.setupSource).toMatchObject({ kind: "github", owner: "new-order-aidlc", repo: "booking", empty: true });
    expect((await log("aidlc.project_connect"))[0]).toMatchObject({ after: { url: `${EMPTY}.git` } });
    const again = await post(x, "source", f.token.owen, { location: EMPTY });
    expect([again.status, await message(again)]).toEqual([409, "This project already sends its code somewhere, so it can't be connected again."]);
  });

  it("a repository with code, one GitHub doesn't answer for, another owner, a folder: 400 in words and nothing changes", async () => {
    const x = await project();
    const c = await ctxFor(x);
    const fails = (location: string, out: { ok: boolean; out: string }) => connectProject(c, { location }, { lsRemote: async () => out }).then(() => "", (e: Error) => e.message);
    expect(await fails(EMPTY, { ok: true, out: "abc\trefs/heads/main" })).toContain("already has code");
    expect(await fails(EMPTY, { ok: false, out: "" })).toContain("can't read that GitHub repository");
    expect(await message(await post(x, "source", f.token.owen, { location: "https://github.com/someone/booking" }))).toContain("only to GitHub repositories of new-order-aidlc");
    expect((await post(x, "source", f.token.owen, { location: "D:/work/app" })).status).toBe(400);
    const [row] = await inIt(x, (tx) => tx.select().from(aidlcProjects).where(eq(aidlcProjects.id, x.id)));
    expect((row!.setupSource as { kind: string }).kind).toBe("empty");
    expect(await log("aidlc.project_connect")).toHaveLength(0);
  });

  it("no session is 401, a Member 403, someone outside the project 403", async () => {
    const x = await project();
    expect((await post(x, "source", undefined, { location: EMPTY })).status).toBe(401);
    for (const who of ["rina", "mira"] as const) expect((await post(x, "source", f.token[who], { location: EMPTY })).status).toBe(403);
  });
});

describe("Archive and restore", () => {
  it("an archived project leaves the everyday lists, keeps its history, changes nothing, and can be restored", async () => {
    const x = await project();
    await run(x, "parked");
    const lists = async () => {
      const get = async (u: string) => (await (await call("GET", u, { token: f.token.owen })).json()) as { total: number; items: unknown[] };
      return [(await get("/v1/aidlc/requests?tab=all")).total, (await get("/v1/aidlc/decisions")).total];
    };
    const [requests, decisions] = await lists();
    const r = await post(x, "archive", f.token.owen, { archived: true });
    expect([r.status, ((await r.json()) as { archived: boolean }).archived]).toEqual([200, true]);
    expect((await lists())[0]).toBe(requests! - 1);
    expect((await lists())[1]).toBeLessThanOrEqual(decisions!);
    const home = (await (await call("GET", "/v1/aidlc/home", { token: f.token.owen })).json()) as { projects: { id: string; archived: boolean }[] };
    expect(home.projects.find((p) => p.id === x.id)?.archived).toBe(true);
    // Its history is still read; nothing in it starts or changes.
    expect(((await (await call("GET", `/v1/spaces/${x.spaceId}/aidlc/runs`, { token: f.token.owen })).json()) as { total: number }).total).toBe(1);
    expect((await call("POST", `/v1/spaces/${x.spaceId}/aidlc/runs`, { token: f.token.owen, body: { title: "Add a page", text: "A page that says hello to visitors." } })).status).toBe(409);
    expect((await call("PATCH", x.url, { token: f.token.owen, body: { slaHours: 4 } })).status).toBe(409);
    // Asked twice: no second entry. Restored: back in the lists.
    expect((await post(x, "archive", f.token.owen, { archived: true })).status).toBe(200);
    expect((await post(x, "archive", f.token.owen, { archived: false })).status).toBe(200);
    expect((await lists())[0]).toBe(requests!);
    expect((await log("aidlc.project_archive")).length).toBe(2);
  });

  it("waits for a request that is still going; a Member may not", async () => {
    const x = await project();
    await run(x, "building");
    expect((await post(x, "archive", f.token.rina, { archived: true })).status).toBe(403);
    const r = await post(x, "archive", f.token.owen, { archived: true });
    // The key and its values travel with the English sentence, so the page can say it in its own language.
    expect([r.status, await r.json()]).toEqual([409, { error: {
      code: "invalid_state", message: "Request #1 is still going. Wait until it ends, or stop it first.", reason: { key: "refusal.requestGoing", values: { n: 1 } },
    } }]);
    expect((await db.select().from(spaces).where(eq(spaces.id, x.spaceId)))[0]!.status).toBe("active");
  });
});

describe("Delete", () => {
  const gone = async (x: Made) => (await db.select().from(spaces).where(eq(spaces.id, x.spaceId))).length === 0;

  it("the Admin deletes it with its name typed: history, members, folder, work folders and files go; other projects stay", async () => {
    const x = await project(), other = await project();
    await run(x, "merged");
    const folder = path.join(reposRoot()!, x.slug), files = path.join(attachmentsRoot(), x.spaceId), designs = path.join(designsRoot(), x.spaceId), home = deployHome(x.id);
    for (const d of [files, designs, home]) { mkdirSync(d, { recursive: true }); writeFileSync(path.join(d, "a.txt"), "a"); }
    const wrong = await post(x, "delete", f.token.ana, { name: "something else" });
    expect([wrong.status, await message(wrong)]).toEqual([400, "The name doesn't match. Type the project's name as it is shown."]);
    expect((await post(x, "delete", f.token.ana, { name: x.name })).status).toBe(204);
    expect(await gone(x)).toBe(true);
    expect((await inIt(x, (tx) => tx.select().from(aidlcRuns).where(eq(aidlcRuns.projectId, x.id)))).length).toBe(0);
    for (const d of [folder, files, designs, home]) expect(existsSync(d)).toBe(false);
    expect((await log("aidlc.project_delete"))[0]).toMatchObject({ before: { name: x.name, requests: 1 } });
    expect(await gone(other)).toBe(false);
    expect(existsSync(path.join(reposRoot()!, other.slug, ".git"))).toBe(true);
  });

  it("an archived project can be deleted; its Product Owner, a Member and no session can't", async () => {
    const x = await project();
    await post(x, "archive", f.token.ana, { archived: true });
    expect((await post(x, "delete", undefined, { name: x.name })).status).toBe(401);
    for (const who of ["owen", "rina", "mira"] as const) expect((await post(x, "delete", f.token[who], { name: x.name })).status).toBe(403);
    expect(await gone(x)).toBe(false);
    expect((await post(x, "delete", f.token.ana, { name: x.name })).status).toBe(204);
  });

  it("a name with two spaces is typed as the page shows it, with one", async () => {
    const x = await project();
    await inIt(x, (tx) => tx.update(aidlcProjects).set({ name: "Booking  Futsal" }).where(eq(aidlcProjects.id, x.id)));
    expect((await post(x, "delete", f.token.ana, { name: "Booking Futsal" })).status).toBe(204);
  });

  it("a folder the app didn't make stays", async () => {
    const x = await project();
    const folder = path.join(reposRoot()!, x.slug);
    rmSync(path.join(folder, ".git", "aidlc-setup"));
    writeFileSync(path.join(folder, "keep.txt"), "not ours");
    expect((await post(x, "delete", f.token.ana, { name: x.name })).status).toBe(204);
    expect(existsSync(path.join(folder, "keep.txt"))).toBe(true);
  });

  it("waits for a request still going, and for a server of the project that still runs", async () => {
    const x = await project();
    await run(x, "qa");
    expect((await post(x, "delete", f.token.ana, { name: x.name })).status).toBe(409);
    await inIt(x, (tx) => tx.update(aidlcRuns).set({ stage: "merged" }).where(eq(aidlcRuns.projectId, x.id)));
    const slots = path.join(deployHome(x.id), "preview");
    mkdirSync(slots, { recursive: true });
    writeFileSync(path.join(slots, "run-1.json"), JSON.stringify({ pid: process.pid }));
    const r = await post(x, "delete", f.token.ana, { name: x.name });
    expect([r.status, await message(r)]).toEqual([409, "The project's app is still running on this computer. Try again once it has stopped."]);
    expect(await gone(x)).toBe(false);
  });

  it("a live app: archiving leaves it running; deleting waits until someone turned it off and the worker has stopped it", async () => {
    const x = await project();
    const slot = path.join(deployHome(x.id), "deploy", "production.json");
    mkdirSync(path.dirname(slot), { recursive: true });
    // This test's own process stands for the app: it runs all along.
    writeFileSync(slot, JSON.stringify({ run: 1, sha: "e".repeat(40), pid: process.pid }));
    const set = (v: Partial<typeof aidlcProjects.$inferInsert>) => inIt(x, (tx) => tx.update(aidlcProjects).set(v).where(eq(aidlcProjects.id, x.id)));
    const del = async () => { const r = await post(x, "delete", f.token.ana, { name: x.name }); return r.status === 204 ? 204 : [r.status, await message(r)]; };
    expect((await post(x, "archive", f.token.owen, { archived: true })).status).toBe(200);
    expect(await del()).toEqual([409, "The live app of this project is still turned on. Turn it off first, then delete the project."]);
    // Off was asked, and the worker has not got to it.
    const down = { run: 1, sha: "e".repeat(40), ok: true, at: 1, since: 1, why: null, detail: null, restartedAt: null, tries: 0, next: null, missed: false };
    await set({ liveOff: { by: f.ids.ana, at: 1, reason: "Not needed." }, liveCheck: down });
    expect(await del()).toEqual([409, "The live app of this project is being turned off. Try again in a moment."]);
    await set({ liveCheck: { ...down, ok: false, why: "off" } });
    // Someone looks at it right now: nothing is deleted under them.
    await trySessionLock(db.$client, "aidlcProduction", x.id, async () => { expect(await del()).toEqual([409, "The worker is looking at the live app of this project. Try again in a minute."]); });
    expect(await gone(x)).toBe(false);
    expect(await del()).toBe(204);
    expect(existsSync(deployHome(x.id))).toBe(false);
  });

  it("a server record that names no process, or one that ended, doesn't hold it; an unreadable one does", () => {
    const home = mkdtempSync(path.join(tmpdir(), "aidlc-pm-"));
    clean.push(home);
    expect(serverRuns(home)).toBe(false);
    mkdirSync(path.join(home, "deploy"));
    writeFileSync(path.join(home, "deploy", "staging.json"), JSON.stringify({ pid: null }));
    expect(serverRuns(home)).toBe(false);
    writeFileSync(path.join(home, "deploy", "staging.json"), JSON.stringify({ pid: 2 ** 30 }));
    expect(serverRuns(home)).toBe(false);
    writeFileSync(path.join(home, "deploy", "production.json"), "{");
    expect(serverRuns(home)).toBe(true);
  });
});
