import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { RunState, Viewer } from "@starterkit/shared/aidlc/run";
import { readText } from "@starterkit/shared/aidlc/event-texts";
import { standardFor } from "@starterkit/shared/aidlc/structure";
import type { AgentInput } from "../src/agents";
import { runCi } from "../src/ci";
import { Engine } from "../src/engine";
import { git, head } from "../src/git";
import { choiceProblem, kindOf, plannedKind, placeStructure, recordStructure, removeStructure, structureCheck, structureMeets, structureProblem } from "../src/structure";
import { stubAgents, type StubScript } from "../src/stub";
import { tidyChange } from "../src/tidy";
import { freshProject, stopServers } from "./helpers";

/** PRD 19.4: one layout for a project's code, from the plan to CI. */
setDefaultTimeout(300_000);
afterAll(stopServers);
const RINA: Viewer = { person: "Rina", role: "Owner" }, DOC = "docs/structure.md", RUN = ".aidlc/runs/1/", LOCKED = ["test/acceptance/"], standard = readFileSync(path.resolve(import.meta.dir, "../rules/structure.md"), "utf8");
const LAYOUT = "# Layout\n\n| Where | What |\n| --- | --- |\n| `src/<name>.ts` | code |\n| `test/` | tests |\n\n- File and folder names: `kebab-case`\n- Longest file: `40` lines\n";
const put = (dir: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); }
};
const save = async (dir: string, files: Record<string, string>) => { put(dir, files); await git(dir, "add", "-A"); await git(dir, "commit", "-q", "-m", "x"); return head(dir); };
const read = (dir: string, f: string) => readFileSync(path.join(dir, f), "utf8");

describe("what each role is told", () => {
  const told = (dir: string, role: Parameters<typeof placeStructure>[0], run: Partial<RunState> = {}, more: Partial<AgentInput> = {}) =>
    placeStructure(role, { dir, runDir: RUN, run: { roles: [], ...run }, ...more } as AgentInput, LOCKED);
  test("a new project chooses a standard, an old one writes down what it does, one that has it follows it", async () => {
    const dir = await freshProject("told"), rules = path.join(dir, RUN, "structure-rules.md");
    expect(await told(dir, "planner")).toContain("never wrote down how it is laid out. Write .aidlc/runs/1/structure.md");
    expect(existsSync(rules)).toBe(true);
    // What had to be written and was not is told once the call is over.
    expect(removeStructure("planner", { dir, runDir: RUN } as AgentInput)).toContain("structure.md is missing");
    expect([existsSync(rules), removeStructure("planner", { dir, runDir: RUN } as AgentInput)]).toEqual([false, null]);
    // With a Solution Architect in the run, that one writes it (S-2).
    expect(await told(dir, "planner", { roster: [{ agent: "Architect", assigned: true }] as RunState["roster"] })).toContain("the Solution Architect does that in this request");
    expect(existsSync(rules)).toBe(false);
    expect(await told(dir, "architect")).toContain("how it lies and is named NOW");
    expect([await told(dir, "builder"), await told(dir, "designer"), await told(dir, "security")]).toEqual([null, null, null]);

    await git(dir, "rm", "-q", "-r", "src", "test/greet.test.ts");
    // The light path has no plan: the standard is there to read, and nothing has to be written.
    expect(await told(dir, "builder")).toContain("Do not write a structure file");
    expect(removeStructure("builder", { dir, runDir: RUN } as AgentInput)).toBeNull();
    expect(await told(dir, "planner")).toContain('a web project is "web": Next.js (App Router), TypeScript and Tailwind CSS');
    put(dir, { [DOC]: LAYOUT });
    expect(await told(dir, "planner")).toContain("Read docs/structure.md");
    expect(await told(dir, "planner", { replanning: true })).toContain("name the full path of every new file");
    expect(await told(dir, "builder")).toContain("never change it");
  });
  test("QA judges it only for a change of code", async () => {
    const dir = await freshProject("told-qa");
    expect(await told(dir, "qa", {}, { diff: "--- a/README.md\n+++ b/README.md\n+x" })).toBeNull();
    expect(await told(dir, "qa", {}, { diff: "--- a/src/a.ts\n+++ b/src/a.ts\n+x" })).toContain('"Structure check"');
  });
});

