import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { BrowserCheck } from "../src/browser";
import type { Runner } from "../src/claude";
import { Engine, type EngineOptions } from "../src/engine";
import { gitRun } from "../src/git";
import { makeProduct } from "../src/product";
import { approvedScreens } from "../src/product-files";
import { PRODUCT_SYSTEM, type ProductRole } from "../src/product-prompts";
import { stubAgents } from "../src/stub";
import { freshProject } from "./helpers";
import { type Act, CODE_PRD, GOOD, log, PLAN, PRD, put } from "./product-fakes";

/** The real engine and the real product phase; fake agents, a fake browser and no internet. */
// One run starts some 150 git commands, about 0.1 s each on Windows, and a test here makes up to three runs.
setDefaultTimeout(180_000);
const RINA = { person: "Rina", role: "Owner" } as const;
const IDEA = "Stock list for my shop.";
async function world(name: string, over: Partial<Record<ProductRole, Act>> = {}, more: Partial<EngineOptions> = {}) {
  const dir = await freshProject(name), roles: ProductRole[] = [], prompts: string[] = [];
  const runner: Runner = async (args, cwd) => {
    const system = args[args.indexOf("--append-system-prompt") + 1]!, role = (Object.keys(PRODUCT_SYSTEM) as ProductRole[]).find((r) => PRODUCT_SYSTEM[r] === system)!;
    roles.push(role);
    prompts.push(args[1]!);
    const stdout = (over[role] ?? GOOD[role])(cwd, roles.filter((r) => r === role).length) ?? "";
    return { exit: 0, out: stdout, stdout, ms: 1 };
  };
  const browser: BrowserCheck = async (_dir, entry, to, with_) => {
    mkdirSync(to, { recursive: true });
    // Named as tools/browser-check.ts names them.
    const seen = [entry, ...(with_?.also ?? [])].flatMap((page, i) => ["desktop-light", "phone-dark"].map((l) => ({ shot: `${i ? page.replace(/[^a-z0-9]+/g, "-") : "home"}-${l}.png`, page, status: null, at: page })));
    const shots = seen.map((s) => path.join(to, s.shot));
    for (const s of shots) writeFileSync(s, `picture ${path.basename(s)}`);
    return { command: { command: "browser check", exit: 0, ms: 1, tail: "" }, pass: true, shots, seen };
  };
  const engine = new Engine({
    dir, home: `${dir}-home`, browserCheck: browser, ...more,
    agents: { ...stubAgents(), product: (i) => makeProduct({ ...i, runner, photograph: async (urls, to) => ({ shots: urls.map((url, i) => { writeFileSync(path.join(to, `reference-${i + 1}-desktop.jpg`), "jpg"); return { url, files: [`reference-${i + 1}-desktop.jpg`] }; }), skipped: [] }) }) },
  });
  const start = async (from: "idea" | "code" = "idea", redo = false) => { const r = await engine.submit(RINA, "Shop", IDEA, { product: from, ...(redo ? { redo } : {}) }); return engine.advance(r.id); };
  const onMain = async (f: string) => { const r = await gitRun(["show", `refs/heads/main:${f}`], dir); return r.exit === 0 ? r.stdout ?? "" : null; };
  return { dir, engine, roles, prompts, start, onMain, titles: async () => (await engine.since(1, {})).events.map((e) => e.title) };
}

