import { afterAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { LOOK_ROUNDS, newRun } from "@starterkit/shared/aidlc/run";
import type { BrowserCheck } from "../src/browser";
import type { Runner } from "../src/claude";
import { ideaFile, makeProduct, referencesOf, type ProductJob } from "../src/product";
import { PRODUCT_SYSTEM, type ProductRole } from "../src/product-prompts";
import { PRODUCT_DOCS, taskPrompt } from "../src/prompts";
import { readToolLog } from "../src/figma-log";
import { SCRATCH } from "./helpers";

/** Fake agents and a fake browser only: nothing here starts the CLI, a browser or a connection. */
const ROOT = path.join(SCRATCH, "product");
let n = 0;
const out = () => path.join(ROOT, `out-${n++}`);
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

const PRD = `# Shop
## A. Product
A stock list for a small shop. (brief)
## B. Target users
- **Owner**: looks up what is left. (brief)
## C. Problem and motivation
Counting by hand is slow. (brief)
## D. Goals
- How success is measured. (unspecified)
## E. In the first version
- **E-1 Stock list**: every item with its count. (brief)
- **E-2 Low stock**: what runs out is marked. (brief)
## F. Not in the first version
- Selling online. (brief)
## G. Constraints
- Which rules it must follow. (unspecified)
## H. User journeys
The owner looks up an item.
\`\`\`mermaid
flowchart LR
  a --> b
\`\`\`
## I. Open questions
- How is success measured?
`;
const PLAN = {
  kind: "A stock list for small shops", screens: [{ id: "stock", name: "Stock" }, { id: "low", name: "Low stock" }],
  requests: [{ id: "R-1", title: "Stock list", text: "Show it.", covers: ["E-1"], needs: [] }, { id: "R-2", title: "Low stock", text: "Mark it.", covers: ["E-2"], needs: [] }],
  questions: [{ text: "How is success measured?", options: ["Time", "Errors"], blocking: false }],
};
const FINDING = { screen: "stock", rule: "M-01", picture: "stock.png", what: "Grey on grey.", fix: "Darker text." };
type Use = { name: string; input: Record<string, unknown>; error?: boolean };
const log = (structured: unknown, uses: Use[] = [], end: Record<string, unknown> = {}) => [
  { type: "system", subtype: "init" },
  ...uses.flatMap((u, i) => [
    { type: "assistant", message: { content: [{ type: "tool_use", id: `t${i}`, name: u.name, input: u.input }] } },
    { type: "user", message: { content: [{ type: "tool_result", tool_use_id: `t${i}`, is_error: u.error === true, content: "page" }] } },
  ]),
  { type: "result", subtype: "success", is_error: false, total_cost_usd: 0.1, duration_ms: 10, structured_output: structured, ...end },
].map((l) => JSON.stringify(l)).join("\n");

interface Seen { role: ProductRole; args: string[]; cwd: string; files: string[]; prompt: string }
type Act = (cwd: string, turn: number) => string | void;
const put = (cwd: string, files: Record<string, string>) => { for (const [f, t] of Object.entries(files)) { mkdirSync(path.dirname(path.join(cwd, f)), { recursive: true }); writeFileSync(path.join(cwd, f), t); } };
const GOOD: Record<ProductRole, Act> = {
  prd: (cwd) => { put(cwd, { "product/product-prd.md": PRD }); return log(PLAN); },
  guide: (cwd) => { put(cwd, { "product/technical-guide.md": "# Guide\n" }); return log({ parts: ["stock", "marks"], requests: [{ id: "R-1", touches: ["stock"], needs: [] }, { id: "R-2", touches: ["marks"], needs: [] }] }); },
  references: () => log({ references: [{ url: "https://example.com/a", title: "A", take: "Counts first." }] }, [{ name: "WebFetch", input: { url: "https://example.com/a" } }]),
  design: (cwd) => { put(cwd, { "product/design.md": "# Design\n", "product/prototype/stock.html": "<h1>Stock</h1>", "product/prototype/low.html": "<h1>Low</h1>", "product/prototype/style.css": "h1{}" }); return log({ done: true }); },
  fix: (cwd, turn) => { put(cwd, { "product/prototype/style.css": `h1{order:${turn}}` }); return log({ left: [] }); },
  look: () => log({ findings: [], notSeen: [] }),
};
function world(over: Partial<Record<ProductRole, Act>> = {}, more: Partial<ProductJob> = {}) {
  const seen: Seen[] = [], outDir = out();
  const runner: Runner = async (args, cwd) => {
    const system = args[args.indexOf("--append-system-prompt") + 1]!, role = (Object.keys(PRODUCT_SYSTEM) as ProductRole[]).find((r) => PRODUCT_SYSTEM[r] === system)!;
    const files = readdirSync(cwd, { recursive: true }).map((f) => String(f).replaceAll("\\", "/"));
    seen.push({ role, args, cwd, files, prompt: args[1]! });
    const stdout = (over[role] ?? GOOD[role])(cwd, seen.filter((s) => s.role === role).length) ?? "";
    return { exit: 0, out: stdout, stdout, ms: 1 };
  };
  const browser: BrowserCheck = async (dir, entry, to, with_) => {
    mkdirSync(to, { recursive: true });
    const shots = [entry, ...(with_?.also ?? [])].map((p) => path.join(to, p.replace(".html", ".png")));
    for (const s of shots) writeFileSync(s, "png");
    return { command: { command: "browser check", exit: 0, ms: 1, tail: `opened ${readdirSync(dir).length} files` }, pass: true, shots };
  };
  return { seen, outDir, roles: () => seen.map((s) => s.role), read: (f: string) => readFileSync(path.join(outDir, f), "utf8"), go: () => makeProduct({ runner, browser, idea: "Stock list for my shop.\nNot selling online.", outDir, ...more }) };
}

describe("the product phase: from an idea to a PRD, requests and pages", () => {
  test("the four agents work in order and everything a person approves lies in one folder", async () => {
    const w = world(), r = await w.go();
    expect(w.roles()).toEqual(["prd", "guide", "references", "design", "look"]);
    expect(r).toMatchObject({ ok: true, state: "ready", waves: [["R-1", "R-2"]], references: [{ url: "https://example.com/a" }], look: { rounds: 0, open: [] } });
    expect(r.cost).toBeCloseTo(0.5);
    expect(readdirSync(w.outDir).sort()).toEqual(["design.md", "idea.md", "pictures", "product-prd.md", "product.json", "prototype", "references.md", "requests.json", "technical-guide.md"]);
    expect(w.read("idea.md")).toContain("Stock list for my shop.\nNot selling online.");
    expect(JSON.parse(w.read("requests.json"))).toMatchObject([{ id: "R-1", touches: ["stock"], wave: 1 }, { id: "R-2", wave: 1 }]);
  });
  test("the form of the PRD is there to read for the System Analyst, and no rules stay behind", async () => {
    const w = world();
    await w.go();
    expect(w.seen[0]!.files).toContain("product/antislop/product-prd.md");
    expect(existsSync(path.join(w.outDir, "antislop"))).toBe(false);
    for (const s of w.seen) for (const flag of ["--restricted", "--safe-mode", "--strict-mcp-config"]) expect(s.args).toContain(flag);
  });
  test("a PRD that breaks its rules goes back once with what is wrong; still wrong, it is refused and kept to read", async () => {
    const bad: Act = (cwd) => { put(cwd, { "product/product-prd.md": PRD.replace("Selling online. (brief)", "Pays by card.") }); return log(PLAN); };
    const once = world({ prd: (cwd, turn) => (turn === 1 ? bad : GOOD.prd)(cwd, turn) });
    expect((await once.go()).ok).toBe(true);
    expect(once.seen[1]!.prompt).toContain('"- Pays by card."');
    const never = world({ prd: bad }), r = await never.go();
    expect(r).toMatchObject({ ok: false, reason: "prd" });
    expect(never.roles()).toEqual(["prd", "prd"]);
    expect(never.read("product-prd.md")).toContain("Pays by card.");
  });
  test("a blocking question stops before more is spent; the answers come back in the person's words", async () => {
    const w = world({ prd: (cwd) => { put(cwd, { "product/product-prd.md": PRD }); return log({ ...PLAN, questions: [{ ...PLAN.questions[0], blocking: true }] }); } });
    expect(await w.go()).toMatchObject({ ok: true, state: "asks" });
    expect(w.roles()).toEqual(["prd"]);
    expect(ideaFile("x", [{ question: "Which?", answer: "The blue one." }])).toContain("# Q&A §1\n\nAsked: Which?\n\nAnswered: The blue one.");
  });
  const guide = (first: unknown, then: unknown = first): Act => (cwd, turn) => { put(cwd, { "product/technical-guide.md": "# Guide\n" }); return log(turn === 1 ? first : then); };
  const placed = (a: string[], b: string[]) => ({ parts: ["stock", "marks"], requests: [{ id: "R-1", touches: ["stock"], needs: a }, { id: "R-2", touches: ["Stock"], needs: b }] });
  test("requests that touch the same part never run together, whatever the Solution Architect says", async () => {
    expect(await world({ guide: guide(placed([], [])) }).go()).toMatchObject({ waves: [["R-1"], ["R-2"]] });
  });
  test("an order that goes in a circle goes back once with its name; the corrected one is used", async () => {
    const w = world({ guide: guide(placed(["R-2"], ["R-1"]), placed(["R-2"], [])) });
    expect(await w.go()).toMatchObject({ ok: true, waves: [["R-2"], ["R-1"]] });
    expect(w.seen.filter((s) => s.role === "guide")[1]!.prompt).toContain("These requests wait for each other: R-1, R-2.");
    expect(await world({ guide: guide(placed(["R-2"], ["R-1"])) }).go()).toMatchObject({ ok: false, reason: "order", problems: ["These requests wait for each other: R-1, R-2."] });
  });
  test("whoever corrects an answer finds that answer, and it does not stay behind", async () => {
    const seen: string[] = [], w = world({ prd: (cwd, turn) => {
      put(cwd, { "product/product-prd.md": PRD });
      if (turn === 2) seen.push(readFileSync(path.join(cwd, "product/last-answer.json"), "utf8"));
      return log(turn === 1 ? { ...PLAN, requests: PLAN.requests.slice(0, 1) } : PLAN);
    } });
    expect((await w.go()).ok).toBe(true);
    expect(JSON.parse(seen[0]!)).toMatchObject({ kind: PLAN.kind, requests: [{ id: "R-1" }] });
    expect(w.seen[1]!.prompt).toContain("No request builds E-2.");
    expect(existsSync(path.join(w.outDir, "last-answer.json"))).toBe(false);
  });
  test("a refused PRD still hands over its questions, and the ids it must use are told beforehand", async () => {
    const w = world({ prd: (cwd) => { put(cwd, { "product/product-prd.md": PRD }); return log({ ...PLAN, requests: [] }); } });
    expect(await w.go()).toMatchObject({ ok: false, reason: "prd", plan: { questions: PLAN.questions } });
    expect(PRODUCT_SYSTEM.prd).toContain("R-1, R-2");
  });
  test("a product without screens gets its PRD, guide and order, and nobody designs or searches", async () => {
    const w = world({ prd: (cwd) => { put(cwd, { "product/product-prd.md": PRD }); return log({ ...PLAN, screens: [] }); } });
    expect(await w.go()).toMatchObject({ ok: true, state: "ready", look: { rounds: 0, unseen: "The first version has no screens." } });
    expect(w.roles()).toEqual(["prd", "guide"]);
  });
});

describe("the look: judged from pictures, at most five rounds", () => {
  test("the Designer improves what QA found until QA finds nothing", async () => {
    const w = world({ look: (_, turn) => log({ findings: turn < 3 ? [FINDING] : [], notSeen: [] }) }), r = await w.go();
    expect(w.roles().slice(3)).toEqual(["design", "look", "fix", "look", "fix", "look"]);
    expect(r).toMatchObject({ look: { rounds: 2, open: [] } });
    expect(w.seen.find((s) => s.role === "fix")!.prompt).toContain("product/pictures/stock.png: Grey on grey. Fix: Darker text.");
  });
  test("after five rounds it ends, and what is still open is listed", async () => {
    const w = world({ look: () => log({ findings: [FINDING], notSeen: ["Error state"] }) }), r = await w.go();
    expect(LOOK_ROUNDS).toBe(5);
    expect(w.roles().filter((x) => x === "fix")).toHaveLength(5);
    expect(r).toMatchObject({ ok: true, state: "ready", look: { rounds: 5, open: [FINDING], notSeen: ["Error state"] } });
  });
  const browserSays = (said: (turn: number) => string): { browser: BrowserCheck; asked: string[][] } => {
    const asked: string[][] = [];
    return { asked, browser: async (_dir, _entry, to, more) => {
      asked.push(more?.also ?? []);
      mkdirSync(to, { recursive: true });
      writeFileSync(path.join(to, "home.png"), "png");
      const tail = said(asked.length);
      return { command: { command: "browser check", exit: tail.includes("PROBLEM") ? 1 : 0, ms: 1, tail }, pass: !tail.includes("PROBLEM"), shots: [path.join(to, "home.png")] };
    } };
  };
  test("a fault only the browser sees goes back too, and stays listed when it is never fixed", async () => {
    const once = world({}, browserSays((turn) => (turn === 1 ? "PROBLEM Script error: x is not defined (low.html, desktop)" : "No problem found on screen.")));
    expect(await once.go()).toMatchObject({ look: { rounds: 1, open: [] } });
    expect(once.seen.find((s) => s.role === "fix")!.prompt).toContain("low, broken: Script error: x is not defined");
    const never = await world({}, browserSays(() => "PROBLEM Script error: x is not defined (low.html, desktop)")).go();
    expect(never).toMatchObject({ look: { rounds: 5, open: [{ screen: "low", rule: "broken" }] } });
  });
  test("why the Designer left a finding reaches QA and the person", async () => {
    const w = world({ look: () => log({ findings: [FINDING], notSeen: [] }), fix: () => log({ left: ["Grey is the shop's own colour."] }) });
    expect(await w.go()).toMatchObject({ look: { rounds: 5, left: ["Grey is the shop's own colour."] } });
    const looks = w.seen.filter((s) => s.role === "look");
    expect(looks[0]!.prompt).not.toContain("left as it is");
    expect(looks[1]!.prompt).toContain("- Grey is the shop's own colour.");
  });
  test("the empty and error state of every page is opened, not the first page's alone", async () => {
    const b = browserSays(() => "No problem found on screen.");
    await world({ design: (cwd, t) => { const said = GOOD.design(cwd, t); put(cwd, { "product/prototype/low.html": '<a href="#/empty">Empty</a> <a href="#/error">Error</a> <a href="#/empty">again</a>' }); return said; } }, { browser: b.browser }).go();
    expect(b.asked).toEqual([["low.html", "low.html#/empty", "low.html#/error"]]);
  });
  test("a browser that can't run is said, never taken for a good look", async () => {
    const w = world({}, { browser: async () => ({ command: { command: "browser check", exit: 3, ms: 1, tail: "" }, pass: false, shots: [], broken: "no Chromium here" }) });
    expect(await w.go()).toMatchObject({ ok: true, look: { rounds: 0, open: [], unseen: "no Chromium here", notSeen: ["Stock", "Low stock"] } });
    expect(w.roles()).not.toContain("look");
  });
  test("a screen without its page, or a page nobody approved, is refused", async () => {
    const less: Act = (cwd) => { put(cwd, { "product/design.md": "# D\n", "product/prototype/stock.html": "x" }); return log({ done: true }); };
    expect(await world({ design: less }).go()).toMatchObject({ ok: false, reason: "pages", problems: ["prototype/low.html"] });
    const more: Act = (cwd, t) => { put(cwd, { "product/prototype/admin.html": "x" }); return GOOD.design(cwd, t); };
    expect(await world({ design: more }).go()).toMatchObject({ ok: false, reason: "pages", problems: ["prototype/admin.html"] });
  });
});

describe("what keeps an agent to its own work", () => {
  test("the internet call has no file tool, an empty folder and the kind of product only", async () => {
    const w = world();
    await w.go();
    const web = w.seen.find((s) => s.role === "references")!, tools = web.args[web.args.indexOf("--tools") + 1];
    expect(tools).toBe("WebSearch,WebFetch");
    expect(web.files).toEqual([]);
    expect(web.args.join("\n")).not.toContain("Stock list for my shop");
    for (const s of w.seen.filter((x) => x !== web)) expect(s.args[s.args.indexOf("--tools") + 1]).not.toMatch(/Web|Bash|PowerShell/);
  });
  test("a reference nobody opened, or on this network, is left out", () => {
    const say = (url: string, uses: Use[]) => referencesOf(readToolLog(log({ references: [{ url, title: "T\n# x", take: "y" }] }, uses))!);
    const opened = (url: string, error = false): Use[] => [{ name: "WebFetch", input: { url }, error }];
    expect(say("https://example.com/", opened("https://example.com"))).toEqual([{ url: "https://example.com/", title: "T # x", take: "y" }]);
    expect(say("https://example.com/", [])).toEqual([]);
    expect(say("https://example.com/", opened("https://example.com/", true))).toEqual([]);
    for (const u of ["http://example.com/", "https://127.0.0.1/", "https://localhost/", "https://nas.local/", "https://me:x@example.com/"]) expect(say(u, opened(u)), u).toEqual([]);
  });
  test("no references is no reason to stop, and the internet can be switched off", async () => {
    const failed = world({ references: () => log(null, [], { is_error: true }) });
    expect(await failed.go()).toMatchObject({ ok: true, references: [], noReferences: "An agent's work ended before it was done." });
    const off = world({}, { internet: false });
    expect(await off.go()).toMatchObject({ ok: true, references: [], noReferences: "The internet was switched off for this work." });
    expect(off.roles()).not.toContain("references");
  });
  test("a file nobody asked for ends the work: a changed PRD, a judge that writes", async () => {
    const arch: Act = (cwd, t) => { put(cwd, { "product/product-prd.md": `${PRD}more` }); return GOOD.guide(cwd, t); };
    expect(await world({ guide: arch }).go()).toMatchObject({ ok: false, reason: "files", problems: ["product-prd.md"] });
    const qa: Act = (cwd) => { put(cwd, { "product/prototype/style.css": "h1{color:red}" }); return log({ findings: [], notSeen: [] }); };
    expect(await world({ look: qa }).go()).toMatchObject({ ok: false, reason: "files", problems: ["prototype/style.css"] });
    const beside: Act = (cwd, t) => { put(cwd, { "notes.md": "For the Designer." }); return GOOD.guide(cwd, t); };
    expect(await world({ guide: beside }).go()).toMatchObject({ ok: false, reason: "files", problems: ["../notes.md"] });
  });
  test("a stop ends it before the next call, and a call without a readable log counts as a lower bound", async () => {
    const stop = new AbortController(), w = world({ guide: (cwd, t) => { stop.abort(); return GOOD.guide(cwd, t); } }, { signal: stop.signal });
    expect(await w.go()).toMatchObject({ ok: false, reason: "stopped" });
    expect(w.roles()).toEqual(["prd", "guide"]);
    expect(await world({ prd: () => "cut off" }).go()).toMatchObject({ ok: false, reason: "log", costLowerBound: true });
  });
});

test("the agents of a run read the product's approved documents when the project keeps them", () => {
  const dir = path.join(ROOT, "app"), run = newRun({ id: 1, title: "Stock", text: "Show it.", requester: "Ana", at: 1 });
  const ask = (role: "planner" | "designer" | "security") => taskPrompt(role, { run, dir, runDir: ".aidlc/runs/1/", attempt: 1, findings: [], ci: null }, { builderPaths: ["src/"], lockedPaths: [] });
  mkdirSync(dir, { recursive: true });
  expect(ask("planner")).not.toContain(PRODUCT_DOCS);
  put(dir, { [`${PRODUCT_DOCS}product-prd.md`]: PRD });
  expect(ask("planner")).toContain(`${PRODUCT_DOCS} holds what a person approved`);
  expect(ask("designer")).toContain(PRODUCT_DOCS);
  expect(ask("security")).not.toContain(PRODUCT_DOCS);
});

test("Mega-SDD's files are upstream's (vendor/mega-sdd/README.md)", () => {
  const sum = (f: string) => createHash("sha256").update(readFileSync(path.resolve(import.meta.dir, "../vendor/mega-sdd", f), "utf8").replace(/\r\n/g, "\n")).digest("hex");
  expect(sum("LICENSE")).toBe("6fe7e6734ce02d2f123ae4863b69dce081c7804e864a1ede966b8292f4dbad87");
  expect(sum("brief-input.md")).toBe("67795e364a052c3669de844cae043e98e5e8b5dafb6fd4f6a6bd222d0c398dc9");
});
