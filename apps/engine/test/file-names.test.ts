import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { runDir } from "@starterkit/shared/aidlc/events";
import type { Viewer } from "@starterkit/shared/aidlc/run";
import type { Agents } from "../src/agents";
import { Engine } from "../src/engine";
import { git, ORCHESTRATOR } from "../src/git";
import { stubAgents, type StubScript } from "../src/stub";
import { freshProject } from "./helpers";

/**
 * File names beyond plain ASCII (an accent, another script, a space), as people outside English use them. git quotes such a
 * name in its ordinary output ("src/caf\303\251.ts"), so a list read from that names a file that is not there: the gate
 * refused the change, and the log, the evidence and the merge clash named it wrongly.
 */
setDefaultTimeout(120_000);
const RINA: Viewer = { person: "Rina", role: "Owner" }, DIMAS: Viewer = { person: "Dimas", role: "Approver" };
const FULL = ["Add a farewell message", "Users get a farewell message with their name when they leave."] as const;
const LIGHT = ["Fix typo in the greeting label", "The greeting label has a typo that users notice."] as const;
const CAFE = "src/café.ts", TOKO = "src/toko/daftar belanja.ts", KATA = "src/挨拶.ts";
const NEW = { [CAFE]: "export const cafe = 1;\n", [TOKO]: "export const toko = 2;\n", [KATA]: "export const kata = 3;\n" };

async function setup(name: string, script: StubScript = {}, commit: Record<string, string> = {}, wrap = (a: Agents) => a) {
  const dir = await freshProject(name);
  for (const [f, text] of Object.entries(commit)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); }
  if (Object.keys(commit).length) { await git(dir, "add", "-A"); await git(dir, ...ORCHESTRATOR, "commit", "-q", "-m", "project files"); }
  return { dir, engine: new Engine({ dir, home: `${dir}-home`, agents: wrap(stubAgents(script)) }) };
}

