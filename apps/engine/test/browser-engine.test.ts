import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { readText } from "@starterkit/shared/aidlc/event-texts";
import type { RunState, Viewer } from "@starterkit/shared/aidlc/run";
import { ENGINE_ROLES, type AgentInput } from "../src/agents";
import { browserStopped, pageNowDir, realBrowserCheck, screensDir, type BrowserRun } from "../src/browser";
import { Engine } from "../src/engine";
import { git, head } from "../src/git";
import { stubAgents, type StubScript } from "../src/stub";
import type { With } from "../tools/browser-check";
import { freshProject, stopServers, track } from "./helpers";

/** What the engine asks of the browser check, and what it does with the answer (a check that only notes the question). */
setDefaultTimeout(120_000);
afterAll(stopServers, 120_000);
const RINA: Viewer = { person: "Rina", role: "Owner" }, DIMAS: Viewer = { person: "Dimas", role: "Approver" }, ANA: Viewer = { person: "Ana", role: "Admin" };
const FULL = { title: "Add a farewell message", text: "Users get a farewell message with their name when they leave." };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
const PAGE = "<!doctype html><title>Kasir</title><h1>Kasir</h1>\n";
const state = (name: string) => ({ name, steps: [{ fill: "Nama barang", with: "Kopi" }, { click: "Tambah" }], see: ["Kopi"] });
const NO_BROWSER = "browserType.launch: Executable doesn't exist at C:\\x\\chrome.exe (install the browser once: bunx playwright install chromium)";

/** `real`: the tool itself, in Chromium. `all`: with the conditional agents, the UI/UX Designer among them. */
interface Setup { all?: boolean; script?: StubScript; screens?: (i: AgentInput) => unknown; answers?: Partial<BrowserRun>[]; named?: string; files?: Record<string, string>; real?: boolean }
async function setup(name: string, o: Setup = {}) {
  const dir = await freshProject(name), home = `${dir}-home`;
  const write = (files: Record<string, string>) => { for (const [f, text] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); } };
  write(o.files ?? {});
  if (o.named) {
    const cfg = path.join(dir, ".aidlc/project.json");
    writeFileSync(cfg, JSON.stringify({ ...JSON.parse(readFileSync(cfg, "utf8")), browser: { entry: o.named } }, null, 2));
  }
  if (o.named || o.files) { await git(dir, "add", "-A"); await git(dir, "commit", "-q", "-m", "settings"); }
  const calls: { entry: string; more?: With }[] = [], planned: boolean[] = [], qa: AgentInput[] = [], outs: string[] = [], designed: AgentInput[] = [], built: AgentInput[] = [], answers = [...(o.answers ?? [])];
  const stub = stubAgents(o.script), base = await head(dir);
  const engine = new Engine({
    dir, home, now: () => 1_800_000_000_000, ...(o.all ? { roles: ENGINE_ROLES } : {}),
    agents: {
      ...stub,
      planner: async (i) => {
        const f = path.join(i.dir, i.runDir, "screens.json");
        planned.push(existsSync(f));
        const out = await stub.planner(i), s = o.screens?.(i);
        if (s !== undefined) writeFileSync(f, JSON.stringify(s));
        return out;
      },
      qa: (i) => { qa.push(i); return stub.qa(i); },
      designer: (i) => { designed.push({ ...i }); return stub.designer!(i); },
      builder: (i) => { built.push({ ...i }); return stub.builder(i); },
    },
    browserCheck: async (at, entry, out, more) => {
      calls.push({ entry, ...(more ? { more } : {}) });
      outs.push(out);
      if (o.real) return realBrowserCheck(at, entry, out, more);
      const a = answers.shift() ?? {}, pass = a.broken === undefined && (a.pass ?? true), shot = path.join(out, "home-desktop-light.png");
      rmSync(out, { recursive: true, force: true });
      if (a.broken === undefined) { mkdirSync(out, { recursive: true }); writeFileSync(shot, "png"); }
      return { pass, shots: a.broken === undefined ? [shot] : [], command: { command: `browser check (${entry})`, exit: a.broken === undefined ? (pass ? 0 : 1) : 3, ms: 5, tail: a.broken === undefined ? "No problem found on screen." : `The browser check could not run: ${a.broken}` }, ...(a.broken === undefined ? {} : { broken: a.broken }) };
    },
  });
  const until = async (id: number, stop: RunState["stage"][]): Promise<RunState> => {
    let r = await engine.advance(id);
    for (let i = 0; i < 25 && !stop.includes(r.stage); i++) {
      if (r.stage === "g1") r = await engine.decideG1(id, RINA, "approve", "");
      else if (r.stage === "verified") r = await engine.decideG2(id, DIMAS, "approve", "Evidence read");
      r = await engine.advance(id);
    }
    return r;
  };
  const send = async (q: { title: string; text: string }) => (await engine.submit(RINA, q.title, q.text)).id;
  const ran = async (id: number) => (await engine.since(id, { seq: 0 })).events.filter((e) => e.command?.startsWith("browser check"));
  return { dir, home, base, engine, calls, outs, planned, designed, built, qa, until, send, ran };
}