describe("the person chooses what an app is built with", () => {
  const empty = async (name: string) => { const dir = await freshProject(name); await git(dir, "rm", "-q", "-r", "src", "test/greet.test.ts"); return dir; };
  const run = (more: Partial<RunState>) => ({ id: 1, title: "A job app", text: "People find work near them.", roles: [], log: [], ...more }) as unknown as RunState;
  const ask = (dir: string, r: RunState) => placeStructure("planner", { dir, runDir: RUN, run: r } as AgentInput, LOCKED);
  test("chosen: only that kind's text, and it is not asked again; not chosen: asked, and what the app is about chooses nothing", async () => {
    const dir = await empty("chosen"), rules = path.join(dir, RUN, "structure-rules.md");
    for (const [k, name] of [["flutter", "Flutter"], ["kotlin", "Kotlin"], ["mobile", "React Native"], ["web", "Next.js"]] as const) {
      const told = (await ask(dir, run({ buildWith: k })))!;
      expect(told).toContain(`It is built with ${name}: people decided that, so do not ask`);
      expect([told.includes("tool/preview.ts"), told.includes("scripts/preview.ts"), told.includes("plan no preview")]).toEqual([k === "flutter", k === "mobile", k === "kotlin"]);
      expect(readFileSync(rules, "utf8")).toBe(standardFor(k, standard));
    }
    const open = (await ask(dir, run({ text: "A quiz about Kotlin." })))!;
    expect([open.includes("ask one blocking question"), open.includes("settled nothing")]).toEqual([true, false]);
    expect(readFileSync(rules, "utf8")).toContain("## Kind: kotlin");
    const question = { text: "With what?", options: ["React Native", "Flutter"], answer: "Jangan Flutter" } as unknown as RunState["question"];
    expect(await ask(dir, run({ question }))).toContain("The answer to that question settled nothing. Ask it once more");
    expect(await ask(dir, run({ text: "Make it with Flutter.", buildOpen: true }))).toContain("A person took back what this was to be built with");
    // The request's own words choose too, and the locked test has the name of that kind from the first plan on.
    const words = run({ text: "Make it with Flutter." });
    expect(await ask(dir, words)).toContain("It is built with Flutter");
    expect([await kindOf(dir, words, RUN, LOCKED), await kindOf(dir, run({ text: "A website for our Flutter course." }), RUN, LOCKED), await kindOf(dir, run({ buildWith: "web" }), RUN, LOCKED)]).toEqual(["flutter", null, null]);
  });
  test("a plan that chooses by itself goes back; one that keeps to what a person chose does not", async () => {
    const dir = await empty("choice"), plan = async (text: string, r: Partial<RunState> = {}) => { put(dir, { [`${RUN}structure.md`]: text }); return choiceProblem(dir, run(r), RUN, LOCKED); };
    const none = "The plan makes this an app in Flutter, but nobody chose that: whoever sent the request is asked first.", other = "The plan builds this in another way than was chosen for it, which is Kotlin.";
    const asked = { question: { text: "React Native, Flutter or Kotlin?", options: ["React Native", "Flutter"], answer: "Jangan Kotlin" } } as unknown as Partial<RunState>;
    expect([await plan("Standard: flutter"), await plan("Standard: flutter", asked), await plan("Standard: flutter", { text: "Use Flutter." }), await plan("Standard: flutter", { buildWith: "flutter" }), await plan("Standard: web")]).toEqual([none, none, null, null, null]);
    // Neither what the app is about nor the words of a question replace a choice.
    expect([await plan("Standard: flutter", { buildWith: "kotlin", text: "A quiz, made with Flutter in mind." }), await plan("Standard: web", { buildWith: "kotlin" })]).toEqual([other, other]);
    expect([await plan("Kind: flutter\n\n| Where | What |\n| --- | --- |\n| `lib/` | code |\n", { buildWith: "flutter" }), await plannedKind(dir, RUN, LOCKED)]).toEqual([null, "flutter"]);
    // Nor does a plan of the product, which an agent wrote.
    put(dir, { "docs/product/architecture.md": "The app is built with Flutter." });
    expect(await plan("Standard: flutter")).toBe(none);
    for (const t of [none, other]) expect(readText(t).filter((p) => typeof p === "string" && p.trim())).toEqual([]);
    expect([(await plan("Standard: web"), await plannedKind(dir, RUN, LOCKED)), (await plan("Standard: service"), await plannedKind(dir, RUN, LOCKED))]).toEqual(["web", undefined]);
    // A project that has code already is not asked.
    expect(await choiceProblem(await freshProject("choice-old"), run({ buildWith: "kotlin" }), RUN, LOCKED)).toBeNull();
  });
  test("through a whole request: asked, answered, and changed by a short word at the plan's approval", async () => {
    const dir = await empty("choice-run"), stub = stubAgents(), kinds: unknown[] = [];
    await git(dir, "commit", "-q", "-am", "empty");
    const layout = (k: string) => `Kind: ${k}\n\n| Where | What |\n| --- | --- |\n| \`src/\` | code |\n`;
    const engine = new Engine({ dir, home: `${dir}-home`, agents: { ...stub, planner: async (i: AgentInput) => {
      kinds.push([i.run.buildWith, i.kind]);
      if (!i.run.buildWith) return { meter: { cost: 0, ms: 1 }, question: { text: "With what?", options: ["React Native", "Flutter", "Kotlin (Android only)"], suggested: 0 } } as never;
      const out = await stub.planner(i);
      put(i.dir, { [`${i.runDir}structure.md`]: layout(i.run.buildWith) });
      return out;
    } } });
    const { id } = await engine.submit(RINA, "An app for phones", "People see jobs near them on their phone and save one.");
    expect((await engine.advance(id)).stage).toBe("needsInput");
    await engine.answer(id, RINA, "Flutter");
    const g1 = await engine.advance(id);
    expect([g1.stage, g1.buildWith]).toEqual(["g1", "flutter"]);
    await engine.decideG1(id, RINA, "change", "Ganti ke Kotlin.", g1.baselineVersion!);
    const next = await engine.advance(id);
    expect([next.stage, next.buildWith, kinds]).toEqual(["g1", "kotlin", [[undefined, undefined], ["flutter", "flutter"], ["kotlin", "kotlin"]]]);
  });
  test("a website nobody chose is no choice of a person: a plain note for an app for phones is asked about, and an approval settles it", async () => {
    const dir = await empty("choice-default"), stub = stubAgents(), seen: unknown[] = [];
    await git(dir, "commit", "-q", "-am", "empty");
    const engine = new Engine({ dir, home: `${dir}-home`, agents: { ...stub, planner: async (i: AgentInput) => {
      seen.push([i.run.buildWith, (await placeStructure("planner", i, LOCKED))!.includes("ask one blocking question about it")]);
      removeStructure("planner", i);
      const out = await stub.planner(i);
      put(i.dir, { [`${i.runDir}structure.md`]: "Standard: web\n", [`${i.runDir}tasks.md`]: read(i.dir, `${i.runDir}tasks.md`).replaceAll("src/farewell", "src/lib/farewell") });
      return out;
    } } });
    const { id } = await engine.submit(RINA, "Belanja harian", "Aplikasi untuk mencatat belanja harian keluarga.");
    const g1 = await engine.advance(id);
    expect([g1.stage, g1.buildWith, g1.buildDefault]).toEqual(["g1", undefined, "web"]);
    await engine.decideG1(id, RINA, "change", "Saya maunya aplikasi HP yang bisa diinstall, bukan website", g1.baselineVersion!);
    const again = await engine.advance(id);
    expect(seen).toEqual([[undefined, true], [undefined, true]]);
    expect((await engine.decideG1(id, RINA, "approve", "", again.baselineVersion!)).buildWith).toBe("web");
  });
  test("an app that wrote its layout down keeps it", async () => {
    const dir = await empty("keeps");
    put(dir, { [DOC]: LAYOUT });
    expect(await ask(dir, run({ buildWith: "flutter" }))).toContain("Read docs/structure.md");
    expect([recordStructure(dir, RUN), read(dir, DOC)]).toEqual([false, LAYOUT]);
  });
});