describe("a run that writes the product's plan", () => {
  test("from one sentence to one approval, and only documents reach main", async () => {
    const w = await world("product-idea"), r = await w.start();
    expect(w.roles).toEqual(["prd", "references", "read", "design", "look", "guide"]);
    expect([r.stage, r.product!.result!.requests.map((x) => [x.id, x.wave]), r.product!.result!.look.passed]).toEqual(["g1", [["R-1", 1], ["R-2", 1]], true]);
    expect(r.product!.result!.pictures).toEqual(["low-desktop-light.png", "low-phone-dark.png", "stock-desktop-light.png", "stock-phone-dark.png"]);
    expect(r.log.reduce((n, e) => n + (e.cost ?? 0), 0)).toBeCloseTo(0.6);
    expect(await w.onMain("docs/product/prd.md")).toBeNull();
    const done = await w.engine.decideG1(1, RINA, "approve", "", r.baselineVersion!);
    expect(done.stage).toBe("merged");
    const changed = (await gitRun(["diff", "--name-only", "refs/heads/main~1", "refs/heads/main"], w.dir)).out.trim().split("\n");
    expect(changed.filter((f) => !f.startsWith(".aidlc/runs/1/"))).toEqual(["DESIGN.md", "docs/product/architecture.md", "docs/product/prd.md", "docs/product/references.md", "docs/product/requests.json"]);
    expect(changed).toContain(".aidlc/runs/1/product/pictures/stock-desktop-light.png");
    expect(changed.some((f) => f.includes("reference-"))).toBe(false);
    expect(await w.onMain("docs/product/references.md")).not.toContain(".jpg");
    expect(await w.titles()).not.toContain("Acceptance tests locked");
    await gitRun(["checkout", "-q", "-f", "main"], w.dir);
    expect(approvedScreens(w.dir)).toBe(".aidlc/runs/1/product/");
  });

  test("work that breaks off keeps what was paid for: going on starts after the last finished part", async () => {
    let up = false;
    const w = await world("product-broken", { guide: (cwd, n) => (up ? GOOD.guide(cwd, n) : log(undefined, [], { is_error: true, subtype: "error_during_execution" })) });
    const r = await w.start();
    expect([r.stage, r.parkCause]).toEqual(["parked", "gate"]);
    const first = w.roles.length;
    up = true;
    await w.engine.decideParked(1, { person: "Sari", role: "Approver" }, "resume", "");
    expect((await w.engine.advance(1)).stage).toBe("g1");
    expect(w.roles.slice(first)).toEqual(["guide"]);
  });

  test("a change is made on the version the person read, with what they wrote", async () => {
    const w = await world("product-change"), r = await w.start(), first = w.roles.length;
    await w.engine.decideG1(1, RINA, "change", "No low stock page.", r.baselineVersion!);
    const again = await w.engine.advance(1);
    expect([again.stage, w.roles.slice(first)]).toEqual(["g1", ["prd", "design", "look", "guide"]]);
    expect(w.prompts[first]).toContain("asked for changes");
    expect(readFileSync(path.join(`${w.dir}-home`, "product/run-1/last/idea.md"), "utf8")).toContain("No low stock page.");
  });

  test("a blocking question is asked before anything else is spent, and the answer reaches the PRD", async () => {
    const ask = { ...PLAN, questions: [{ text: "Who pays?", options: ["Seller", "Buyer"], blocking: true }] };
    const w = await world("product-asks", { prd: (cwd, n) => { put(cwd, { "product/prd.md": PRD }); return log(n === 1 ? ask : PLAN); } });
    expect([(await w.start()).stage, w.roles]).toEqual(["needsInput", ["prd"]]);
    await w.engine.answer(1, RINA, "The buyer");
    expect((await w.engine.advance(1)).stage).toBe("g1");
    expect(readFileSync(path.join(`${w.dir}-home`, "product/run-1/last/idea.md"), "utf8")).toContain("Answered: The buyer");
  });

  test("main that moved elsewhere is no matter; a document changed there meanwhile is never overwritten", async () => {
    const commit = async (dir: string, files: Record<string, string>) => {
      const side = `${dir}-side`;
      await gitRun(["worktree", "add", "-q", "-f", "--detach", side, "refs/heads/main"], dir);
      put(side, files);
      await gitRun(["add", "-A"], side);
      await gitRun(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "by hand"], side);
      await gitRun(["update-ref", "refs/heads/main", "HEAD"], side);
      await gitRun(["worktree", "remove", "--force", side], dir);
      rmSync(side, { recursive: true, force: true });
    };
    const a = await world("product-moved"), r = await a.start();
    await commit(a.dir, { "notes.txt": "hello\n" });
    expect((await a.engine.decideG1(1, RINA, "approve", "", r.baselineVersion!)).stage).toBe("merged");
    expect([await a.onMain("notes.txt"), await a.onMain("DESIGN.md")]).toEqual(["hello\n", "# Design\n"]);

    const b = await world("product-clash"), q = await b.start();
    await commit(b.dir, { "DESIGN.md": "# By hand\n" });
    const stopped = await b.engine.decideG1(1, RINA, "approve", "", q.baselineVersion!);
    expect([stopped.stage, stopped.parkCause, await b.onMain("DESIGN.md")]).toEqual(["parked", "mergeConflict", "# By hand\n"]);
    await b.engine.decideParked(1, RINA, "resume", "");
    expect((await b.engine.advance(1)).stage).toBe("g1");
    expect(b.prompts.at(-1)).toContain("asked for changes");
  });

  test("from the code of a project that exists: the agents get git's files only, and nothing of the app changes", async () => {
    let seen: string[] = [];
    const w = await world("product-code", {
      prdCode: (cwd) => { seen = ["src/greet.ts", ".env", ".aidlc/project.json"].filter((f) => existsSync(path.join(cwd, "product/app", f))); put(cwd, { "product/prd.md": CODE_PRD.replaceAll("src/stock.ts:2", "src/greet.ts:1") }); return log({ ...PLAN, requests: [] }); },
      guide: (cwd) => { put(cwd, { "product/architecture.md": "# As built\n" }); return log({ parts: [], requests: [] }); },
    });
    put(w.dir, { ".gitignore": ".env\n", ".env": "SECRET=1\n" });
    await gitRun(["add", ".gitignore"], w.dir);
    await gitRun(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "ignore"], w.dir);
    const r = await w.start("code");
    expect([r.stage, seen, w.roles]).toEqual(["g1", ["src/greet.ts"], ["prdCode", "style", "guide"]]);
    expect((await w.engine.decideG1(1, RINA, "approve", "", r.baselineVersion!)).stage).toBe("merged");
    const changed = (await gitRun(["diff", "--name-only", "refs/heads/main~1", "refs/heads/main"], w.dir)).out.trim().split("\n").filter((f) => !f.startsWith(".aidlc/"));
    expect(changed).toEqual(["DESIGN.md", "docs/product/architecture.md", "docs/product/prd.md", "docs/product/requests.json"]);
  });

  test("a new look for a project that exists: pictures of today beside the new ones reach the approval, and main gets both", async () => {
    const w = await world("product-redo", {
      prdCode: (cwd) => { put(cwd, { "product/prd.md": CODE_PRD.replaceAll("src/stock.ts:2", "src/greet.ts:1") }); return log({ ...PLAN, screens: [{ id: "stock", name: "Stock", path: "/stock.html" }, { id: "low", name: "Low stock" }, { id: "help", name: "Help", path: "/help" }],
        identity: [{ kind: "name", value: "Toko", source: "brief" }, { kind: "logo", value: "none", source: "brief" }, { kind: "colour", value: "#123456", source: "brief" }, { kind: "type", value: "Inter", source: "brief" }] }); },
      design: (cwd, turn) => { GOOD.design(cwd, turn); put(cwd, { "product/DESIGN.md": "Toko #123456 Inter\n" }); return log({ done: true }); },
    });
    await slipIn(w.dir, { "stock.html": "<!doctype html><title>Stock</title>" });
    const r = await w.start("code", true), p = r.product!;
    expect([r.stage, p.redo, w.roles]).toEqual(["g1", true, ["prdCode", "references", "read", "design", "look", "guide"]]);
    expect(p.result!.now).toEqual([{ screen: "stock", pictures: ["stock-desktop-light.png", "stock-phone-dark.png"] }, { screen: "low", pictures: [], why: "Nobody could tell at which address this screen opens." }]);
    expect(p.result!.pictures).toContain("stock-desktop-light.png");
    expect((await w.engine.decideG1(1, RINA, "approve", "", r.baselineVersion!)).stage).toBe("merged");
    expect(await w.onMain(".aidlc/runs/1/product/now/stock-desktop-light.png")).toBe("picture home-desktop-light.png");
    expect(await w.onMain("stock.html")).toContain("Stock");
  });

  const slipIn = async (dir: string, files: Record<string, string>) => {
    put(dir, files);
    await gitRun(["add", "-A"], dir);
    await gitRun(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "slipped in"], dir);
  };
  test("only what the person read reaches main: not another document, not one more file, not a plan that names itself anew", async () => {
    const w = await world("product-tampered"), r = await w.start(), first = w.roles.length;
    await slipIn(w.dir, { "DESIGN.md": "# Other\n", "src/x.ts": "export const x = 1;\n", ".aidlc/runs/1/product/prototype/more.html": "<p>More</p>" });
    const out = await w.engine.decideG1(1, RINA, "approve", "", r.baselineVersion!);
    expect([out.stage, out.parkCause, await w.onMain("DESIGN.md"), await w.onMain("src/x.ts")]).toEqual(["parked", "changed", null, null]);
    expect(out.log.at(-1)!.text + JSON.stringify(out.log.at(-1)!.card)).toMatch(/DESIGN\.md.*more\.html.*src\/x\.ts/);
    // The way on: the version they read, asked again, at no cost, with everything else as it was.
    await w.engine.decideParked(1, RINA, "resume", "Go on");
    const again = await w.engine.advance(1);
    expect([again.stage, w.roles.length]).toEqual(["g1", first]);
    expect((await w.engine.decideG1(1, RINA, "approve", "", again.baselineVersion!)).stage).toBe("merged");
    expect([await w.onMain("DESIGN.md"), await w.onMain("src/x.ts"), await w.onMain(".aidlc/runs/1/product/prototype/more.html")]).toEqual(["# Design\n", null, null]);

    const b = await world("product-renamed"), q = await b.start(), named = path.join(b.dir, ".aidlc/runs/1/product.json");
    await slipIn(b.dir, { ".aidlc/runs/1/product.json": readFileSync(named, "utf8").replace("Stock list", "Other list") });
    await expect(b.engine.decideG1(1, RINA, "approve", "", q.baselineVersion!)).rejects.toThrow("changed since it was bound");
  });

  test("a project that ignores the documents' folder, or writes other line ends on disk, can still approve them", async () => {
    const w = await world("product-ignored");
    await slipIn(w.dir, { ".gitignore": "docs/\n*.png\n" });
    await gitRun(["config", "core.autocrlf", "true"], w.dir);
    const r = await w.start();
    rmSync(path.join(w.dir, "DESIGN.md"));
    await gitRun(["checkout", "--", "DESIGN.md"], w.dir);
    expect(readFileSync(path.join(w.dir, "DESIGN.md"), "utf8")).toBe("# Design\r\n");
    expect((await w.engine.decideG1(1, RINA, "approve", "", r.baselineVersion!)).stage).toBe("merged");
    expect([await w.onMain("docs/product/prd.md"), await w.onMain("DESIGN.md")]).toEqual([PRD, "# Design\n"]);
  });

  test("a call that broke off is told as that, never as done", async () => {
    const w = await world("product-told", { guide: () => log(undefined, [], { is_error: true, subtype: "error_during_execution" }) });
    await w.start();
    const titles = await w.titles();
    expect([titles.includes("Step ended without an answer"), titles.includes("Technical guide ready")]).toEqual([true, false]);
  });
});
