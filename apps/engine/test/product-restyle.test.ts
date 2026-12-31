import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { ProductPlan, Restyle } from "@starterkit/shared/aidlc/product";
import type { BrowserCheck } from "../src/browser";
import type { Runner } from "../src/claude";
import { Engine } from "../src/engine";
import { gitRun } from "../src/git";
import { makeProduct, withIdentity, type ProductJob } from "../src/product";
import { PRODUCT_SYSTEM, type ProductRole } from "../src/product-prompts";
import { takeScreens } from "../src/screens-now";
import { stubAgents } from "../src/stub";
import { freshProject, SCRATCH } from "./helpers";
import { type Act, CODE_PRD, GOOD, log, PLAN, put } from "./product-fakes";

/** A new look for an app that exists (PRD 19.8): fake agents, a fake browser, no internet. */
setDefaultTimeout(60_000);
const ROOT = path.join(SCRATCH, "product-restyle"), WISH = "Tolong rombak tampilannya, biar modern.";
let n = 0;
const out = () => path.join(ROOT, `out-${n++}`);
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

const APP = { "src/stock.ts": "one\ntwo\n", "src/app.css": ":root { --brand: #C2410C; }\nbody { font-family: Inter; }\n", "index.html": "<h1>Toko Rina</h1>\n", "logo.svg": "<svg/>\n" };
const IDENTITY: Restyle["identity"] = [{ part: "name", value: "Toko Rina", source: "file index.html:1" }, { part: "logo", value: "The mark", source: "file logo.svg" }, { part: "colour", value: "#C2410C", source: "file src/app.css:1" }, { part: "font", value: "Inter", source: "file src/app.css:2" }];
const LOOK: Restyle = { asked: "rombak tampilannya", identity: IDENTITY, decide: [{ what: "remove", text: "The print button", why: "Nobody can find it." }] };
const screens = [{ id: "stock", name: "Stock", page: "index.html" }, { id: "low", name: "Low stock", page: "" }];
const planned = (over: object = {}): Act => (cwd) => { put(cwd, { "product/prd.md": CODE_PRD }); return log({ ...PLAN, screens, restyle: LOOK, ...over }); };
const KEEP = { restyle: { asked: "", identity: [], decide: [] }, requests: [] };
const asBuilt: Act = (cwd) => { put(cwd, { "product/architecture.md": "# As built\n" }); return log({ parts: [], requests: [] }); };

const fakes = (over: Partial<Record<ProductRole, Act>>) => {
  const seen: { role: ProductRole; prompt: string; has: (f: string) => boolean }[] = [];
  const runner: Runner = async (args, cwd) => {
    const system = args[args.indexOf("--append-system-prompt") + 1]!, role = (Object.keys(PRODUCT_SYSTEM) as ProductRole[]).find((r) => PRODUCT_SYSTEM[r] === system)!;
    const there = new Set(["product/before/stock-desktop-light.png", "product/prototype/brand/logo.svg", "product/DESIGN.md", "product/prototype/stock.html"].filter((f) => existsSync(path.join(cwd, f))));
    seen.push({ role, prompt: args[1]!, has: (f) => there.has(f) });
    const stdout = (over[role] ?? GOOD[role])(cwd, seen.filter((s) => s.role === role).length) ?? "";
    return { exit: 0, out: stdout, stdout, ms: 1 };
  };
  const photograph: ProductJob["photograph"] = async (urls, to) => ({ shots: urls.map((url, i) => { writeFileSync(path.join(to, `r${i}.jpg`), "jpg"); return { url, files: [`r${i}.jpg`] }; }), skipped: [] });
  return { seen, runner, photograph, roles: () => seen.map((s) => s.role) };
};
const browser: BrowserCheck = async (_dir, entry, to, more) => {
  mkdirSync(to, { recursive: true });
  const names = more?.only ? more.screens!.map((s, i) => `screen-${i + 1}-${s.name}`) : [entry, ...(more?.also ?? [])].map((p, i) => (i ? p.replace(/[^a-z0-9]+/g, "-") : "home"));
  const shots = names.flatMap((x) => ["desktop-light", "phone-dark"].map((l) => path.join(to, `${x}-${l}.png`)));
  for (const s of shots) writeFileSync(s, `${more?.only ? "now" : "new"} ${path.basename(s)}`);
  return { command: { command: "browser check", exit: 0, ms: 1, tail: "" }, pass: true, shots };
};
function world(over: Partial<Record<ProductRole, Act>> = {}, more: Partial<ProductJob> = {}) {
  const f = fakes(over), outDir = out(), code = path.join(ROOT, `app-${n++}`);
  put(code, APP);
  const screensNow: ProductJob["screensNow"] = (all, to) => takeScreens(all, to, (list, raw) => browser(code, "index.html", raw, { screens: list, only: true }));
  return { ...f, outDir, read: (x: string) => readFileSync(path.join(outDir, x), "utf8"), has: (x: string) => existsSync(path.join(outDir, x)), go: () => makeProduct({ runner: f.runner, photograph: f.photograph, browser, screensNow, idea: `Shop\n\n${WISH}`, outDir, code, ...more }) };
}