describe("the plan and the record", () => {
  test("new files outside the structure, or named another way, are told; files that are there or were agreed are not", async () => {
    const dir = await freshProject("plan-places"), plan = (files: string[], before = "") => { put(dir, { [`${RUN}tasks.md`]: files.map((f) => `- [ ] change \`${f}\``).join("\n") }); return structureProblem(dir, RUN, LOCKED, before); };
    expect(plan(["lib/x.ts"])).toBeNull();
    put(dir, { [DOC]: LAYOUT, "old/there.ts": "" });
    expect(plan(["src/ok.ts", "old/there.ts", "docs/note.md", "test/acceptance/Any.test.ts"])).toBeNull();
    expect(plan(["src/ok.ts", "lib/x.ts", "src/badName.ts"])).toBe("The plan puts new files where docs/structure.md has no place for them: lib/x.ts. The plan names new files another way than docs/structure.md asks: src/badName.ts.");
    expect(plan(["lib/x.ts"], "- [x] change `lib/x.ts`")).toBeNull();
    // The plan's own structure counts, once it can be read.
    put(dir, { [`${RUN}structure.md`]: "Standard: service\n" });
    expect(plan(["src/features/jobs/routes.ts"])).toBeNull();
    expect(plan(["src/ok.ts"])).toContain("no place for them: src/ok.ts.");
    put(dir, { [`${RUN}structure.md`]: "| `src/` | x |\n| `../elsewhere/` | x |" });
    expect(plan(["src/ok.ts"])).toBe("These places in the plan's structure.md cannot be read, so files there would be refused: ../elsewhere/. Write each as a folder or a file of the project, such as src/<name>/.");
    // A file of a package, named in an import or by its folder, is none of the project's.
    put(dir, { [`${RUN}structure.md`]: LAYOUT, [`${RUN}tasks.md`]: "- [ ] `src/map.ts`: import 'swiper/css/navigation.css' and `leaflet/dist/leaflet.css`" });
    expect(structureProblem(dir, RUN, LOCKED)).toBeNull();
    put(dir, { [`${RUN}structure.md`]: "We keep it tidy." });
    expect(plan([])).toContain("names no standard");
    expect(recordStructure(dir, RUN)).toBe(false);
  });
  test("two new projects of one kind get the very same file (S-1)", async () => {
    const texts = [];
    for (const n of ["one", "two"]) {
      const dir = await freshProject(`record-${n}`);
      put(dir, { [`${RUN}structure.md`]: "# Structure\n\nStandard: web\n" });
      expect([recordStructure(dir, RUN), recordStructure(dir, RUN)]).toEqual([true, false]);
      texts.push(read(dir, DOC));
    }
    expect(texts[0]).toBe(texts[1]!);
    expect(texts[0]).toContain("| `src/features/<name>/` |");
  });
});

