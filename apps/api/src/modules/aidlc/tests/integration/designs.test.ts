// A project's design in Figma as data (docs/aidlc/rancangan-figma.md, step 3): the choice per project and who changes it,
// the run that keeps the choice it was sent under, a run's newest design with its stored pictures, and what the database
// itself refuses. Nothing here calls Figma: the file keys, ids and pictures are made up.
import { DESIGN_PICTURES_MAX, designKeys, type DesignCheck } from "@starterkit/shared/aidlc/figma";
import type { AidlcProjectDto, AidlcRunDesignDto } from "@starterkit/shared/contracts/aidlc";
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { activity } from "../../../audit";
import { spaces, withSpace } from "../../../spaces";
import { designsRoot, pictureFile } from "../../designs";
import { aidlcDesignPictures, aidlcDesigns, aidlcPolicy, aidlcProjects, aidlcRuns } from "../../schema";
import { aidlcFixture } from "./fixture";

let f: Awaited<ReturnType<typeof aidlcFixture>>;
const KEY = "Fictional0File0Key0000";
const SCREENS = [{ id: "guest-book", name: "Guest book" }];
const at = (spaceId = f.spaceId) => ({ spaceIds: [spaceId], userId: null });
const projects: Record<string, string> = {};
const url = () => `${f.base}/project`;
const patch = (token: string | undefined, body: object, to = url()) => call("PATCH", to, { ...(token ? { token } : {}), body });
const project = async () => (await (await call("GET", url(), { token: f.token.obi })).json()) as AidlcProjectDto;
const set = (x: Partial<typeof aidlcProjects.$inferInsert>) => withSpace(at(), (tx) => tx.update(aidlcProjects).set(x).where(eq(aidlcProjects.spaceId, f.spaceId)));
async function send(): Promise<{ id: string; figma: boolean }> {
  const r = await call("POST", `${f.base}/runs`, { token: f.token.rina, body: { title: "Add a guest book", text: "A page where visitors leave a note." } });
  expect(r.status).toBe(201);
  const { id } = (await r.json()) as { id: string };
  return { id, figma: await figmaOf(id) };
}
const figmaOf = async (id: string) => (await withSpace(at(), (tx) => tx.select({ figma: aidlcRuns.figma }).from(aidlcRuns).where(eq(aidlcRuns.id, id))))[0]!.figma;
const bytesOf = (key: string) => Buffer.from(`a fictional picture of ${key}`);
const CHECK: DesignCheck = {
  done: true, loose: [{ key: "guest-book/data-light", count: 1, nodes: ["12:34"] }], unsure: [], contrastUnsure: [], controls: 2,
  contrast: [{ kind: "control", colours: ["#cccccc"], on: "#ffffff", ratio: 1.61, needs: 3, places: [{ key: "guest-book/data-light", count: 1, nodes: ["12:35"] }] }],
};
type Design = typeof aidlcDesigns.$inferInsert;
const row = (x: Partial<Design> = {}, spaceId = f.spaceId): Design => ({ id: Bun.randomUUIDv7(), spaceId, projectId: projects[spaceId]!, screens: SCREENS, ...x });
/** A design as the job of step 4 will write it: running, its pictures on disk and in the database, then done. */
async function drawn(x: Partial<Design> = {}, spaceId = f.spaceId) {
  const d = row({ state: "running", startedAt: new Date(), checked: CHECK, frames: { "design-system/light": "1:2" }, notInCode: ["guest-book/stale"], ...x }, spaceId);
  const pictures = designKeys(SCREENS).map((key, position) => {
    const b = bytesOf(key);
    return { id: Bun.randomUUIDv7(), spaceId, designId: d.id, position, key, size: b.length, sha256: new Bun.CryptoHasher("sha256").update(b).digest("hex"), width: 1440, height: 900 };
  });
  await withSpace(at(spaceId), async (tx) => {
    await tx.insert(aidlcDesigns).values(d);
    await tx.insert(aidlcDesignPictures).values(pictures);
    await tx.update(aidlcDesigns).set({ state: "done", version: x.version ?? "1.0.0", finishedAt: new Date() }).where(eq(aidlcDesigns.id, d.id));
  });
  mkdirSync(path.dirname(pictureFile(pictures[0]!)), { recursive: true });
  for (const p of pictures) writeFileSync(pictureFile(p), bytesOf(p.key));
  return { id: d.id, pictures };
}
/** The database's own refusal, by the constraint or the trigger's words. */
const refusal = async (p: Promise<unknown>) => {
  const e = (await p.then(() => null, (x: unknown) => x)) as { cause?: { message?: string } } | null;
  return e ? `${String(e)} ${e.cause?.message ?? ""}` : "accepted";
};