describe("a change with accented and other names", () => {
  test("goes from the request to main; the log, the evidence and the locked tests name each file as it is", async () => {
    const LOCKED = "test/acceptance/salam-café.accept.test.ts", OWN = "test/acceptance/run-1-perpisahan-é.accept.test.ts";
    const check = 'import { expect, test } from "bun:test";\n\ntest("one is one", () => expect(1).toBe(1));\n';
    const { dir, engine } = await setup("names-full", { builds: [{ ...NEW, "src/[id]/page.ts": "export const one = 1;\n", "src/i/page.ts": "export const other = 2;\n" }], plannerMentions: [LOCKED] }, { [LOCKED]: check }, (a) => ({
      ...a, planner: async (i) => { writeFileSync(path.join(i.dir, OWN), check); return a.planner(i); },
    }));
    const id = (await engine.submit(RINA, ...FULL)).id;
    let r = await engine.advance(id);
    expect([r.stage, r.log.at(-1)?.text]).toEqual(["g1", expect.any(String)]);
    expect(r.log.find((e) => e.title === "Locked tests named in the plan")?.text).toContain("salam-café.accept.test.ts");
    await engine.decideG1(id, RINA, "approve", "");
    r = await engine.advance(id);
    expect([r.stage, r.log.at(-1)?.text]).toEqual(["verified", expect.any(String)]);

    const events = (await engine.since(id, {})).events;
    for (const f of Object.keys(NEW)) {
      const edit = events.find((e) => e.file === f);
      expect(edit?.title).toBe(`Edited ${f}`);
      expect(edit?.patch).toContain(`+++ b/${f}`);
    }
    // The brackets a web framework routes by are part of the name, no pattern that finds other files too.
    expect(events.find((e) => e.file === "src/[id]/page.ts")?.patch).toContain("one = 1");
    expect(events.find((e) => e.file === "src/[id]/page.ts")?.patch).not.toContain("other");
    const evidence = r.log.findLast((e) => e.evidence)!.evidence!;
    expect(evidence.files).toEqual(expect.arrayContaining(Object.keys(NEW).map((f) => expect.objectContaining({ path: f, added: 1, removed: 0 }))));
    const written = (await git(dir, "show", `aidlc/run-${id}:${runDir(id)}evidence.md`)).out;
    for (const f of [...Object.keys(NEW), LOCKED, OWN]) expect(written).toContain(f);

    await engine.decideG2(id, DIMAS, "approve", "Evidence read");
    expect((await engine.advance(id)).stage).toBe("merged");
    expect((await git(dir, "show", `main:${CAFE}`)).out).toBe(NEW[CAFE]!);
  });

  test("a small change moved to the full path keeps the names and the lines of what was set aside; a generated one does not count", async () => {
    const { engine } = await setup("names-light", { builds: [{ ...NEW, "src/hasil/é.js": "x\n".repeat(150) }] }, { ".gitattributes": "src/hasil/** linguist-generated\n" });
    const r = await engine.advance((await engine.submit(RINA, ...LIGHT)).id);
    expect(r.log.find((e) => e.title === "Rerouted to the full path")?.text).toMatch(/5 files, past the light-path limit of 3/);
    expect(r.log.find((e) => e.title === "Change set aside")?.setAside?.files)
      .toEqual(expect.arrayContaining([...Object.keys(NEW).map((f) => ({ path: f, lines: 1 })), { path: "src/hasil/é.js", lines: 150 }]));
  });

  test("a clash at the merge names the file, and trying again carries the run's own locked test over", async () => {
    const OWN = "test/acceptance/run-2-é.accept.test.ts";
    const { dir, engine } = await setup("names-clash", { good: { [CAFE]: "export const cafe = 1;\n" } });
    const a = stubAgents({ good: { [CAFE]: "export const cafe = 2;\n" } });
    const second = new Engine({ dir, home: `${dir}-home`, agents: { ...a, planner: async (i) => {
      const out = await a.planner(i);
      writeFileSync(path.join(i.dir, OWN), 'import { expect, test } from "bun:test";\n\ntest("one is one", () => expect(1).toBe(1));\n');
      return out;
    } } });
    // The stub's acceptance test needs the farewell; here the change is the one file, so main has the function already.
    writeFileSync(path.join(dir, "src/farewell.ts"), "export function farewell(name: string): string {\n  return `Goodbye, ${name}`;\n}\n");
    await git(dir, "add", "-A");
    await git(dir, ...ORCHESTRATOR, "commit", "-q", "-m", "farewell");
    for (const [e, n] of [[engine, 1], [second, 2]] as const) {
      expect((await e.submit(RINA, ...FULL)).id).toBe(n);
      expect((await e.advance(n)).stage).toBe("g1");
      await e.decideG1(n, RINA, "approve", "");
      const r = await e.advance(n);
      expect([r.stage, r.log.at(-1)?.text]).toEqual(["verified", expect.any(String)]);
    }
    await engine.decideG2(1, DIMAS, "approve", "Evidence read");
    expect((await engine.advance(1)).stage).toBe("merged");
    await second.decideG2(2, DIMAS, "approve", "Evidence read");
    let r = await second.advance(2);
    expect(r).toMatchObject({ stage: "parked", parkCause: "mergeConflict" });
    expect(r.log.at(-1)!.card!.cause).toContain(CAFE);
    await second.decideParked(2, DIMAS, "resume", "Again on the new version.");
    r = await second.advance(2);
    expect([r.stage, r.log.at(-1)?.text]).toEqual(["verified", expect.any(String)]);
    expect((await git(dir, "show", `aidlc/run-2:${OWN}`)).out).toContain("one is one");
  });
});

/** Where a list of names is read from git's ordinary output, which quotes. The numbered folders of the runs need no care. */
const quotedLists = (src: string) => src.split("\n").filter((l) => /"--(name-only|name-status|numstat|raw)"|"(ls-files|check-attr)",/.test(l) && !/\bnames\(|"-z"|main:\.aidlc\/runs"/.test(l));
test("every list of file names comes from git unquoted", () => {
  const src = path.join(import.meta.dir, "../src");
  expect(readdirSync(src).filter((f) => f.endsWith(".ts")).flatMap((f) => quotedLists(readFileSync(path.join(src, f), "utf8")).map((l) => `${f}: ${l.trim()}`))).toEqual([]);
  expect(quotedLists('await git(dir, "diff", "--name-only", a, b)')).toHaveLength(1);
  expect(quotedLists('await names(dir, "diff", "--name-only", a, b)\nawait git(dir, "ls-tree", "-r", "-z", "--name-only", sha)')).toEqual([]);
});