describe("a move, and a layout main got meanwhile", () => {
  test("a file that was only moved is not new: its length and its lint are old, its place counts", async () => {
    const long = Array.from({ length: 60 }, (_, n) => `export const b${n} = ${n};\n`).join("");
    const dir = await freshProject("moved"), base = await save(dir, { [DOC]: LAYOUT, "lib/old-list.ts": long, "lib/other.ts": `${long}\n// other\n` });
    await git(dir, "mv", "lib/old-list.ts", "src/old-list.ts"); await git(dir, "mv", "lib/other.ts", "src/OtherList.ts");
    const now = await save(dir, { "README.md": "moved\n" });
    const c = await structureCheck(dir, { base, approved: base, head: now, runDir: RUN, locked: LOCKED, generated: async () => [] });
    expect(c!.tail).toBe('PROBLEM src/OtherList.ts: "OtherList.ts" is not in kebab-case (lower-case words with dashes, such as job-list).');
  });
  test("the length is the one of the formatted file", async () => {
    const dir = await freshProject("tidied-length"), base = await save(dir, { [DOC]: LAYOUT }), now = await save(dir, { "src/dense.ts": "export {};\n" });
    const c = await structureCheck(dir, { base, approved: base, head: now, runDir: RUN, locked: LOCKED, generated: async () => [], tidied: new Map([["src/dense.ts", "a;\n".repeat(41)]]) });
    expect(c!.tail).toContain("src/dense.ts: 41 lines");
  });
  test("two runs that both wrote down the layout: main's stands; one that asked for a layout is planned again", async () => {
    const dir = await freshProject("meets"), from = await head(dir), meets = async (own: string, main: string) => {
      await git(dir, "checkout", "-q", "--detach", from);
      const at = await save(dir, { [DOC]: main });
      put(dir, { [`${RUN}structure.md`]: own });
      return structureMeets(dir, RUN, from, at);
    };
    expect([await meets(LAYOUT, LAYOUT), await meets(LAYOUT, `${LAYOUT}\nmore\n`), await meets("Standard: web", LAYOUT)]).toEqual(["same", "main", "plan"]);
  });
  test("such a run merges without a new plan, and main keeps its own text", async () => {
    const t = await project("both-record", {}, {}, LAYOUT), theirs = `${LAYOUT}\nWritten by another request.\n`;
    const g2 = await t.on();
    expect(g2.stage).toBe("verified");
    await save(t.dir, { [DOC]: theirs });
    await t.engine.decideG2(t.id, RINA, "approve", "", g2.reviewSha!);
    const r = await t.engine.advance(t.id);
    expect(r.log.some((e) => e.title === "Merge conflict")).toBe(false);
    expect(r.stage).toBe("verified");
    expect((await git(t.dir, "show", `aidlc/run-${t.id}:${DOC}`)).stdout).toBe(theirs);
  });
});