beforeEach(async () => {
  f = await aidlcFixture();
  for (const spaceId of [f.spaceId, f.otherSpaceId]) {
    projects[spaceId] = Bun.randomUUIDv7();
    await withSpace(at(spaceId), (tx) => tx.insert(aidlcProjects).values({ id: projects[spaceId]!, spaceId, name: "Tasks app", repoPath: "aidlc-design-tests/none", live: true, agentRoles: ["Designer"] }));
  }
});
afterEach(() => { for (const s of [f.spaceId, f.otherSpaceId]) rmSync(path.join(designsRoot(), s), { recursive: true, force: true }); });

describe("the project's choice", () => {
  it("says a new app's design comes before its plan, until something was added to the app", async () => {
    const before = async () => (await project()).figma.beforePlan;
    await set({ setupSource: { kind: "folder", path: "D:/work/shop" } });
    expect(await before()).toBe(false);
    await set({ setupSource: { kind: "github", url: "https://github.com/new-order-aidlc/shop", owner: "new-order-aidlc", repo: "shop", empty: true } });
    expect(await before()).toBe(true);
    await set({ setupSource: { kind: "empty" } });
    expect(await before()).toBe(true);
    const { id } = await send();
    const stage = (x: string) => withSpace(at(), (tx) => tx.update(aidlcRuns).set({ stage: x }).where(eq(aidlcRuns.id, id)));
    await stage("rejected");
    expect(await before()).toBe(true);
    await stage("merged");
    expect(await before()).toBe(false);
  });

  it("a project that was there before is not asked yet; its Product Owner or the Admin answers, once in the activity log", async () => {
    expect((await project()).figma).toEqual({ choice: "unasked", url: null, version: null, screens: 0, last: null, beforePlan: false });
    expect((await patch(f.token.owen, { figma: "on" })).status).toBe(200);
    expect((await patch(f.token.ana, { figma: "on" })).status).toBe(200);
    const off = (await (await patch(f.token.ana, { figma: "off" })).json()) as AidlcProjectDto;
    expect(off.figma.choice).toBe("off");
    const entries = await db.select().from(activity).where(eq(activity.action, "aidlc.project_update")).orderBy(activity.at, activity.id);
    expect(entries.map((e) => [e.actorId, e.before, e.after])).toEqual([[f.ids.owen, { figma: "unasked" }, { figma: "on" }], [f.ids.ana, { figma: "on" }, { figma: "off" }]]);
  });

  it("no one else: no session, a Member, someone with no AI-DLC role or of another space; nor any other value; nor in an archived space", async () => {
    expect((await patch(undefined, { figma: "on" })).status).toBe(401);
    for (const who of ["rina", "obi", "mira"] as const) expect([who, (await patch(f.token[who], { figma: "on" })).status]).toEqual([who, 403]);
    expect((await patch(f.token.owen, { figma: "on" }, `/v1/spaces/${f.otherSpaceId}/aidlc/project`)).status).toBe(403);
    for (const figma of ["unasked", "yes", true, null]) expect((await patch(f.token.owen, { figma })).status).toBe(400);
    for (const more of [{ figmaFileKey: KEY }, { url: "https://www.figma.com/design/x" }]) expect((await patch(f.token.owen, more)).status).toBe(400);
    await db.update(spaces).set({ status: "archived" }).where(eq(spaces.id, f.spaceId));
    const r = await patch(f.token.owen, { figma: "on" });
    expect([r.status, ((await r.json()) as { error: { code: string } }).error.code]).toEqual([409, "space_archived"]);
    expect((await project()).figma.choice).toBe("unasked");
    expect(await db.select().from(activity).where(eq(activity.action, "aidlc.project_update"))).toEqual([]);
  });

  it("a run keeps the choice it was sent under; the Designer off, in the project or everywhere, or a simulated run means no Figma", async () => {
    await set({ figma: "on" });
    const first = await send();
    expect(first.figma).toBe(true);
    await patch(f.token.owen, { figma: "off" });
    expect((await send()).figma).toBe(false);
    expect(await figmaOf(first.id)).toBe(true);
    await set({ figma: "on", agentRoles: ["Architect"] });
    expect((await send()).figma).toBe(false);
    await set({ agentRoles: ["Designer"], live: false });
    expect((await send()).figma).toBe(false);
    await set({ live: true });
    await db.insert(aidlcPolicy).values({ version: 1, ci: 2, rework: 2, replan: 1, lightMaxFiles: 3, lightMaxLines: 120, slaHours: 24, agentsOff: ["Designer"] });
    expect((await send()).figma).toBe(false);
  });
});