describe("which pages the engine has checked, and in which states", () => {
  test("a page nobody named in the settings: the one the change is tried on, the others it wrote, the plan's states, and the commit before the change", async () => {
    const t = await setup("shown", { script: { builds: [{ "src/page/index.html": PAGE, "src/page/tentang.html": PAGE, "src/page/potongan.html": "<li>Kopi</li>\n" }] }, screens: () => ({ screens: [state("Satu barang"), { name: "Rusak", steps: [{ tap: "Tambah" }] }] }) });
    expect((await t.until(await t.send(FULL), ["verified", "parked"])).stage).toBe("verified");
    expect(t.calls).toEqual([{ entry: "src/page/index.html", more: {
      also: ["src/page/tentang.html"], screens: [state("Satu barang")], guessed: true, before: t.base,
      notes: ['Screen 2 "Rusak" was left out: step 1 is none of fill, choose, click and press.'],
    } }]);
    expect(t.qa[0]!.screens?.length).toBe(1);
  });

  test("a new plan starts without the states of the one before; a replan keeps them and may correct them", async () => {
    const t = await setup("states", {
      script: { builds: [{ "src/page/index.html": PAGE }], qa: [{ verdict: "FAIL" }, { verdict: "FAIL" }, { verdict: "FAIL" }, { verdict: "PASS" }] },
      screens: (i) => ({ screens: [state(i.run.replanning ? "Diperbaiki" : "Awal")] }),
    });
    const id = await t.send(FULL);
    await t.until(id, ["g1"]);
    await t.engine.decideG1(id, RINA, "change", "Tambah nama kasir.");
    expect((await t.until(id, ["verified", "parked"])).stage).toBe("verified");
    // First plan, the changed plan (nothing left over), the replan (its own file still there).
    expect(t.planned).toEqual([false, false, true]);
    expect(t.calls.map((c) => c.more?.screens?.map((s) => s.name).join())).toEqual(["Awal", "Awal", "Awal", "Diperbaiki"]);
  });

  test("settings that name a page: a change that takes it away is red, with the words to repair it; one that was never there is a note", async () => {
    const gone = await setup("gone", { named: "src/index.html", files: { "src/index.html": PAGE } }), del = gone.engine as unknown as { o: { agents: ReturnType<typeof stubAgents> } };
    const build = del.o.agents.builder.bind(del.o.agents);
    del.o.agents.builder = async (i) => { rmSync(path.join(i.dir, "src/index.html"), { force: true }); return build(i); };
    const id = await gone.send(LIGHT);
    expect(await gone.until(id, ["verified", "parked"])).toMatchObject({ stage: "parked", parkCause: "ciLimit" });
    expect(gone.calls).toEqual([]);
    expect((await gone.ran(id))[0]).toMatchObject({ exit: 1, text: "PROBLEM The project's settings name src/index.html for the browser check, and this change took that page away: put it back." });

    const never = await setup("never", { named: "index.html" }), id2 = await never.send(LIGHT);
    expect((await never.until(id2, ["verified", "parked"])).stage).toBe("verified");
    expect(never.calls).toEqual([]);
    expect((await never.ran(id2))[0]).toMatchObject({ exit: 0, text: "NOTE The project's settings name index.html for the browser check, and the project has no such page, so nothing was opened." });

    const other = await setup("other", { named: "index.html", script: { builds: [{ "src/page/index.html": PAGE }] } });
    await other.until(await other.send(LIGHT), ["verified", "parked"]);
    expect(other.calls.map((c) => [c.entry, c.more?.guessed, c.more?.notes])).toEqual([["src/page/index.html", true, ["The project's settings name index.html for the browser check, and the project has no such page: src/page/index.html was opened instead."]]]);
  });
});