/** A run on the full path; `structure`: what the System Analyst writes as the project's structure. */
async function project(name: string, main: Record<string, string>, script: StubScript, structure?: string, plans?: string[][]) {
  const dir = await freshProject(name), asked: AgentInput[] = [];
  if (Object.keys(main).length) await save(dir, main);
  const stub = stubAgents(script);
  const engine = new Engine({ dir, home: `${dir}-home`, worktrees: `${dir}-trees`, agents: { ...stub, planner: async (i) => {
    asked.push(i);
    const out = await (plans ? stubAgents({ ...script, plannedFiles: plans[Math.min(asked.length, plans.length) - 1] }) : stub).planner(i);
    if (structure !== undefined) put(i.dir, { [`${i.runDir}structure.md`]: structure });
    return out;
  } } });
  const { id } = await engine.submit(RINA, "Add a farewell message", "Users get a farewell message with their name when they leave.");
  const g1 = await engine.advance(id);
  return { dir, engine, id, g1, asked, tree: `${dir}-trees/run-${id}`, at: async (f: string) => { const r = await git(dir, "show", `aidlc/run-${id}:${f}`).catch(() => null); return r?.stdout ?? r?.out ?? null; },
    events: async () => (await engine.since(id, {})).events,
    on: async () => { await engine.decideG1(id, RINA, "approve", "", g1.baselineVersion!); return engine.advance(id); } };
}
const rounds = (events: { kind: string; command?: string; exit?: number; text: string }[], command: string) => events.filter((e) => e.command === command).map((e) => [e.exit, e.text] as const);

describe("who may use whom, without Flutter and without Gradle", () => {
  /** The sample apps of the shared package, as files. */
  const sample = (name: string, tag: string) => Object.fromEntries(readFileSync(new URL(`../../../packages/shared/src/aidlc/fixtures/${name}-app.txt`, import.meta.url), "utf8").replace(/\r\n/g, "\n").split(/^=== /m).slice(1)
    .map((p) => /^(\w+) (\S+)\n([\s\S]*)$/.exec(p)!).filter((m) => m[1] === tag).map((m) => [m[2]!, m[3]!]));
  const check = async (dir: string, base: string, approved = base) => { const c = await structureCheck(dir, { base, approved, head: await head(dir), runDir: RUN, locked: LOCKED, generated: async () => [] }); return { exit: c!.exit, problems: c!.tail.split("\n").filter((l) => l.startsWith("PROBLEM ")) }; };
  test("the sample apps are green; each file that goes another way is red with its name", async () => {
    for (const [name, bad] of [["flutter", 5], ["kotlin", 10]] as const) {
      const dir = await freshProject(`imports-${name}`), base = await save(dir, { ...sample(name, "structure"), "pubspec.yaml": "name: job_board\n" });
      await save(dir, sample(name, "good"));
      expect(await check(dir, base)).toEqual({ exit: 0, problems: [] });
      const wrong = sample(name, "bad");
      await save(dir, wrong);
      const now = await check(dir, base);
      expect(now.exit).toBe(1);
      expect([Object.keys(wrong).length, Object.keys(wrong).filter((f) => !now.problems.some((p) => p.includes(f)))]).toEqual([bad, []]);
    }
  });
  test("what an old file did before this change is not held against it, what the change adds is", async () => {
    const at = "lib/features/jobs/domain/usecases/x.dart", dir = await freshProject("imports-old");
    const base = await save(dir, { ...sample("flutter", "structure"), "pubspec.yaml": "name: job_board\n", [at]: "import 'dart:io';\n" });
    await save(dir, { [at]: "import 'dart:io';\n// more\n" });
    expect(await check(dir, base)).toEqual({ exit: 0, problems: [] });
    await save(dir, { [at]: "import 'dart:io';\nimport 'dart:ui';\n" });
    expect((await check(dir, base)).problems).toEqual([`PROBLEM ${at} may not use dart:ui: docs/structure.md says who may use whom.`]);
  });
});

describe("who may use whom in TypeScript", () => {
  const text = standardFor("web", standard), own = /```js\n([\s\S]*?)```/.exec(text)![1]!, LINT = "eslint.config.mjs", page = { "src/app/page.tsx": "export default () => null;\n" };
  const check = async (dir: string, base: string) => (await structureCheck(dir, { base, approved: base, head: await head(dir), runDir: RUN, locked: LOCKED, generated: async () => [] }))!.tail.split("\n").filter((l) => l.startsWith("PROBLEM "));
  const start = async (name: string, files: Record<string, string>) => { const dir = await freshProject(name); await git(dir, "rm", "-q", "-r", "src", "test/greet.test.ts"); return { dir, base: await save(dir, { [DOC]: text, ...files }) }; };
  test("a new website needs its lint settings with the first code; whole ones pass", async () => {
    const { dir, base } = await start("lint-new", {});
    await save(dir, page);
    expect(await check(dir, base)).toEqual([expect.stringContaining(`${LINT} is not there`)]);
    await save(dir, { [LINT]: own });
    expect(await check(dir, base)).toEqual([]);
  });
  test("a change that takes a part out is told, what an older project lacked is not", async () => {
    const whole = await start("lint-whole", { ...page, [LINT]: own });
    await save(whole.dir, { [LINT]: "export default [];\n" });
    expect(await check(whole.dir, whole.base)).toEqual([expect.stringContaining("lacks a part")]);
    const old = await start("lint-old", page);
    await save(old.dir, { "src/lib/dates.ts": "export const a = 1;\n" });
    expect(await check(old.dir, old.base)).toEqual([]);
  });
});

