// The product planned first (PRD 19.2): a plan from the idea or from the code through the worker's own
// engine, its documents and pictures, one approval, and the suggested requests, each sent once by a person. The agents and
// the browser are fakes; git, the database and the routes are the real ones.
import { afterAll, beforeEach, describe, expect, it, setDefaultTimeout } from "bun:test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import type { Agents } from "@starterkit/engine/src/agents";
import type { BrowserCheck } from "@starterkit/engine/src/browser";
import { createFixture } from "@starterkit/engine/src/fixture";
import { makeProduct } from "@starterkit/engine/src/product";
import { PRODUCT_SYSTEM, type ProductRole } from "@starterkit/engine/src/product-prompts";
import { stubAgents } from "@starterkit/engine/src/stub";
import { GOOD, PRD } from "@starterkit/engine/test/product-fakes";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { aidlcPolicy, aidlcProjects, aidlcRuns } from "../../schema";
import { advanceRun } from "../../worker";
import { aidlcFixture } from "./fixture";

setDefaultTimeout(180_000);
const SCRATCH = path.resolve(import.meta.dir, "../../../../../../..", ".superpowers", "scratch"), DIR = `aidlc-product-tests/${process.pid}`;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const IDEA = { title: "A stock list for my shop", text: "A small shop wants to see what is left of every item.", product: "idea" };
let f: Awaited<ReturnType<typeof aidlcFixture>>, projectId: string, n = 0, picture = PNG;
afterAll(() => rmSync(path.join(SCRATCH, DIR), { recursive: true, force: true }));
beforeEach(async () => {
  f = await aidlcFixture();
  picture = PNG;
  const repoPath = `${DIR}/p-${n++}`;
  await createFixture(path.join(SCRATCH, repoPath));
  projectId = Bun.randomUUIDv7();
  await db.insert(aidlcProjects).values({ id: projectId, spaceId: f.spaceId, name: "Shop", repoPath, setupSource: { kind: "empty" }, agentRoles: ["Architect", "Designer"] });
});