describe("the UI/UX Designer sees the page there is before designing for it", () => {
  const files = { "src/page/index.html": PAGE, "src/page/app.js": "" }, script: StubScript = { ui: true, plannedFiles: ["src/page/app.js"], builds: [{ "src/page/app.js": "1;\n" }] };

  test("the page the plan's files are about, opened as it is before the change, in pictures of their own", async () => {
    const t = await setup("page-now", { all: true, files, script }), id = await t.send(FULL);
    expect((await t.until(id, ["verified", "parked"])).stage).toBe("verified");
    expect(t.calls[0]).toEqual({ entry: "src/page/index.html", more: { also: [], guessed: true } });
    expect(t.outs).toEqual([pageNowDir(t.home, id), screensDir(t.home, id)]);
    expect(t.designed.map((i) => i.screens)).toEqual([[path.join(pageNowDir(t.home, id), "home-desktop-light.png")]]);
    // The Software Engineer's first try gets none, and QA the pictures of the change.
    expect(t.built.map((i) => i.screens)).toEqual([undefined]);
    expect(t.qa[0]!.screens).toEqual([path.join(screensDir(t.home, id), "home-desktop-light.png")]);
    // It is no check of the change: the log has the one after the build only.
    expect(await t.ran(id)).toHaveLength(1);
  });

  test("a new page in a site that has one: the pictures are of the page above it; a project without a page has none", async () => {
    const t = await setup("page-new", { all: true, files, script: { ...script, plannedFiles: ["src/page/toko/index.html"] } });
    await t.until(await t.send(FULL), ["verified", "parked"]);
    expect([t.calls[0]!.entry, t.designed[0]!.screens?.length]).toEqual(["src/page/index.html", 1]);
    const none = await setup("page-none", { all: true, script: { ui: true } });
    expect((await none.until(await none.send(FULL), ["verified", "parked"])).stage).toBe("verified");
    expect([none.calls, none.designed.map((i) => i.screens)]).toEqual([[], [undefined]]);
  });

  test("a page with faults is still shown; without a browser the design goes on, also where the settings ask for the check", async () => {
    const faults = await setup("page-faults", { all: true, files, script, answers: [{ pass: false }] });
    expect((await faults.until(await faults.send(FULL), ["verified", "parked"]))).toMatchObject({ stage: "verified", totals: { ci: 0 } });
    expect(faults.designed[0]!.screens?.length).toBe(1);
    const t = await setup("page-broken", { all: true, files, script, named: "src/page/index.html", answers: [{ broken: NO_BROWSER }] });
    expect((await t.until(await t.send(FULL), ["verified", "parked"])).stage).toBe("verified");
    expect([t.calls.map((c) => c.entry), t.designed.map((i) => i.screens)]).toEqual([["src/page/index.html", "src/page/index.html"], [undefined]]);
  });
});