describe("a plan from code decides how the app will look", () => {
  test("a wish for a new look goes the way of a new product: references, pages, QA, one list; what is now lies beside it", async () => {
    const w = world({ prdCode: planned() }), r = await w.go();
    expect(r).toMatchObject({ ok: true, state: "ready", unseen: [{ screen: "low", why: "it has no address of its own to open" }] });
    expect(w.roles()).toEqual(["prdCode", "references", "read", "design", "look", "guide"]);
    const design = w.seen.find((s) => s.role === "design")!, look = w.seen.find((s) => s.role === "look")!;
    expect([design.has("product/before/stock-desktop-light.png"), design.has("product/prototype/brand/logo.svg"), design.has("product/DESIGN.md")]).toEqual([true, true, false]);
    expect(design.prompt).toContain("no function goes and none is added");
    expect(design.prompt).toContain('"brand/logo.svg"');
    expect(design.prompt).toContain("(none of low: read its code)");
    expect(look.prompt).toContain("product/before/");
    expect(w.has("app")).toBe(false);
    expect(JSON.parse(w.read("requests.json")).map((x: { wave: number }) => x.wave)).toEqual([1, 1]);
  });
  test("two logos of one name stay two, one the person sent is used, and one drawn in code is named to the Designer; the search never hears the app's name", async () => {
    const attachments = out(), code = path.join(ROOT, `app-${n++}`), logo = (source: string) => ({ part: "logo" as const, value: "The mark", source: `file ${source}` });
    put(attachments, { "baru.svg": "<svg id='new'/>" });
    put(code, { ...APP, "light/mark.svg": "<svg id='light'/>", "dark/mark.svg": "<svg id='dark'/>", "src/Logo.tsx": "export const Logo = () => <svg><path d='M0 0'/></svg>;\n" });
    const identity = [...IDENTITY.filter((i) => i.part !== "logo"), ...["attachments/baru.svg", "light/mark.svg", "dark/mark.svg", "src/Logo.tsx:1"].map(logo)];
    const w = world({ prdCode: planned({ kind: "Stock list of Toko Rina for small shops", restyle: { ...LOOK, identity } }) }, { code, attachments });
    expect(await w.go()).toMatchObject({ ok: true });
    expect(["baru", "mark", "dark-mark"].map((f) => w.read(`prototype/brand/${f}.svg`))).toEqual(["<svg id='new'/>", "<svg id='light'/>", "<svg id='dark'/>"]);
    const design = w.seen.find((s) => s.role === "design")!.prompt, search = w.seen.find((s) => s.role === "references")!.prompt;
    for (const said of ['"brand/baru.svg"', '"brand/mark.svg"', '"brand/dark-mark.svg"', "drawn in the code of product/app/src/Logo.tsx"]) expect(design).toContain(said);
    expect([search.includes("Stock list of for small shops"), /rina/i.test(search)]).toEqual([true, false]);
  });
  test("a logo that is nowhere, or a colour given by a name of the code, goes back", async () => {
    const wrong = IDENTITY.map((i) => (i.part === "logo" ? { ...i, source: "file attachments/gone.svg" } : i.part === "colour" ? { ...i, value: "--brand" } : i));
    const w = world({ prdCode: (cwd, turn) => planned(turn === 1 ? { restyle: { ...LOOK, identity: wrong } } : {})(cwd, turn) });
    expect(await w.go()).toMatchObject({ ok: true });
    for (const said of ["the project has no file attachments/gone.svg", "a colour is one value"]) expect(w.seen[1]!.prompt).toContain(said);
  });
  test("without such a wish nothing is searched or drawn, and a wish nobody wrote is refused", async () => {
    const keep = world({ prdCode: planned(KEEP), guide: asBuilt });
    expect(await keep.go()).toMatchObject({ ok: true, look: { rounds: 0 } });
    expect(keep.roles()).toEqual(["prdCode", "style", "guide"]);
    const made = world({ prdCode: planned({ restyle: { ...LOOK, asked: "make it blue" } }) }), r = await made.go();
    expect(r).toMatchObject({ ok: false, reason: "prd" });
    expect(made.seen[1]!.prompt).toContain("not in the person's own words");
    expect(made.roles()).toEqual(["prdCode", "prdCode"]);
  });
  test("the identity is written by the program: what the Designer did to it does not count, in any round", async () => {
    const low = (cwd: string, turn: number) => (turn === 1 ? log({ ...JSON.parse(GOOD.look(cwd, 1)!.split("\n").at(-1)!).structured_output, scores: JSON.parse(GOOD.look(cwd, 1)!.split("\n").at(-1)!).structured_output.scores.map((s: { aspect: string }) => (s.aspect === "type" ? { ...s, score: 2 } : s)), findings: [{ screen: "stock", aspect: "type", picture: "x.png", what: "Small.", fix: "Larger." }] }) : GOOD.look(cwd, turn));
    const w = world({ prdCode: planned(), look: low, fix: (cwd) => { put(cwd, { "product/DESIGN.md": "# Design\n\n## Identity, never changed\n\n- colour: #0000FF (brief)\n\n## Type\n\nLarge.\n" }); return log({ left: [] }); } });
    expect(await w.go()).toMatchObject({ ok: true });
    const text = w.read("DESIGN.md");
    expect(w.seen.find((s) => s.role === "fix")!.prompt).toContain("stays");
    // The fixed version is the one handed over; the invented blue is gone and the app's own colour is back.
    expect([text.includes("Large."), text.includes("- colour: #C2410C (file src/app.css:1)"), text.includes("#0000FF"), text.split("## Identity").length]).toEqual([true, true, false, 2]);
  });
  test("a part of the identity the code does not show is asked before anything is spent on the look", async () => {
    const asks = planned({ restyle: { ...LOOK, identity: IDENTITY.filter((i) => i.part !== "logo") }, questions: [{ about: "logo", text: "Which logo?", options: ["It has none", "I'll send one"], blocking: true }] });
    const w = world({ prdCode: asks });
    expect(await w.go()).toMatchObject({ ok: true, state: "asks", plan: { questions: [{ about: "logo" }] } });
    expect(w.roles()).toEqual(["prdCode"]);
  });
  test("a request that takes a function away goes back; the person's own word lets it through", async () => {
    const removes = (cwd: string, more: string) => { put(cwd, { "product/prd.md": CODE_PRD.replace("## G.", `${more}## G.`) }); return log({ ...PLAN, screens, restyle: LOOK, requests: PLAN.requests.map((r, i) => (i ? { ...r, removes: ["E-2"] } : r)) }); };
    const no = world({ prdCode: (cwd) => removes(cwd, "") });
    expect(await no.go()).toMatchObject({ ok: false, reason: "prd" });
    expect(no.seen[1]!.prompt).toContain("R-2 removes E-2");
    const yes = world({ prdCode: (cwd) => removes(cwd, "- E-2 goes. (Q&A §1)\n") }, { answers: [{ question: "Low stock?", answer: "It may go." }] });
    expect(await yes.go()).toMatchObject({ ok: true });
  });
  test("a person who then keeps the look gets it back as it is; one who asks for a new one later gets it", async () => {
    const first = world({ prdCode: planned() }); await first.go();
    const change = (answer: string) => [{ question: "What should change?", answer }];
    const back = world({ prdCode: planned(KEEP), guide: asBuilt }, { before: first.outDir, answers: change("Keep the look.") });
    expect(await back.go()).toMatchObject({ ok: true, references: [] });
    expect([back.roles(), back.has("prototype"), back.has("before"), back.has("references.md"), back.read("DESIGN.md")]).toEqual([["prdCode", "style", "guide"], false, false, false, "# As it is\n"]);
    expect(back.seen[1]!.prompt).not.toContain("asked for changes");
    const kept = world({ prdCode: planned(KEEP), guide: asBuilt }); await kept.go();
    const later = world({ prdCode: planned({ restyle: { ...LOOK, asked: "ganti desainnya" } }) }, { before: kept.outDir, answers: change("Tolong ganti desainnya.") });
    expect(await later.go()).toMatchObject({ ok: true, look: { passed: true } });
    expect(later.seen.find((s) => s.role === "design")!.prompt).not.toContain("asked for changes");
  });
  test("work that breaks off keeps the pictures of how it was", async () => {
    const keep = out();
    await world({ prdCode: planned(), guide: () => log(null, [], { is_error: true }) }, { keep }).go();
    const w = world({ prdCode: planned() }, { keep });
    expect(await w.go()).toMatchObject({ ok: true, unseen: [{ screen: "low" }] });
    expect([w.roles(), w.has("before/stock-desktop-light.png")]).toEqual([["guide"], true]);
  });
});