describe("a run's design", () => {
  const read = async (runId: string, token = f.token.obi) => call("GET", `${f.base}/runs/${runId}/design`, { token });

  it("none, then the newest one, whatever its state; pictures in order once done; never a node id, a frame or a cost", async () => {
    const { id: runId } = await send();
    expect(await (await read(runId)).json()).toEqual({ design: null, plan: "none" });
    await set({ figmaFileKey: KEY });
    // Both times from this machine: the database's own clock may differ by more than the step between them.
    const d = await drawn({ runId, createdAt: new Date(Date.now() - 1_000) });
    const text = await (await read(runId)).text(), { design } = JSON.parse(text) as AidlcRunDesignDto;
    expect(design).toMatchObject({ id: d.id, state: "done", reason: null, version: "1.0.0", screens: SCREENS, notInCode: ["guest-book/stale"] });
    expect(design!.pictures.map((p) => [p.id, p.key])).toEqual(d.pictures.map((p) => [p.id, p.key]));
    expect(design!.check).toMatchObject({ done: true, controls: 2, loose: [{ key: "guest-book/data-light", count: 1 }], contrast: [{ ratio: 1.61, needs: 3 }] });
    for (const hidden of ["12:34", "12:35", "1:2", "nodes", "frames", "cost", "sha256"]) expect([hidden, text.includes(hidden)]).toEqual([hidden, false]);
    expect((await project()).figma).toMatchObject({ choice: "unasked", url: `https://www.figma.com/design/${KEY}`, version: "1.0.0", screens: 1, last: { state: "done" } });

    const again = row({ runId, createdAt: new Date() });
    await withSpace(at(), (tx) => tx.insert(aidlcDesigns).values(again));
    expect(((await (await read(runId)).json()) as AidlcRunDesignDto).design).toMatchObject({ id: again.id, state: "pending", pictures: [], check: null });
    // The project still names the version people can look at.
    expect((await project()).figma).toMatchObject({ version: "1.0.0", screens: 1, last: { state: "pending" } });
  });

  it("read by the space's AI-DLC members only; a run of another space is 404", async () => {
    const { id } = await send();
    expect((await call("GET", `${f.base}/runs/${id}/design`)).status).toBe(401);
    expect((await read(id, f.token.mira)).status).toBe(403);
    expect((await call("GET", `/v1/spaces/${f.otherSpaceId}/aidlc/runs/${id}/design`, { token: f.token.rina })).status).toBe(403);
    expect((await call("GET", `/v1/spaces/${f.otherSpaceId}/aidlc/runs/${id}/design`, { token: f.superadmin })).status).toBe(404);
  });
});

describe("a stored picture", () => {
  const read = (designId: string, id: string, token: string | undefined = f.token.obi) => call("GET", `${f.base}/designs/${designId}/pictures/${id}`, token ? { token } : {});

  it("is the PNG as stored, shown in the page and never cached", async () => {
    const d = await drawn();
    const r = await read(d.id, d.pictures[3]!.id);
    expect([r.status, r.headers.get("content-type"), r.headers.get("x-content-type-options"), r.headers.get("cache-control"), r.headers.get("content-disposition")])
      .toEqual([200, "image/png", "nosniff", "no-store", null]);
    expect(Buffer.from(await r.arrayBuffer())).toEqual(bytesOf(d.pictures[3]!.key));
  });

  it("404 for another space's, another design's, a design not done, and a file that is gone or was changed; 401 and 403 before that", async () => {
    const d = await drawn(), other = await drawn({}, f.otherSpaceId), [a, b] = d.pictures;
    expect((await call("GET", `${f.base}/designs/${d.id}/pictures/${a!.id}`)).status).toBe(401);
    expect((await read(d.id, a!.id, f.token.mira)).status).toBe(403);
    expect((await read(other.id, other.pictures[0]!.id)).status).toBe(404);
    expect((await read(other.id, a!.id)).status).toBe(404);
    const half = row({ state: "running", startedAt: new Date() }), p = { ...a!, id: Bun.randomUUIDv7(), designId: half.id };
    await withSpace(at(), async (tx) => { await tx.insert(aidlcDesigns).values(half); await tx.insert(aidlcDesignPictures).values(p); });
    mkdirSync(path.dirname(pictureFile(p)), { recursive: true });
    writeFileSync(pictureFile(p), bytesOf(p.key));
    expect((await read(half.id, p.id)).status).toBe(404);
    // The same length, one letter different.
    writeFileSync(pictureFile(a!), Buffer.from(bytesOf(a!.key).toString().replace("fictional", "fictionaL")));
    expect((await read(d.id, a!.id)).status).toBe(404);
    rmSync(pictureFile(b!));
    expect((await read(d.id, b!.id)).status).toBe(404);
  });
});