describe("a run", () => {
  test("a plan with a file in the wrong place goes back by itself and reaches G1 once it is right", async () => {
    const t = await project("plan-back", { [DOC]: LAYOUT }, {}, undefined, [["lib/farewell.ts"], ["src/farewell.ts"]]);
    expect([t.g1.stage, t.asked.length]).toEqual(["g1", 2]);
    expect(t.g1.log.filter((e) => e.title === "Plan sent back").map((e) => e.text)).toEqual(["The plan puts new files where docs/structure.md has no place for them: lib/farewell.ts."]);
    const never = await project("plan-never", { [DOC]: LAYOUT }, { plannedFiles: ["lib/farewell.ts"] });
    expect([never.g1.stage, never.g1.parkCause, never.asked.length]).toEqual(["parked", "gate", 3]);
  });
  test("the approved structure is in the project before anyone builds; a file elsewhere, too long, or a change of that text makes CI red until it is put right", async () => {
    const long = "export const x = 1;\n".replace("x", "a") + Array.from({ length: 45 }, (_, n) => `export const a${n} = ${n};\n`).join("");
    const t = await project("structure-ci", {}, { builds: [{ "lib/extra.ts": "export {};\n", "src/long-list.ts": long, [DOC]: "anything goes\n" }, {}] }, LAYOUT);
    expect(await t.at(DOC)).toBeNull();
    const r = await t.on();
    expect(await t.at(DOC)).toBe("anything goes\n");
    const events = await t.events(), seen = rounds(events, "structure check");
    expect(events.filter((e) => e.title === "Code structure recorded").map((e) => e.text)).toEqual(["docs/structure.md says where the code of this project lies, as Rina approved with the plan."]);
    expect(seen[0]).toEqual([1, ["PROBLEM docs/structure.md was changed. Put it back: it changes only with a plan a person approved.", "PROBLEM lib/extra.ts: docs/structure.md names no folder for it. Move it to the one that fits.",
      "PROBLEM src/long-list.ts: 46 lines, and docs/structure.md allows 40. Split it by concern."].join("\n")]);
    // The stub never takes a file away, so it stays red; the tests ran in the same round all the same.
    expect(r.stage).not.toBe("verified");
    expect(rounds(events, "bun test")[0]![0]).toBe(0);
  });
  test("a change that keeps to it passes, and old code is never held against it", async () => {
    const old = { "Lama/BerkasLama.ts": Array.from({ length: 60 }, (_, n) => `export const b${n} = ${n};\n`).join("") };
    const t = await project("structure-ok", { ...old, [DOC]: LAYOUT }, { builds: [{ "Lama/BerkasLama.ts": `${old["Lama/BerkasLama.ts"]}export const more = 1;\n` }] });
    expect((await t.on()).stage).toBe("verified");
    expect(rounds(await t.events(), "structure check")).toEqual([[0, "The files of this change lie and are named as docs/structure.md says."]]);
  });
  test("a project without such a file is checked as before", async () => {
    const t = await project("structure-none", {}, { builds: [{ "lib/Any_Where.ts": "export {};\n" }] });
    expect((await t.on()).stage).toBe("verified");
    expect(rounds(await t.events(), "structure check")).toEqual([]);
  });
});