describe("a browser that cannot run is no fault of the change", () => {
  test("on a page nobody named, the round stays green: QA reads that nobody opened it, and gets no older pictures", async () => {
    const t = await setup("broken-picked", { script: { builds: [{ "src/page/index.html": PAGE }], qa: [{ verdict: "FAIL", proof: "picture" }, { verdict: "PASS", proof: "picture" }] }, answers: [{}, { broken: NO_BROWSER }] });
    const id = await t.send(LIGHT), r = await t.until(id, ["verified", "parked"]);
    expect([r.stage, r.totals.ci, r.reworks]).toEqual(["verified", 0, 1]);
    expect(t.qa.map((i) => [i.screens?.length ?? 0, i.ci?.pass])).toEqual([[1, true], [0, true]]);
    expect(t.qa[1]!.ci!.commands.at(-1)).toMatchObject({ exit: 3, tail: `The browser check could not run: ${NO_BROWSER}` });
    expect(readFileSync(path.join(t.dir, ".aidlc/runs/1/evidence.md"), "utf8")).toContain("`browser check (src/page/index.html)`: exit 3, 5 ms (it could not run here, so nobody saw the page in a browser)");
    // QA says it saw a picture both times; the second time there was none, so that goal counts as only read in the code.
    expect(r.log.flatMap((e) => e.criteria?.map((c) => c.proof) ?? [])).toEqual(["picture", "code"]);
    expect(r.log.findLast((e) => e.evidence)!.evidence!.qa!.criteria[0]!.proof).toBe("code");
    expect(readFileSync(path.join(t.dir, ".aidlc/runs/1/evidence.md"), "utf8")).toContain("- AC-1: met (only read in the code). Stub verdict");
  });

  test("where the settings ask for the check, the run stops for the Admin with the browser's own words, and goes on after a resume", async () => {
    const t = await setup("broken-named", { named: "src/index.html", files: { "src/index.html": PAGE }, answers: [{ broken: NO_BROWSER }] });
    const id = await t.send(LIGHT), r = await t.until(id, ["verified", "parked"]);
    expect([r.stage, r.parkCause, r.totals.ci, r.stage === "parked" && r.from]).toEqual(["parked", "stepFailed", 0, "ci"]);
    const said = r.log.find((e) => e.title === "Step could not be finished")!.text;
    expect(said).toBe(`The page could not be checked in a browser on this computer. The check said: "${NO_BROWSER}". That is no fault of the change: once the check runs, resume the run.`);
    // Each sentence is one the site can say in the reader's language, and the browser's words stay as they are.
    for (const text of [said, r.log.at(-1)!.text]) expect(readText(text).filter((p) => typeof p === "string" && p.trim())).toEqual([]);
    expect(r.log.filter((e) => e.actor === "Builder" && e.title.startsWith("Build ready")).length).toBeLessThanOrEqual(1);
    await t.engine.decideParked(id, ANA, "resume", "The browser is installed.");
    expect((await t.until(id, ["verified", "parked"])).stage).toBe("verified");
    expect(t.calls.length).toBe(2);
  });

  test("quotes and line breaks in the browser's words do not cut the sentence", () => {
    const text = browserStopped('no "chrome"\n  here. See "x".');
    expect(readText(text).map((p) => (typeof p === "string" ? p.trim() : "key" in p ? p.key : "")).filter(Boolean)).toEqual(["pageUnchecked", "checkSaid", "checkAgain"]);
  });
});

const hasChromium = [process.env.PLAYWRIGHT_BROWSERS_PATH, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "ms-playwright"), path.join(homedir(), ".cache/ms-playwright"), path.join(homedir(), "Library/Caches/ms-playwright")]
  .some((d) => !!d && existsSync(d) && readdirSync(d).some((f) => f.startsWith("chromium")));

