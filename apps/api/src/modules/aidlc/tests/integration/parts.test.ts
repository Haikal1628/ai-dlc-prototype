// Parts (PRD 0.85; the engine's areas, contract 0.79 §3): read by every member, changed by the Product Owner and the
// Admin (aidlc.parts), saved in the database and committed by the worker into the target's .aidlc/project.json on main.
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { activity } from "../../../audit";
import { writePartsJob } from "../../parts";
import { aidlcParts, aidlcProjects, aidlcRuns } from "../../schema";
import { aidlcFixture, placeProject } from "./fixture";

let f: Awaited<ReturnType<typeof aidlcFixture>>;
const REPO = `aidlc-parts-${process.pid}`;
const DIR = path.resolve(import.meta.dir, "../../../../../../..", ".superpowers", "scratch", REPO);
const g = (...a: string[]) => {
  const r = Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: DIR });
  if (r.exitCode !== 0) throw new Error(r.stderr.toString());
  return r.stdout.toString().trim();
};
beforeEach(async () => {
  f = await aidlcFixture();
  rmSync(DIR, { recursive: true, force: true });
  mkdirSync(path.join(DIR, ".aidlc"), { recursive: true });
  for (const d of ["src/admin", "src/shop", "src/lib"]) mkdirSync(path.join(DIR, d), { recursive: true });
  writeFileSync(path.join(DIR, ".aidlc/project.json"), JSON.stringify({ ci: [["bun", "test"]], builderPaths: ["src/"], sharedPaths: ["src/lib/"] }));
  for (const d of ["src/admin", "src/shop", "src/lib"]) writeFileSync(path.join(DIR, d, "x.ts"), "1");
  g("init", "-q", "-b", "main");
  g("add", "-A");
  g("commit", "-q", "-m", "init");
});
afterAll(() => rmSync(DIR, { recursive: true, force: true }));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (r: Response): Promise<any> => r.json();
const create = () => placeProject(f.spaceId, { name: "Toko Online", repoPath: REPO, slaHours: 24 });
const SHOP = { name: "Shop pages and cart", sentence: "What customers see.", paths: ["src/shop/"] };
const STAFF = { name: "Staff dashboard", sentence: "Where staff manage orders and stock.", paths: ["src/admin/"] };
const save = (who: keyof typeof f.token, parts: unknown[]) => call("PUT", `${f.base}/parts`, { token: f.token[who], body: { parts } });
const projectRow = async () => (await db.select().from(aidlcProjects).where(eq(aidlcProjects.spaceId, f.spaceId)))[0]!;