/** Stand-ins for the two tools, with the calls the engine makes: format puts a space after a comma; lint forbids a word. */
const PRETTIER = `exports.getFileInfo = async (f) => ({ ignored: f.includes("ignored"), inferredParser: /\\.(ts|css)$/.test(f) ? "ts" : null });
exports.resolveConfig = async () => null;
exports.format = async (t) => { if (t.includes("((")) throw Object.assign(new SyntaxError("')' expected. (1:3)"), { loc: { start: { line: 1 } } }); return t.replace(/,(?=\\S)/g, ", "); };
`;
const ESLINT = `exports.ESLint = class { async isPathIgnored() { return false; } async lintText(t) {
  if (require("node:fs").existsSync("rusak")) throw new Error("Could not find config file.");
  return [{ messages: t.split("\\n").flatMap((l, n) => (l.match(/debugger/g) ?? []).map(() => ({ ruleId: "no-debugger", severity: 2, message: "Unexpected 'debugger' statement.", line: n + 1 }))) }]; } };
`;
const tool = (name: string, src: string) => ({ [`tools/${name}/package.json`]: JSON.stringify({ name, version: "1.0.0", main: "index.js" }), [`tools/${name}/index.js`]: src });
const TOOLS = { ...tool("prettier", PRETTIER), ...tool("eslint", ESLINT) };
const PACKAGE = JSON.stringify({ name: "sample", private: true, type: "module", scripts: { test: "bun test" }, devDependencies: { prettier: "file:./tools/prettier", eslint: "file:./tools/eslint" } });