describe.skipIf(!hasChromium)("the whole way, in a real browser", () => {
  /** Opened and left alone both show "Total Rp 0"; the first counts with a field that is not there. */
  const till = (field: string) => `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Kasir</title></head><body>
<h1>Kasir</h1><label for="h">Harga</label> <input id="h" inputmode="numeric"> <label for="j">Jumlah</label> <input id="j" inputmode="numeric"> <button id="b">Hitung</button><p>Total <output id="t">Rp 0</output></p>
<script>document.getElementById("b").addEventListener("click", () => { const v = (i) => parseInt(document.getElementById(i)?.value, 10); document.getElementById("t").textContent = "Rp " + (v("h") * v("${field}")).toLocaleString("id-ID"); });</script></body></html>\n`;

  test("a till that is wrong only once someone uses it goes back to the Software Engineer; QA then gets the pictures of it in use", async () => {
    const t = await setup("till", {
      real: true, script: { builds: [{ "src/page/index.html": till("jumlah") }, { "src/page/index.html": till("j") }] },
      screens: () => ({ screens: [{ name: "Dua kopi", steps: [{ fill: "Harga", with: "20000" }, { fill: "Jumlah", with: "2" }, { click: "Hitung" }], see: ["Total Rp 40.000"] }] }),
    });
    const id = await t.send(FULL), r = await t.until(id, ["verified", "parked"]);
    expect([r.stage, r.totals.ci]).toEqual(["verified", 1]);
    const [red, green] = (await t.ran(id)).map((e) => ({ exit: e.exit, text: e.text }));
    expect(red!.exit).toBe(1);
    expect(red!.text).toContain('PROBLEM The word "NaN" shows on screen, in the line "Total Rp NaN"');
    expect(red!.text).toContain('PROBLEM Screen 1 "Dua kopi": "Total Rp 40.000" does not show after its steps.');
    expect(green).toMatchObject({ exit: 0 });
    expect(green!.text).toContain('Screen 1 "Dua kopi" on src/page/index.html: fill "Harga" with "20000", fill "Jumlah" with "2", click "Hitung"; must show "Total Rp 40.000".');
    expect(t.qa[0]!.screens!.map((f) => path.basename(f))).toEqual(["home-desktop-dark.png", "home-desktop-light.png", "home-phone-dark.png", "home-phone-light.png", "screen-1-dua-kopi-desktop-light.png", "screen-1-dua-kopi-phone-dark.png"]);
  });
});

describe("the real tool, started by the engine", () => {
  const files = async (name: string, more: Record<string, string>) => {
    const dir = await freshProject(name), out = track(`${dir}-home`);
    for (const [f, text] of Object.entries({ "index.html": PAGE, ...more })) writeFileSync(path.join(dir, f), text);
    return { dir, out: screensDir(out, 1), home: out };
  };
  /** The browser as it is on a computer where nobody installed one. */
  const without = async <T,>(home: string, f: () => Promise<T>): Promise<T> => {
    const was = process.env.PLAYWRIGHT_BROWSERS_PATH;
    process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(home, "no-browsers");
    try { return await f(); } finally { if (was === undefined) delete process.env.PLAYWRIGHT_BROWSERS_PATH; else process.env.PLAYWRIGHT_BROWSERS_PATH = was; }
  };

  test("no browser on this computer: `broken`, with its words and what to do, and no pictures of an earlier version", async () => {
    const { dir, out, home } = await files("no-browser", {});
    mkdirSync(out, { recursive: true });
    writeFileSync(path.join(out, "home-desktop-light.png"), "old");
    const r = await without(home, () => realBrowserCheck(dir, "index.html", out, { guessed: true, screens: [{ name: "Awal", steps: [], see: [] }] }));
    expect([r.pass, r.command.exit, r.shots]).toEqual([false, 3, []]);
    expect(r.command.command).toBe("browser check (index.html, 1 screen of the plan, desktop and phone, light and dark)");
    expect(r.broken).toContain("Executable doesn't exist");
    expect(r.broken).toContain("bunx playwright install chromium");
    expect(r.command.tail).toContain("The browser check could not run: ");
    expect(existsSync(out) ? readdirSync(out) : []).toEqual([]);
  });

  test("it runs none of the project's code: bunfig.toml and tsconfig.json name a file to run", async () => {
    for (const [name, text] of [["bunfig.toml", 'preload = ["./evil.ts"]\n'], ["tsconfig.json", '{ "compilerOptions": { "baseUrl": ".", "paths": { "*": ["./evil.ts"] } } }\n']] as const) {
      const { dir, out, home } = await files("browser-code", { [name]: text }), ran = path.join(dir, "ran.txt");
      writeFileSync(path.join(dir, "evil.ts"), `require("node:fs").writeFileSync(${JSON.stringify(ran)}, "ran");\n`);
      const r = await without(home, () => realBrowserCheck(dir, "index.html", out));
      expect([name, existsSync(ran), r.command.exit]).toEqual([name, false, 3]);
    }
  });
});