describe("what the database itself refuses", () => {
  const add = (x: Partial<Design>) => refusal(withSpace(at(), (tx) => tx.insert(aidlcDesigns).values(row(x))));
  const now = new Date();

  it("a done design and its pictures never change, and none is added", async () => {
    const d = await drawn(), p = d.pictures[0]!, never = "a finished aidlc design never changes";
    expect(await refusal(withSpace(at(), (tx) => tx.update(aidlcDesigns).set({ version: "1.0.1" }).where(eq(aidlcDesigns.id, d.id))))).toContain(never);
    expect(await refusal(withSpace(at(), (tx) => tx.update(aidlcDesignPictures).set({ sha256: "0".repeat(64) }).where(eq(aidlcDesignPictures.id, p.id))))).toContain(never);
    expect(await refusal(withSpace(at(), (tx) => tx.insert(aidlcDesignPictures).values({ ...p, id: Bun.randomUUIDv7(), key: "other/data-light", position: 50 })))).toContain(never);
    // Drawing again is a new row, with a version of its own.
    expect(await add({ state: "done", version: "1.0.0", startedAt: now, finishedAt: now })).toContain("aidlc_designs_version");
    expect(await add({ state: "done", version: "1.0.1", startedAt: now, finishedAt: now })).toBe("accepted");
  });

  it("two jobs at once in a project, a state without what belongs to it, more screens or pictures than the limit", async () => {
    expect(await add({ state: "running", startedAt: now })).toBe("accepted");
    expect(await add({ state: "running", startedAt: now })).toContain("aidlc_designs_running");
    expect(await add({ state: "running" })).toContain("aidlc_designs_times");
    expect(await add({ state: "failed", finishedAt: now })).toContain("aidlc_designs_reason");
    expect(await add({ state: "failed", finishedAt: now, reason: "pictures" })).toBe("accepted");
    expect(await add({ state: "done", startedAt: now, finishedAt: now })).toContain("aidlc_designs_version_shape");
    // No screen is known while it waits; a done one has some.
    expect(await add({ screens: [] })).toBe("accepted");
    expect(await add({ state: "done", startedAt: now, finishedAt: now, version: "9.0.0", screens: [] })).toContain("aidlc_designs_screens");
    expect(await add({ state: "skipped", startedAt: now, finishedAt: now, screens: [] })).toBe("accepted");
    expect(await add({ state: "skipped", startedAt: now, finishedAt: now, screens: [], reason: "off" })).toBe("accepted");
    expect(await add({ state: "skipped", startedAt: now, finishedAt: now, screens: [], reason: "pictures" })).toContain("aidlc_designs_reason");
    expect(await add({ reason: "off" })).toContain("aidlc_designs_reason");
    expect(await add({ basis: "other" })).toContain("aidlc_designs_basis");
    for (const screens of [{}, Array.from({ length: 21 }, (_, i) => ({ id: `s${i}`, name: "S" }))]) expect(await add({ screens })).toContain("aidlc_designs_screens");
    const [running] = await withSpace(at(), (tx) => tx.select().from(aidlcDesigns).where(and(eq(aidlcDesigns.spaceId, f.spaceId), eq(aidlcDesigns.state, "running"))));
    const picture = (x: object) => refusal(withSpace(at(), (tx) => tx.insert(aidlcDesignPictures).values({ id: Bun.randomUUIDv7(), spaceId: f.spaceId, designId: running!.id, position: 0, key: "design-system/light", size: 1, sha256: "a".repeat(64), width: 1, height: 1, ...x })));
    expect(await picture({ position: DESIGN_PICTURES_MAX })).toContain("aidlc_design_pictures_count");
    expect(await picture({ size: 10 * 1024 * 1024 + 1 })).toContain("aidlc_design_pictures_size");
    expect(await picture({ width: 20_001 })).toContain("aidlc_design_pictures_sides");
    for (const key of ["design-system/data-light", "../x/data-light", "cart/hover-light"]) expect(await picture({ key })).toContain("aidlc_design_pictures_key_shape");
    expect(await picture({ position: DESIGN_PICTURES_MAX - 1 })).toBe("accepted");
  });

  it("one file per project, and a key that is only letters and digits", async () => {
    await set({ figmaFileKey: KEY });
    const other = (figmaFileKey: string) => refusal(withSpace(at(f.otherSpaceId), (tx) => tx.update(aidlcProjects).set({ figmaFileKey }).where(eq(aidlcProjects.spaceId, f.otherSpaceId))));
    expect(await other(KEY)).toContain("aidlc_projects_figma_file_key_unique");
    expect(await other(`${KEY}/../x`)).toContain("aidlc_projects_figma_file_key");
  });
});