describe("parts", () => {
  it("guards: only the PO and the Admin change parts (403 before any read); every member reads them; no project is 404", async () => {
    for (const who of ["rina", "dimas", "obi", "mira"] as const) {
      expect((await save(who, [SHOP])).status, who).toBe(403);
      expect((await call("POST", `${f.base}/parts/suggest`, { token: f.token[who], body: { description: "An online shop with a cart." } })).status, who).toBe(403);
    }
    expect((await call("GET", `${f.base}/parts`, { token: f.token.mira })).status).toBe(403);
    expect((await call("GET", `${f.base}/parts`, { token: f.token.obi })).status).toBe(404);
    expect((await save("owen", [SHOP])).status).toBe(404);
    await create();
    expect(await json(await call("GET", `${f.base}/parts`, { token: f.token.rina }))).toEqual({
      parts: [], sharedPaths: ["src/lib/"], suggestsLeft: 5, write: { state: "idle", error: null, reason: null, at: null, commit: null },
    });
  });

  it("a new part's folder follows the project's structure, also before there is any code (PRD 19.4 S-6)", async () => {
    await create();
    const suggest = async () => (await json(await call("POST", `${f.base}/parts/suggest`, { token: f.token.owen, body: { description: "A job site. Job seekers apply. Admin checks the companies." } }))).parts.map((x: { paths: string[] }) => x.paths[0]);
    const doc = (text: string) => { mkdirSync(path.join(DIR, "docs"), { recursive: true }); writeFileSync(path.join(DIR, "docs/structure.md"), text); g("add", "-A"); g("commit", "-q", "-m", "structure"); };
    expect(await suggest()).toEqual(["src/job-seekers/", "src/admin/"]);
    doc("| Where | What |\n| --- | --- |\n| `src/features/<name>/` | one thing |\n");
    expect(await suggest()).toEqual(["src/features/job-seekers/", "src/features/admin/"]);
    const place = await json(await call("POST", `${f.base}/parts/place`, { token: f.token.owen, body: { sentence: "Companies post jobs" } }));
    expect(place.part.paths).toEqual(["src/features/companies/"]);
    doc("| Where | What |\n| --- | --- |\n| `src/<name>/` | one thing |\n");
    expect(await suggest()).toEqual(["src/job-seekers/", "src/admin/"]);
    g("rm", "-q", "-r", "src", "docs"); g("commit", "-q", "-m", "empty");
    expect(await suggest()).toEqual(["src/features/job-seekers/", "src/features/admin/"]);
  });

  it("suggest: from the PO's words and the repository's top folders; Suggest again at most 5 times per split", async () => {
    await create();
    const s = await json(await call("POST", `${f.base}/parts/suggest`, { token: f.token.owen, body: { description: "An online shop. Customers browse the shop and pay. Staff use the admin dashboard." } }));
    expect(s.parts.map((x: { paths: string[] }) => x.paths)).toEqual([["src/shop/"], ["src/admin/"]]);
    expect(s.suggestsLeft).toBe(5);
    for (let i = 4; i >= 0; i--) {
      const again = await json(await call("POST", `${f.base}/parts/suggest`, { token: f.token.owen, body: { description: "Only the shop the customers see.", again: true } }));
      expect(again.suggestsLeft).toBe(i);
    }
    const sixth = await call("POST", `${f.base}/parts/suggest`, { token: f.token.owen, body: { description: "Only the shop.", again: true } });
    expect(sixth.status).toBe(409);
    // A suggestion saves no part and writes no activity.
    expect((await json(await call("GET", `${f.base}/parts`, { token: f.token.owen }))).parts).toEqual([]);
    expect((await db.select().from(activity).where(eq(activity.action, "aidlc.parts_save"))).length).toBe(0);
  });

  it("save: §3.1 refusals are 400 in words; Looks right saves, records once, resets the split and queues the write", async () => {
    await create();
    const overlap = await save("owen", [SHOP, { ...STAFF, paths: ["src/shop/admin/"] }]);
    expect([overlap.status, (await json(overlap)).error.message]).toEqual([400, "Two parts share a folder: src/shop/admin/"]);
    const outside = await save("owen", [{ ...SHOP, paths: ["docs/"] }]);
    expect((await json(outside)).error.message).toBe("The part Shop pages and cart has a folder outside the app's code: docs/");
    // A folder may have any name a repository can hold, but never a way out of the app's code.
    for (const p of ["src/../docs/", "src//", "src/a", "src/a\\b/", "src/a\nb/"]) expect([p, (await save("owen", [{ ...SHOP, paths: [p] }])).status]).toEqual([p, 400]);
    const named = await json(await save("owen", [{ ...SHOP, paths: ["src/résumé/", "src/(shop)/toko kue/"] }]));
    expect(named.parts[0].paths).toEqual(["src/résumé/", "src/(shop)/toko kue/"]);
    await save("owen", []);
    await db.delete(activity).where(eq(activity.action, "aidlc.parts_save"));
    const ok = await json(await save("owen", [SHOP, STAFF]));
    expect(ok.parts.map((x: { id: string }) => x.id)).toEqual(["shop-pages-and-cart", "staff-dashboard"]);
    expect(ok.write.state).toBe("pending");
    // The same list again changes nothing and records nothing.
    await save("owen", [{ ...SHOP, id: "shop-pages-and-cart" }, { ...STAFF, id: "staff-dashboard" }]);
    const entries = await db.select({ after: activity.after }).from(activity).where(eq(activity.action, "aidlc.parts_save"));
    expect(entries).toEqual([{ after: { parts: ["Shop pages and cart (src/shop/)", "Staff dashboard (src/admin/)"] } }]);
  });

  it("saving the parts keeps the run whose turn a part is (review B3); a part named App never takes the whole app's key", async () => {
    await create();
    await json(await save("owen", [SHOP, STAFF]));
    const x = await projectRow();
    const turn = Bun.randomUUIDv7();
    await db.update(aidlcParts).set({ slotRunId: turn }).where(and(eq(aidlcParts.projectId, x.id), eq(aidlcParts.key, "shop-pages-and-cart")));
    mkdirSync(path.join(DIR, "src/app"), { recursive: true });
    writeFileSync(path.join(DIR, "src/app/x.ts"), "1");
    g("add", "-A");
    g("commit", "-q", "-m", "app");
    // A rename of one part and a new one, while the shop's run holds its turn.
    const out = await json(await save("owen", [{ ...SHOP, id: "shop-pages-and-cart", name: "Shop" }, { ...STAFF, id: "staff-dashboard" }, { name: "App", sentence: "The app shell.", paths: ["src/app/"] }]));
    expect(out.parts.map((y: { id: string }) => y.id)).toEqual(["shop-pages-and-cart", "staff-dashboard", "app-2"]);
    const rows = await db.select({ key: aidlcParts.key, slot: aidlcParts.slotRunId }).from(aidlcParts).where(eq(aidlcParts.projectId, x.id));
    expect(Object.fromEntries(rows.map((y) => [y.key, y.slot]))).toEqual({ "shop-pages-and-cart": turn, "staff-dashboard": null, "app-2": null });
  });

  it("the worker commits the parts on the target's main; a failed write says so and Try again queues it once more", async () => {
    await create();
    await save("ana", [SHOP, STAFF]);
    await writePartsJob(db, { spaceId: f.spaceId, projectId: (await projectRow()).id });
    const done = await json(await call("GET", `${f.base}/parts`, { token: f.token.obi }));
    expect(done.write).toMatchObject({ state: "written", commit: g("rev-parse", "main"), error: null });
    expect(JSON.parse(g("show", "main:.aidlc/project.json")).areas).toEqual([
      { id: "shop-pages-and-cart", name: "Shop pages and cart", paths: ["src/shop/"] },
      { id: "staff-dashboard", name: "Staff dashboard", paths: ["src/admin/"] },
    ]);
    expect((await call("POST", `${f.base}/parts/write`, { token: f.token.ana })).status).toBe(409);
    await save("ana", [SHOP]);
    await writePartsJob(db, { spaceId: f.spaceId, projectId: (await projectRow()).id }, async () => ({ ok: false, error: "main changed while the parts were being written. Try again." }));
    expect((await json(await call("GET", `${f.base}/parts`, { token: f.token.ana }))).write).toMatchObject({ state: "failed", error: "main changed while the parts were being written. Try again.", reason: { key: "kept.mainMoved", values: {} } });
    expect((await json(await call("POST", `${f.base}/parts/write`, { token: f.token.owen }))).write.state).toBe("pending");
    expect((await db.select().from(activity).where(eq(activity.action, "aidlc.parts_write"))).length).toBe(1);
  });

  it("a request's part: matched from its words for the check step and stored on the run (display only until G3)", async () => {
    await create();
    await save("owen", [SHOP, STAFF]);
    const m = await json(await call("POST", `${f.base}/parts/match`, { token: f.token.rina, body: { text: "Fix the cart total" } }));
    const choices = [{ id: "shop-pages-and-cart", name: "Shop pages and cart" }, { id: "staff-dashboard", name: "Staff dashboard" }];
    expect(m).toEqual({ id: "shop-pages-and-cart", name: "Shop pages and cart", word: "cart", parts: 2, choices, ahead: null, aiStopped: false });
    expect(await json(await call("POST", `${f.base}/parts/match`, { token: f.token.rina, body: { text: "Make it faster" } }))).toEqual({ id: "app", name: null, word: null, parts: 2, choices, ahead: null, aiStopped: false });
    const place = await json(await call("POST", `${f.base}/parts/place`, { token: f.token.owen, body: { sentence: "Stock reports for staff" } }));
    expect(place.takenFrom).toEqual({ id: "staff-dashboard", name: "Staff dashboard" });
  });

  it("the part a requester chose wins over the words, and one the project doesn't have is refused (PRD 1.10)", async () => {
    await create();
    await save("owen", [SHOP, STAFF]);
    const send = (part: string) => call("POST", `${f.base}/runs`, { token: f.token.rina, body: { title: "Cart total is wrong", text: "The cart shows the old total.", part } });
    expect((await send("gone")).status).toBe(409);
    expect(await db.select().from(aidlcRuns).where(eq(aidlcRuns.spaceId, f.spaceId))).toHaveLength(0);
    expect((await send("staff-dashboard")).status).toBe(201);
    expect((await send("app")).status).toBe(201);
    const runs = await db.select({ area: aidlcRuns.area }).from(aidlcRuns).where(eq(aidlcRuns.spaceId, f.spaceId)).orderBy(aidlcRuns.number);
    expect(runs.map((x) => x.area)).toEqual(["staff-dashboard", null]);
    expect((await call("POST", `${f.base}/parts/match`, { token: f.token.rina, body: { text: "Fix the cart total", part: "gone" } })).status).toBe(409);
  });

  it("the check step and the list name the request ahead, per part (Q53)", async () => {
    await create();
    await save("owen", [SHOP, STAFF]);
    const send = (part: string) => call("POST", `${f.base}/runs`, { token: f.token.rina, body: { title: "Cart total is wrong", text: "The cart shows the old total.", part } });
    const ahead = async (part: string) => (await json(await call("POST", `${f.base}/parts/match`, { token: f.token.rina, body: { text: "Anything", part } }))).ahead;
    await send("staff-dashboard");
    expect([await ahead("staff-dashboard"), await ahead("shop-pages-and-cart"), await ahead("app")]).toEqual([{ run: 1, whole: false }, null, { run: 1, whole: false }]);
    // Run 1 works in its part; run 2 waits there, as the worker writes it.
    const id = (await projectRow()).id;
    await send("staff-dashboard");
    const rows = await db.select().from(aidlcRuns).where(eq(aidlcRuns.projectId, id)).orderBy(aidlcRuns.number);
    await db.update(aidlcParts).set({ slotRunId: rows[0]!.id }).where(and(eq(aidlcParts.projectId, id), eq(aidlcParts.key, "staff-dashboard")));
    const rec = rows[1]!.record as { run: { log: object[] } };
    rec.run.log.push({ actor: "Orchestrator", title: "Queued", text: "Run 1 is ahead of it.", at: Date.now() });
    await db.update(aidlcRuns).set({ record: rec }).where(eq(aidlcRuns.id, rows[1]!.id));
    const page = await json(await call("GET", `/v1/aidlc/requests?tab=all&projectId=${id}&sort=number`, { token: f.token.owen }));
    expect(page.items.map((x: { part: unknown; turn: unknown }) => [x.part, x.turn])).toEqual([
      [{ id: "staff-dashboard", name: "Staff dashboard" }, null],
      [{ id: "staff-dashboard", name: "Staff dashboard" }, { run: 1, whole: false, next: true }],
    ]);
  });

  it("a sent request stores the part read from it, and names it to the engine in the run's record (contract 0.79 §3.2)", async () => {
    await create();
    await save("owen", [SHOP, STAFF]);
    const sent = await call("POST", `${f.base}/runs`, { token: f.token.rina, body: { title: "Cart total is wrong", text: "The cart shows the old total." } });
    expect(sent.status).toBe(201);
    const [run] = await db.select({ area: aidlcRuns.area, record: aidlcRuns.record }).from(aidlcRuns).where(eq(aidlcRuns.spaceId, f.spaceId));
    expect(run!.area).toBe("shop-pages-and-cart");
    // The id only: the engine resolves its folders against the repository's settings when the run starts.
    const state = (run!.record as { run: { areaId?: string; area?: unknown } }).run;
    expect([state.areaId, state.area]).toEqual(["shop-pages-and-cart", undefined]);
  });
});