test("the identity stands under the title, once, whatever was there", () => {
  const one = withIdentity("# Design\r\n\r\nA line.\r\n\r\n## Colours\r\n\r\nRed.\r\n", IDENTITY.slice(0, 1));
  expect(one).toMatch(/^# Design\n\n## Identity, never changed\n[\s\S]*- name: Toko Rina \(file index\.html:1\)\n\nA line\.\n\n## Colours\n\nRed\.\n$/);
  expect(withIdentity("No title.\n", IDENTITY).startsWith("## Identity, never changed")).toBe(true);
});

describe("the screens as they are now", () => {
  const two: ProductPlan["screens"] = [{ id: "a", name: "A", page: "/a" }, { id: "b", name: "B", page: "/b" }];
  const shot = (files: Record<string, string>, more = {}) => async (_: unknown, to: string) => { put(to, files); return { command: { command: "x", exit: 0, ms: 1, tail: "" }, pass: true, shots: Object.keys(files).map((f) => path.join(to, f)), ...more }; };
  test("get the names of the new ones, and one that shows the same as another is no picture of it", async () => {
    const to = out(), r = await takeScreens(two, to, shot({ "screen-1-a-desktop-light.png": "x", "screen-1-a-phone-dark.png": "y", "screen-2-b-desktop-light.png": "x" }));
    expect(r.pictures).toEqual(["a-desktop-light.png", "a-phone-dark.png"]);
    expect(r.unseen).toEqual([{ screen: "b", why: expect.stringContaining('exactly like "A"') }]);
    expect(existsSync(`${to}-raw`)).toBe(false);
  });
  test("are named with why when they could not be opened, one or all", async () => {
    expect((await takeScreens(two, out(), shot({ "screen-1-a-desktop-light.png": "x" }, { unseen: [{ screen: 1, why: "the app answered 404 for /b" }] }))).unseen).toEqual([{ screen: "b", why: "the app answered 404 for /b" }]);
    expect((await takeScreens(two, out(), async () => "the app does not start")).unseen.map((u) => u.why)).toEqual(["the app does not start", "the app does not start"]);
    expect((await takeScreens(two, out(), async () => { throw new Error("no browser"); })).unseen).toHaveLength(2);
  });
});

test("in a run: one approval holds the new pages, the pictures from before, and what a person decides; all of it is bound to it", async () => {
  const dir = await freshProject("restyle-run");
  put(dir, APP);
  await gitRun(["add", "-A"], dir);
  await gitRun(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "the app"], dir);
  const f = fakes({ prdCode: planned() }), engine = new Engine({ dir, home: `${dir}-home`, browserCheck: browser, agents: { ...stubAgents(), product: (i) => makeProduct({ ...i, runner: f.runner, photograph: f.photograph }) } });
  const RINA = { person: "Rina", role: "Owner" } as const, sent = await engine.submit(RINA, "Shop", WISH, { product: "code" }), r = await engine.advance(sent.id);
  expect(r.stage).toBe("g1");
  expect(r.product!.result!.restyle).toEqual({ ...LOOK, before: ["stock-desktop-light.png", "stock-phone-dark.png"], unseen: [{ screen: "low", why: "it has no address of its own to open" }] });
  expect(r.product!.result!.pictures).toContain("stock-desktop-light.png");
  const at = path.join(dir, ".aidlc/runs/1/product.json");
  expect(Object.keys(JSON.parse(readFileSync(at, "utf8")).documents)).toContain(".aidlc/runs/1/product/before/stock-desktop-light.png");
  expect((await engine.decideG1(1, RINA, "approve", "", r.baselineVersion!)).stage).toBe("merged");
  const show = async (x: string) => (await gitRun(["show", `refs/heads/main:${x}`], dir)).stdout;
  expect(await show(".aidlc/runs/1/product/before/stock-desktop-light.png")).toBe("now screen-1-stock-desktop-light.png");
  expect(await show("DESIGN.md")).toContain("- name: Toko Rina (file index.html:1)");
  expect(await show("index.html")).toBe(APP["index.html"]);
});