describe("format and lint", () => {
  test("wait for the packages, also behind a check that needs none", async () => {
    const dir = await freshProject("ready"), at: string[] = [], there = () => existsSync(path.join(dir, "node_modules/prettier"));
    await save(dir, { ".gitignore": "node_modules/\n", "package.json": PACKAGE, ...TOOLS });
    const run = (ci: string[][]) => { at.length = 0; return runCi(dir, { ci, builderPaths: ["src/"], lockedPaths: LOCKED, highRiskPaths: [], areas: [], sharedPaths: [] }, undefined, undefined, [], {}, undefined, async () => { at.push(there() ? "in" : "missing"); }); };
    expect((await run([["git", "diff", "--check"], ["bun", "install"], ["git", "status"], ["bun", "test", "test"]])).pass).toBe(true);
    expect(at).toEqual(["in"]);
    await run([["git", "diff", "--check"]]);
    expect(at).toEqual(["in"]);
    // A harmless command ahead of the install does not count as the packages being in; an install alone does.
    for (const ci of [[["bun", "--version"], ["bun", "install"], ["bun", "test", "test"]], [["bun", "install"]]]) {
      rmSync(path.join(dir, "node_modules"), { recursive: true, force: true });
      await run(ci);
      expect(at).toEqual(["in"]);
    }
  });
  const change = async (name: string, main: Record<string, string>, files: Record<string, string>) => {
    const dir = await freshProject(name), base = await save(dir, { ".gitignore": "node_modules/\n", "package.json": PACKAGE, ...main });
    for (const [f, t] of Object.entries({ ...tool("prettier", PRETTIER), ...tool("eslint", ESLINT) })) put(dir, { [f.replace("tools/", "node_modules/")]: t });
    const now = await save(dir, files);
    return { dir, tidied: await tidyChange(dir, { base, head: now, locked: LOCKED, generated: async () => [] }) };
  };
  test("a new file is put in format; one that main never had in format stays as it is; what no machine can put right is told", async () => {
    const { dir, tidied } = await change("tidy", { "src/messy.ts": "f(1,2);\n", "src/neat.ts": "f(1, 2);\n", "src/lint.ts": "debugger;\n" },
      { "src/new.ts": "g(1,2);\n", "src/messy.ts": "f(1,2);\nf(3,4);\n", "src/neat.ts": "f(1, 2);\nf(3,4);\n", "src/lint.ts": "debugger;\nlet a;\ndebugger;\n", "src/broken.ts": "f((1);\n", "src/ignored.ts": "f(1,2);\n",
        "test/acceptance/a.test.ts": "f(1,2);\n", "data/x.json": "[1,2]" });
    expect([...tidied!.files.keys()].sort()).toEqual(["src/neat.ts", "src/new.ts"]);
    expect([read(dir, "src/new.ts"), read(dir, "src/messy.ts"), read(dir, "test/acceptance/a.test.ts")]).toEqual(["g(1, 2);\n", "f(1,2);\nf(3,4);\n", "f(1,2);\n"]);
    expect(tidied!.command).toMatchObject({ command: "format and lint check", exit: 1 });
    expect(tidied!.command.tail.split("\n")).toEqual(["The Orchestrator put these in the project's own format: src/new.ts, src/neat.ts.", "PROBLEM src/broken.ts: it cannot be read as code. ')' expected. (1:3)",
      "PROBLEM src/lint.ts:3: Unexpected 'debugger' statement. (no-debugger)"]);
  });
  test("settings that do not work hold only the change that touched them", async () => {
    const old = await change("tidy-old", { rusak: "" }, { "src/new.ts": "g(1);\n" });
    expect(old.tidied!.command).toMatchObject({ exit: 0, tail: "NOTE eslint could not run: Could not find config file. This change did not touch its settings." });
    const own = await change("tidy-own", { rusak: "" }, { "src/new.ts": "g(1);\n", "eslint.config.js": "x" });
    expect(own.tidied!.command).toMatchObject({ exit: 1, tail: "PROBLEM eslint could not run: Could not find config file" });
  });
  test("a new package is no change of the tools' settings, and a moved file is judged by its old text", async () => {
    const more = JSON.stringify({ ...JSON.parse(PACKAGE), dependencies: { zod: "4.0.0" } });
    const { tidied } = await change("tidy-dep", { rusak: "" }, { "package.json": more, "src/new.ts": "g(1);\n" });
    expect(tidied!.command).toMatchObject({ exit: 0, tail: "NOTE eslint could not run: Could not find config file. This change did not touch its settings." });
    const long = Array.from({ length: 20 }, (_, n) => `f(${n},${n});\n`).join(""), dir = await freshProject("tidy-moved");
    const base = await save(dir, { ".gitignore": "node_modules/\n", "package.json": PACKAGE, "lib/old.ts": `debugger;\n${long}` });
    for (const [f, t] of Object.entries(TOOLS)) put(dir, { [f.replace("tools/", "node_modules/")]: t });
    await git(dir, "mv", "lib/old.ts", "src/old.ts");
    const moved = await tidyChange(dir, { base, head: await save(dir, { "README.md": "x\n" }), locked: LOCKED, generated: async () => [] });
    expect([moved!.command.exit, moved!.files.size]).toEqual([0, 0]);
  });
  test("Prettier 2, which answers at once and takes one list of what to leave alone; a file keeps its line endings", async () => {
    const two = PRETTIER.replace("async (f) => ({", 'async (f, o) => { if (Array.isArray(o.ignorePath)) throw new Error("got array"); return ({').replace(": null });", ": null }); };").replace("exports.format = async (t)", "exports.format = (t)");
    const dir = await freshProject("tidy-two"), base = await save(dir, { ".gitignore": "node_modules/\n", ".gitattributes": "* -text\n", "package.json": PACKAGE, "src/crlf.ts": "f(1, 2);\r\nf(2, 2);\r\n" });
    for (const [f, t] of Object.entries({ ...tool("prettier", two), ...tool("eslint", ESLINT) })) put(dir, { [f.replace("tools/", "node_modules/")]: t });
    const now = await save(dir, { "src/crlf.ts": "f(1, 2);\r\nf(2, 2);\r\nf(3,3);\r\n", "src/new.ts": "g(1,2);\n" });
    const tidied = await tidyChange(dir, { base, head: now, locked: LOCKED, generated: async () => [] });
    expect(tidied!.command.exit).toBe(0);
    expect(Object.fromEntries(tidied!.files)).toEqual({ "src/crlf.ts": "f(1, 2);\r\nf(2, 2);\r\nf(3, 3);\r\n", "src/new.ts": "g(1, 2);\n" });
  });
  test("a project without these tools, or a change without code, is left alone", async () => {
    expect((await change("tidy-none", { "package.json": "{}" }, { "src/new.ts": "g(1,2);\n" })).tidied).toBeNull();
    expect((await change("tidy-text", {}, { "README.md": "x" })).tidied).toBeNull();
  });
  test("in a run: the formatted files are what the tests see, what the branch holds and what a red round leaves", async () => {
    const sees = 'import { expect, test } from "bun:test";\nimport { readFileSync } from "node:fs";\ntest("format", () => expect(readFileSync("src/farewell.ts", "utf8")).toContain("(name: string, more = 1)"));\n';
    const messy = { "src/farewell.ts": "export function farewell(name: string,more = 1): string {\n  return `Goodbye ${name} ${more}`.replace(' 1', ', x');\n}\n", "test/farewell.test.ts": sees };
    const t = await project("tidy-run", { ...TOOLS, "package.json": PACKAGE, ".gitignore": "node_modules/\n" }, { builds: [{ ...messy, "src/more.ts": "debugger;\n" }, { ...messy, "src/more.ts": "export {};\n" }] });
    expect((await t.on()).stage).toBe("verified");
    const seen = rounds(await t.events(), "format and lint check");
    expect(seen.map(([exit]) => exit)).toEqual([1, 0]);
    expect(seen[0]![1]).toContain("PROBLEM src/more.ts:1: Unexpected 'debugger' statement. (no-debugger)");
    expect(await t.at("src/farewell.ts")).toContain("(name: string, more = 1)");
  });
});