const browser: BrowserCheck = async (_dir, entry, to, more) => {
  mkdirSync(to, { recursive: true });
  const shots = [entry, ...(more?.also ?? [])].map((p, i) => path.join(to, `${i ? p.replace(/[^a-z0-9]+/g, "-") : "home"}-desktop-light.png`));
  for (const s of shots) writeFileSync(s, picture);
  return { command: { command: "browser check", exit: 0, ms: 1, tail: "" }, pass: true, shots };
};
const agents = (): Agents => ({
  ...stubAgents(),
  product: (i) => makeProduct({
    ...i, browser, photograph: async (urls, to) => ({ shots: urls.map((url, k) => { writeFileSync(path.join(to, `reference-${k + 1}-desktop.jpg`), "jpg"); return { url, files: [`reference-${k + 1}-desktop.jpg`] }; }), skipped: [] }),
    runner: async (args, cwd) => {
      const system = args[args.indexOf("--append-system-prompt") + 1], role = (Object.keys(PRODUCT_SYSTEM) as ProductRole[]).find((r) => PRODUCT_SYSTEM[r] === system)!;
      const stdout = GOOD[role](cwd, 1) ?? "";
      return { exit: 0, out: stdout, stdout, ms: 1 };
    },
  }),
});
async function drain(runId: string) {
  for (let i = 0; i < 40; i++) if (!(await advanceRun(db, { spaceId: f.spaceId, runId }, { agents })).more) return;
  throw new Error("the run did not settle");
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (r: Response): Promise<any> => r.json();
type Who = keyof typeof f.token;
const get = (at: string, who: Who = "owen") => call("GET", `${f.base}/${at}`, { token: f.token[who] });
const send = (body: object, who: Who = "owen") => call("POST", `${f.base}/runs`, { token: f.token[who], body });
const set = (x: Partial<typeof aidlcProjects.$inferInsert>) => db.update(aidlcProjects).set(x).where(eq(aidlcProjects.id, projectId));
const decide = (id: string, choice: string, version: string, reason = "") => call("POST", `${f.base}/runs/${id}/decisions`, { token: f.token.owen, body: { gate: "g1", choice, reason, version } });
async function close(id: string, who: Who) {
  expect((await call("POST", `${f.base}/runs/${id}/stop`, { token: f.token[who], body: { reason: "Not now." } })).status).toBe(200);
  expect((await call("POST", `${f.base}/runs/${id}/decisions`, { token: f.token[who], body: { gate: "parked", choice: "close", reason: "Not now." } })).status).toBe(200);
}
async function planned() {
  const r = await send(IDEA);
  expect(r.status).toBe(201);
  const { id } = await json(r);
  await drain(id);
  return json(await get(`runs/${id}`));
}

describe("the product planned first", () => {
  it("is asked for, never switched on (PRD 1.53): any project may start one, and the old switch is no setting any more", async () => {
    expect(await json(await get("product"))).toEqual({ from: "idea", why: null, agentsOff: [], plan: null, requests: [] });
    expect((await call("PATCH", `${f.base}/project`, { token: f.token.owen, body: { productPlan: true } })).status).toBe(400);
  });

  it("one idea, one approval: the documents and pictures are read before it, and only the approved ones reach main", async () => {
    const run = await planned();
    expect([run.stage, run.run.product.from, run.run.product.result.requests.length]).toEqual(["g1", "idea", 2]);
    expect(await json(await get("product"))).toMatchObject({ from: null, why: "going", plan: { runId: run.id, number: 1, approved: false }, requests: [] });
    const docs = await json(await get(`runs/${run.id}/product`, "obi"));
    expect(docs).toMatchObject({ version: run.run.baselineVersion, prd: PRD, guide: "# Guide\n", design: "# Design\n" });
    const names: string[] = run.run.product.result.pictures;
    expect(names).toEqual(["low-desktop-light.png", "stock-desktop-light.png"]);
    const shot = await get(`runs/${run.id}/product/pictures/${names[1]}`, "obi");
    expect([shot.status, shot.headers.get("content-type"), shot.headers.get("x-content-type-options")]).toEqual([200, "image/png", "nosniff"]);
    expect(Buffer.from(await shot.arrayBuffer()).equals(PNG)).toBe(true);
    // As the web asks: its path to the API lets no dot through. A plan that keeps the look has no pictures from before.
    expect((await get(`runs/${run.id}/product/pictures/${names[1]!.replace(".png", "")}`, "obi")).status).toBe(200);
    expect((await get(`runs/${run.id}/product/before/stock-desktop-light`, "obi")).status).toBe(404);
    expect((await decide(run.id, "approve", "0".repeat(64))).status).toBe(409);
    expect((await decide(run.id, "approve", run.run.baselineVersion)).status).toBe(200);
    await drain(run.id);
    const done = await json(await get(`runs/${run.id}`));
    expect(done.stage).toBe("merged");
    // Still read from the run after its branch went into main.
    expect((await json(await get(`runs/${run.id}/product`))).prd).toBe(PRD);
    expect((await get(`runs/${run.id}/product/pictures/${names[0]}`)).status).toBe(200);
    // Documents are not the app: the next request is still the first one that builds something.
    expect((await json(await get("project"))).figma.beforePlan).toBe(true);
  });

  it("the approved list is only a suggestion: nothing starts by itself, a person sends each request once, in the order it names", async () => {
    const run = await planned();
    expect((await json(await send({ title: "Stock list", text: "Show every item with its count.", productRequest: "R-1" }))).error.reason.key).toBe("refusal.productRequestGone");
    await decide(run.id, "approve", run.run.baselineVersion);
    await drain(run.id);
    const list = await json(await get("product"));
    expect(list).toMatchObject({ why: "made", plan: { approved: true }, requests: [{ id: "R-1", sent: null, waitsFor: [] }, { id: "R-2", sent: null }] });
    expect(await db.select().from(aidlcRuns)).toHaveLength(1);
    const { title, text } = list.requests[0], sent = await json(await send({ title, text, productRequest: "R-1" }, "rina"));
    expect((await json(await get("product"))).requests[0].sent).toEqual({ runId: sent.id, number: 2, done: false });
    const twice = await json(await send({ title, text, productRequest: "R-1" }));
    expect(twice.error.reason).toEqual({ key: "refusal.productRequestSent", values: { n: 2 } });
    // Stopped, it may still go on; closed, it may be sent again, and then it no longer comes back beside the new one.
    await close(sent.id, "rina");
    expect((await json(await get("product"))).requests[0].sent).toBeNull();
    expect((await send({ title, text, productRequest: "R-1" })).status).toBe(201);
    expect((await json(await call("POST", `${f.base}/runs/${sent.id}/reopen`, { token: f.token.owen, body: { reason: "" } }))).error.reason).toEqual({ key: "refusal.productRequestSent", values: { n: 3 } });
    expect((await json(await send(IDEA))).error.reason).toEqual({ key: "refusal.productMade", values: { n: 1 } });
  });

  it("a rejected plan leaves the project as it was, and another may be made", async () => {
    const run = await planned();
    expect((await json(await send(IDEA))).error.reason.key).toBe("refusal.productGoing");
    expect((await decide(run.id, "reject", run.run.baselineVersion, "Another product.")).status).toBe(200);
    await drain(run.id);
    expect(await json(await get("product"))).toMatchObject({ from: "idea", why: null, plan: null });
  });

  it("a closed plan may be opened again, but not beside a newer one", async () => {
    const first = await json(await send(IDEA)), reopen = () => call("POST", `${f.base}/runs/${first.id}/reopen`, { token: f.token.owen, body: { reason: "" } });
    await close(first.id, "owen");
    expect((await reopen()).status).toBe(200);
    expect((await call("POST", `${f.base}/runs/${first.id}/decisions`, { token: f.token.owen, body: { gate: "parked", choice: "close", reason: "" } })).status).toBe(200);
    expect((await send(IDEA)).status).toBe(201);
    expect((await json(await reopen())).error.reason).toEqual({ key: "refusal.productGoing", values: { n: 2 } });
  });

  it("a closed plan comes back under the rules of a new one: not beside a request that does not know it", async () => {
    const first = await json(await send(IDEA)), reopen = () => call("POST", `${f.base}/runs/${first.id}/reopen`, { token: f.token.owen, body: { reason: "" } });
    await close(first.id, "owen");
    const { product: _, ...plain } = IDEA, other = await json(await send(plain));
    expect((await json(await reopen())).error.reason.key).toBe("refusal.productStarted");
    await close(other.id, "owen");
    expect((await reopen()).status).toBe(200);
  });

  it("a project with code starts from the code; one without can't, and one that is being worked on can't start from an idea", async () => {
    expect((await json(await send({ ...IDEA, product: "code" }))).error.reason.key).toBe("refusal.productNoCode");
    await set({ setupSource: { kind: "folder", path: "D:/work/shop" } });
    expect(await json(await get("product"))).toMatchObject({ from: "code" });
    expect((await json(await send(IDEA))).error.reason.key).toBe("refusal.productFrom");
    await set({ setupSource: { kind: "empty" } });
    expect((await send({ title: IDEA.title, text: IDEA.text })).status).toBe(201);
    expect(await json(await get("product"))).toMatchObject({ from: null, why: "started" });
    expect((await json(await send(IDEA))).error.reason.key).toBe("refusal.productStarted");
  });

  it("brings the two agents that write the guide and the design, whatever the project's switches; one an Admin turned off everywhere keeps it away", async () => {
    await set({ agentRoles: [] });
    expect(await json(await get("product"))).toMatchObject({ from: "idea", agentsOff: [] });
    expect((await planned()).stage).toBe("g1");
    await db.delete(aidlcRuns);
    await db.insert(aidlcPolicy).values({ version: 1, ci: 2, rework: 2, replan: 1, lightMaxFiles: 3, lightMaxLines: 120, slaHours: 24, agentsOff: ["Architect"] });
    expect(await json(await get("product"))).toMatchObject({ from: "idea", agentsOff: ["Architect"] });
    expect((await json(await send(IDEA))).error.reason.key).toBe("refusal.productAgents");
  });

  it("the Planning list holds the plans and Requests the changes, each plan with how far its list is", async () => {
    const run = await planned();
    const list = async (kind: string) => (await json(await call("GET", `/v1/aidlc/requests?tab=all${kind}`, { token: f.token.owen }))).items.map((x: { number: number; plan?: object }) => [x.number, x.plan]);
    expect(await list("&kind=plan")).toEqual([[1, { approved: false, requests: 0, sent: 0, done: 0 }]]);
    await decide(run.id, "approve", run.run.baselineVersion);
    await drain(run.id);
    expect((await send({ title: "Stock list", text: "Show every item with its count.", productRequest: "R-1" })).status).toBe(201);
    expect(await list("&kind=plan")).toEqual([[1, { approved: true, requests: 2, sent: 1, done: 0 }]]);
    expect(await list("&kind=change")).toEqual([[2, undefined]]);
    expect((await list("")).map((x: unknown[]) => x[0]).sort()).toEqual([1, 2]);
  });

  it("guards: a plan is read with the project's own rights, by the names it gives, and never as anything but a picture", async () => {
    picture = Buffer.from("<html><script>alert(1)</script></html>");
    const run = await planned();
    expect((await get(`runs/${run.id}/product/pictures/stock-desktop-light.png`)).status).toBe(404);
    for (const name of ["..%2F..%2Fproduct.json", "%2e%2e%2fproduct.json", "stock.html"]) expect((await get(`runs/${run.id}/product/pictures/${name}`)).status, name).toBe(404);
    expect((await get("product", "mira")).status).toBe(403);
    expect((await call("GET", `/v1/spaces/${f.otherSpaceId}/aidlc/runs/${run.id}/product`, { token: f.superadmin })).status).toBe(404);
    const plain = await json(await call("POST", `${f.base}/runs`, { token: f.token.owen, body: { title: "Fix a typo", text: "The greeting label has a typo in it." } }));
    expect((await get(`runs/${plain.id}/product`)).status).toBe(404);
    expect((await send({ ...IDEA, productRequest: "R-1" })).status).toBe(400);
  });
});
