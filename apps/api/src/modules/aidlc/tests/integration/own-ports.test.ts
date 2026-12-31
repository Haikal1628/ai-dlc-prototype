// A project made from a repository whose deploy settings name another project's address (PRD 19.6 R-4): told once its folder
// is ready, and on its own ports only when somebody who manages it says so. The code itself never changes.
import { afterEach, beforeEach, describe, expect, it, setDefaultTimeout } from "bun:test";
import { eq } from "drizzle-orm";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { OWN_PORTS_FILE } from "@starterkit/shared/aidlc/own-ports";
import { requestRecord } from "@starterkit/shared/aidlc/store";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { activity } from "../../../audit";
import { setupProjectJob } from "../../new-project";
import { aidlcRuns } from "../../schema";
import { reposRoot } from "../../service";
import { PgRunStore } from "../../store";
import { portClashOf, portsHome } from "../../worker";
import { aidlcFixture } from "./fixture";

let f: Awaited<ReturnType<typeof aidlcFixture>>, base = "";
const made: string[] = [], pairs: string[] = [];
const git = (cwd: string, ...a: string[]) => {
  const r = Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd });
  if (r.exitCode !== 0) throw new Error(r.stderr.toString());
  return r.stdout.toString().trim();
};
beforeEach(async () => { f = await aidlcFixture(); base = realpathSync(mkdtempSync(path.join(tmpdir(), "aidlc-op-"))); });
afterEach(() => {
  if (base) rmSync(base, { recursive: true, force: true });
  for (const slug of made.splice(0)) rmSync(path.join(reposRoot()!, slug), { recursive: true, force: true });
  for (const file of pairs.splice(0)) rmSync(file, { force: true });
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (r: Response): Promise<any> => r.json();

const PORT = 20_000 + Math.floor(Math.random() * 4_000) * 2;
function source() {
  const dir = path.join(base, "src"), command = ["bun", "src/serve.ts"], health = (p: number) => `http://127.0.0.1:${p}/health`;
  mkdirSync(path.join(dir, ".aidlc"), { recursive: true });
  git(dir, "init", "-q", "-b", "main");
  writeFileSync(path.join(dir, ".aidlc", "project.json"), JSON.stringify({ deploy: { staging: { command, health: health(PORT) }, production: { command, health: health(PORT + 1) } } }));
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "init");
  return dir.replaceAll("\\", "/");
}
async function create(name: string, location: string) {
  made.push(name);
  const r = await call("POST", "/v1/aidlc/projects", { token: f.token.ana, body: { name, location } });
  expect(r.status).toBe(201);
  const x = await json(r), at = `/v1/spaces/${x.spaceId}/aidlc/project`;
  await setupProjectJob(db, { spaceId: x.spaceId, projectId: x.project.id, by: f.ids.ana }, { clash: (p) => portClashOf(db, p) });
  const project = await json(await call("GET", at, { token: f.token.ana }));
  if (project.portClash) pairs.push(path.join(portsHome(x.project.id).dir, String(project.portClash.staging)));
  return { at, id: x.project.id as string, project, dir: path.join(reposRoot()!, name) };
}
const answer = (at: string, own: unknown, token: string | undefined = f.token.ana) => call("POST", `${at}/ports`, { ...(token ? { token } : {}), body: { own } });
const entries = () => db.select().from(activity).where(eq(activity.action, "aidlc.own_ports"));
const names = () => { const n = Math.random().toString(36).slice(2, 8); return [`op-${n}-a`, `op-${n}-b`] as const; };

setDefaultTimeout(60_000);
describe("two projects from one repository", () => {
  it("the second is told whose address it names and gets its own ports; the code stays the same", async () => {
    const [a, b] = names(), src = source(), first = await create(a, src), second = await create(b, src);
    expect(first.project.portClash ?? null).toBeNull();
    const clash = second.project.portClash;
    expect(clash).toMatchObject({ port: PORT + 1, project: a });
    expect(clash.production).toBe(clash.staging + 1);
    const before = git(second.dir, "rev-parse", "main"), r = await answer(second.at, true);
    expect([r.status, (await json(r)).portClash]).toEqual([200, null]);
    expect(JSON.parse(readFileSync(path.join(second.dir, ".git", OWN_PORTS_FILE), "utf8"))).toEqual({ [PORT]: clash.staging, [PORT + 1]: clash.production });
    expect([git(second.dir, "rev-parse", "main"), git(second.dir, "status", "--porcelain")]).toEqual([before, ""]);
    expect((await entries()).map((x) => x.after)).toEqual([{ own: true, staging: clash.staging, production: clash.production }]);
    // Answered once.
    expect(await json(await answer(second.at, false))).toMatchObject({ error: { code: "invalid_state", reason: { key: "refusal.portsNotNow" } } });
  });

  it("keeping the same ports changes nothing and asks no more; only whoever manages the project answers", async () => {
    const [a, b] = names(), src = source();
    await create(a, src);
    const second = await create(b, src);
    expect((await call("POST", `${second.at}/ports`, { body: { own: true } })).status).toBe(401);
    expect((await answer(second.at, true, f.token.dimas)).status).toBe(403);
    expect((await answer(second.at, "yes")).status).toBe(400);
    expect(await entries()).toEqual([]);
    const r = await answer(second.at, false);
    expect([r.status, (await json(r)).portClash]).toEqual([200, null]);
    expect(existsSync(path.join(second.dir, ".git", OWN_PORTS_FILE))).toBe(false);
    expect((await entries()).map((x) => x.after)).toEqual([{ own: false }]);
  });

  it("waits while a release is under way: it read the old address already", async () => {
    const [a, b] = names(), src = source();
    await create(a, src);
    const second = await create(b, src), space = second.at.split("/")[3]!;
    const asked = requestRecord({ id: 1, title: "Change", text: "t", requester: f.ids.ana, at: 1 }), rec = { ...asked.record, run: { ...asked.record.run, stage: "releasing" as const } };
    const store = new PgRunStore({ spaceId: space, projectId: second.id });
    await store.create(rec, asked.events);
    expect(await json(await answer(second.at, true))).toMatchObject({ error: { code: "invalid_state", reason: { key: "refusal.liveBusy" } } });
    expect(existsSync(path.join(second.dir, ".git", OWN_PORTS_FILE))).toBe(false);
    await db.update(aidlcRuns).set({ stage: "live" }).where(eq(aidlcRuns.projectId, second.id));
    expect((await answer(second.at, true)).status).toBe(200);
  });

  it("a comparison that fails never fails the setup", async () => {
    const [a] = names(), src = source();
    made.push(a);
    const x = await json(await call("POST", "/v1/aidlc/projects", { token: f.token.ana, body: { name: a, location: src } }));
    await setupProjectJob(db, { spaceId: x.spaceId, projectId: x.project.id, by: f.ids.ana }, { clash: async () => { throw new Error("x"); } });
    expect(await json(await call("GET", `/v1/spaces/${x.spaceId}/aidlc/project`, { token: f.token.ana }))).toMatchObject({ setup: { state: "ready" }, portClash: null });
  });
});
