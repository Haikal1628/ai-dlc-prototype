import { describe, expect, it } from "vitest";
import type { AidlcRequestRowDto } from "@starterkit/shared/contracts/aidlc";
import { makeEvent, type EventInput } from "@starterkit/shared/aidlc/events";
import { progressBlock } from "@starterkit/shared/aidlc/qa-progress";
import type { RunState } from "@starterkit/shared/aidlc/run";
import { getT } from "./i18n";
import type { TermBlock } from "./live-activity";
import { atOther, elsewhereMonitors, elsewhereOf, freshRows, monitorsOf, rackOf, withElsewhere, wrapParts, type Monitor, type MonitorWork, type Row } from "./office-monitor";
import { atCi, atG1, atQa, building, designing, green, start, tell, verified } from "./office-story.test-util";

const t = getT("en"), id = getT("id");
/** The run's own log, then these events after it. */
const work = (run: RunState, more: (Partial<EventInput> & Pick<EventInput, "actor">)[] = [], blocks: string[] = [], fields: string | null = null): MonitorWork => {
  const log = [...tell(run).log];
  for (const x of more) log.push(makeEvent({ run: run.id, seq: log.length + 1, at: 1000 + log.length, kind: "step", title: "Step", text: "", policyVersion: "p", ...x }));
  return { run, log, blocks: blocks.map((b, i): TermBlock => { const [head = "", ...lines] = b.split("\n"); return { seq: i + 1, head, lines, at: 9_000 + i } as TermBlock; }), fields };
};
const started = (actor: string, attempt = 1) => ({ actor: "Orchestrator" as const, title: "Step started", text: `${actor}, attempt ${attempt}.` });
const words = (r: Row) => r.parts.map((p) => p.text).join("");
const lines = (m: Monitor | undefined) => m!.rows.map(words);
const PATCH = "@@ -1,2 +1,3 @@\n import x from \"./x\";\n-const a = 1;\n+const a = 2;\n+const b = 3;";
const planned = (r: RunState): RunState => ({ ...r, baselineVersion: "v1", planSummary: { version: "v1", build: "A date filter.", criteria: ["The list shows the dates", "An empty range says so"], notIncluded: [], fields: ["frontend"] } });

describe("the Software Engineer's screens (§12.12.7a, M4 and M5)", () => {
  it("the file being typed, line by line with its number and colours, the field of work, and the files beside it", () => {
    const [code] = monitorsOf(t, "builder", work(building(), [started("Builder"), { actor: "Builder", kind: "edit", title: "Edited", file: "src/api/list.ts", patch: PATCH }],
      ["Writing src/page.tsx\n+ export const page = 1;", "Writing src/page.tsx (from line 2)\n+ // done"], "Screens"))!;
    expect(code).toMatchObject({ look: "code", title: "src/page.tsx", side: "Screens", typing: true, live: true, at: "end" });
    expect(code!.rows.map((r) => [r.no, r.band, words(r)])).toEqual([[1, "add", "export const page = 1;"], [2, "add", "// done"]]);
    expect(code!.rows[0]!.parts[0]).toEqual({ text: "export", ink: "keyword" });
    expect(code!.files).toEqual([{ name: "list.ts", on: false }, { name: "page.tsx", on: true }]);
  });
  it("nothing typed now: its latest change as the log has it, opened at the first changed line", () => {
    const [code] = monitorsOf(t, "builder", work(building(), [{ actor: "Builder", kind: "edit", title: "Edited", file: "src/list.ts", patch: PATCH }]))!;
    expect(code).toMatchObject({ title: "src/list.ts", at: 0 });
    expect(code!.typing).toBeUndefined();
    expect(code!.rows.map((r) => [r.no, r.band])).toEqual([[undefined, undefined], [1, undefined], [2, "del"], [2, "add"], [3, "add"]]);
  });
  it("a change without lines says so, with why; no change yet says that", () => {
    expect(lines(monitorsOf(t, "builder", work(building(), [{ actor: "Builder", kind: "edit", title: "Edited", file: "logo.png" }]))![0])[0]).toBe("This change has no line view.");
    expect(lines(monitorsOf(t, "builder", work(building()))![0])).toEqual([t("work.editor.empty")]);
  });
  it("the terminal: the task it is on, what it does now without the typed lines, and what the engine hid named in words", () => {
    const tasks = { actor: "Builder" as const, title: "Plan task", tasks: [{ title: "Add the field", done: true }, { title: "Show the filter", done: false }] };
    const term = monitorsOf(t, "builder", work(building(), [started("Builder"), tasks], ["Running bun test\n12 pass", "Writing src/page.tsx\n+ secret line"]))![1]!;
    expect(term.look).toBe("term");
    expect(term.title).toContain("Show the filter");
    expect(lines(term)).toContain("❯ Running bun test");
    expect(lines(term).join("\n")).not.toContain("secret line");
  });
  it("with no live activity: the commands the system ran, with their exit code and time", () => {
    const term = monitorsOf(t, "builder", work(building(), [{ actor: "Builder", kind: "command", title: "Ran", command: "bun test", exit: 1, ms: 1200, text: "1 fail" }]))![1]!;
    expect(term.rows[0]).toMatchObject({ end: { text: "exit 1 · 1,200 ms", ink: "fail" } });
    expect(lines(term)).toEqual(["❯ bun test", "1 fail"]);
  });
});

describe("the document roles' screens (M8)", () => {
  const doc = { actor: "Planner" as const, kind: "edit" as const, title: "Edited", file: ".aidlc/7/spec.md", doc: "# Spec\n## Goals\n- Filter by date\n## Risks\n" };
  it("the document as text: headings, list items, and a part with nothing in it named", () => {
    const [page] = monitorsOf(t, "planner", work(start(), [doc]))!;
    expect(page).toMatchObject({ look: "doc", title: t("work.doc.spec") });
    expect(lines(page)).toEqual(["Spec", "Goals", "•  Filter by date", "Risks", t("work.doc.unwritten")]);
  });
  it("the document being written now, with a cursor at its end", () => {
    const [page, beside] = monitorsOf(t, "planner", work(start(), [started("Planner"), doc], ["Writing .aidlc/7/plan.md\n+ # Plan\n+ - one"]))!;
    expect(page).toMatchObject({ title: t("work.doc.plan"), typing: true, at: "end" });
    expect(lines(page)).toEqual(["Plan", "•  one"]);
    expect(beside).toMatchObject({ look: "term", id: "activity" });
  });
  it("beside a finished plan: its goals; for the others their steps in plain words", () => {
    expect(lines(monitorsOf(t, "planner", work(planned(atG1())))![1])).toEqual(["The list shows the dates", "An empty range says so"]);
    const steps = monitorsOf(t, "architect", work(building()))![1]!;
    expect(steps.id).toBe("steps");
    expect(steps.rows.length).toBeGreaterThan(0);
  });
  it("the Designer's sketch is the picture it is; one that does not pass the check is never drawn", () => {
    const svg = (body: string) => ({ actor: "Designer" as const, kind: "edit" as const, title: "Edited", file: ".aidlc/7/sketch.svg", doc: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 50">${body}</svg>` });
    expect(monitorsOf(t, "designer", work(building(), [svg('<rect width="10" height="10"/>')]))![0]!.picture).toContain("<rect");
    const bad = monitorsOf(t, "designer", work(building(), [svg("<script>alert(1)</script>")]))![0]!;
    expect(bad.picture).toBeUndefined();
    expect(lines(bad)).toEqual([t("work.doc.unwritten")]);
  });
  it("a sketch being drawn is never read out as code: the terminal names it, and it is the picture once it is whole", () => {
    const draw = (body: string) => `Writing .aidlc/7/sketch.svg\n${body.split("\n").map((l) => `+ ${l}`).join("\n")}`, whole = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 50">\n<rect width="10" height="10"/>\n</svg>';
    const seen = (svg: string) => monitorsOf(t, "designer", work(designing(), [started("Designer")], ["Writing .aidlc/7/design.md\n+ # Screens\n+ One list.", draw(svg)]))!;
    const [page, beside] = seen(whole.slice(0, -7));
    expect(page!.picture).toBeUndefined();
    expect(lines(page)).toContain("One list.");
    expect(lines(beside)).toEqual(["❯ Writing .aidlc/7/design.md", "❯ Writing .aidlc/7/sketch.svg"]);
    const [drawn, now] = seen(whole);
    expect(drawn!.picture).toContain("<rect");
    expect(JSON.stringify(now)).not.toContain("<rect");
  });
});

describe("the QA Engineer's screen (M7)", () => {
  it("ticks each goal as QA tells it, and shows no verdict before there is one", () => {
    const [m] = monitorsOf(t, "qa", work(planned(atQa()), [started("QA")], [progressBlock(1, 1, true)]))!;
    expect(m).toMatchObject({ look: "check", side: t("work.qa.told", { n: 1, m: 2 }) });
    expect(m!.rows.map((r) => r.dot)).toEqual(["pass", "open"]);
    expect(m!.foot).toBeUndefined();
  });
  it("then met or not, each with its evidence, and the verdict in words", () => {
    const [m] = monitorsOf(t, "qa", work(planned(verified()), [{ actor: "QA", title: "QA verdict: FAIL", criteria: [{ criterion: "A", met: true, evidence: "test 1" }, { criterion: "B", met: false, evidence: "no total" }] }]))!;
    expect(m!.rows.map((r) => [r.dot, r.sub])).toEqual([["pass", "test 1"], ["fail", "no total"]]);
    expect(m!.foot).toEqual({ dot: "fail", text: "QA's result, Failed: A goal is not met, and it can be fixed." });
  });
});

describe("the Security Engineer's screen (M9)", () => {
  it("while it reviews: why, and what it reads; then its findings in plain words, worst first", () => {
    const edit = { actor: "Builder" as const, kind: "edit" as const, title: "Edited", file: "src/export.ts", patch: PATCH };
    const [now] = monitorsOf(t, "security", work(green(), [edit, started("Security")]))!;
    expect(lines(now)).toEqual([t("work.sec.why.highRiskPath"), "src/export.ts"]);
    const [done] = monitorsOf(t, "security", work(atQa(), [edit, { actor: "Security", title: "Security review: work sent back", security: { counts: { Low: 1, Medium: 1, High: 0, Critical: 0 }, returned: true },
      findings: [{ level: "Low", title: "Formula in a cell", advice: "Prefix a quote." }, { level: "Medium", title: "Export ignores who asks", file: "src/export.ts", advice: "Pass the company." }] }]))!;
    expect(done!.rows.map((r) => [words(r), r.dot, r.sub])).toEqual([["Medium: Export ignores who asks", "warn", "src/export.ts · Pass the company."], ["Low: Formula in a cell", "open", "Prefix a quote."]]);
  });
});

describe("who shows what", () => {
  it("an agent that has done nothing on this run has no screen of it: the wallpaper stays", () => {
    expect(monitorsOf(t, "qa", work(building()))).toBeNull();
    expect(monitorsOf(t, "security", work(building()))).toBeNull();
  });
  it("one that is done keeps its last work, without a cursor, and never shows another's activity", () => {
    const [page, beside] = monitorsOf(t, "designer", work(building(), [started("Builder")], ["Running bun test\n12 pass"]))!;
    expect([page!.live, page!.typing, beside!.live].some(Boolean)).toBe(false);
    expect(JSON.stringify([page, beside])).not.toContain("bun test");
  });
  it("nobody works on the request: the last work stays, nothing is typed", () => {
    const w = { ...work(building(), [], ["Running bun test"]), held: true };
    for (const m of monitorsOf(t, "builder", w) ?? []) expect([m.live, m.typing ?? false]).toEqual([false, false]);
  });
  it("one at work with nothing recorded says it just started, in both languages", () => {
    const at = designing(), bare = { run: at, log: [], blocks: [] };
    expect(lines(monitorsOf(t, "designer", bare)![1])).toEqual([t("work.justStarted")]);
    expect(lines(monitorsOf(id, "designer", bare)![1])).toEqual([id("work.justStarted")]);
  });
});

describe("the rack's console (M6)", () => {
  const cmd = (command: string, exit: number, text = "") => ({ actor: "CI" as const, kind: "command" as const, title: "Ran", command, exit, ms: 900, text });
  it("each command with its exit code and time, a failed one with its last lines, and the round's result", () => {
    const run = atCi();
    const m = rackOf(t, work(run, [cmd("bun run lint", 0), cmd("bun test", 1, "ok\nExpected 2, got 3"), { actor: "CI", title: "CI red" }]).log, "fail", 3);
    expect(m.title).toBe("Round 1 of 3");
    expect(m.rows[0]).toMatchObject({ dot: "pass", end: { text: "exit 0 · 900 ms", ink: "mute" } });
    expect(m.rows[1]).toMatchObject({ dot: "fail", end: { ink: "fail" } });
    expect(lines(m)).toContain("Expected 2, got 3");
  });
  it("a round the log has not closed says what the run says of it", () => {
    expect(rackOf(t, work(atCi(), [cmd("bun test", 1)]).log, "fail", 3).side).toBe(t("work.ci.result.failed"));
  });
  it("a round cut off, with nobody at work: what it had so far, and never running", () => {
    const m = rackOf(t, work(atCi(), [cmd("bun test", 0)]).log, "off", 3), none = rackOf(t, work(atCi()).log, "off", 3);
    expect([m.side, m.live, m.typing]).toEqual([undefined, false, false]);
    expect(lines(m).join()).toContain("bun test");
    expect(lines(none)).toEqual(["Checks not run yet"]);
  });
  it("running with nothing back yet: one line that says so, with a cursor; never run: it says that", () => {
    expect(rackOf(t, work(atCi()).log, "run", 3)).toMatchObject({ typing: true, rows: [{ dot: "busy" }] });
    expect(lines(rackOf(t, work(building()).log, "off", 3))).toEqual(["Checks not run yet"]);
  });
});

describe("an agent at work on another request (M10)", () => {
  const row = (x: string, number: number, run: RunState) => ({ id: x, spaceId: `s-${x}`, number, title: `Request ${number}`, projectName: "Shop", run }) as unknown as AidlcRequestRowDto;
  it("is found by whose turn it is there; the run on screen and one that waits for a person count for nobody", () => {
    expect(elsewhereOf([row("a", 1, building()), row("b", 2, start()), row("c", 3, atG1()), row("d", 4, atQa()), row("e", 5, { ...building() })], "a"))
      .toEqual({ planner: expect.objectContaining({ runId: "b", number: 2 }), qa: expect.objectContaining({ runId: "d" }), builder: expect.objectContaining({ runId: "e" }) });
  });
  it("a request that waits for its turn has nobody at work", () => {
    const r = atQa(), queued = { ...r, log: [...r.log, { actor: "Orchestrator", title: "Queued", text: "Waiting.", at: 99 }] } as RunState;
    expect(elsewhereOf([row("d", 4, queued)], "a")).toEqual({});
  });
  it("shows at work at their desk only when this run has nothing for them", () => {
    const scene = tell(building()).scene, away = elsewhereOf([row("d", 4, atQa()), row("e", 5, building())], "a"), next = withElsewhere(scene, away);
    expect(atOther(scene, "qa")).toBe(true);
    expect(next.who.qa).toEqual({ place: "desk", doing: "work" });
    expect(next.who.builder).toBe(scene.who.builder);
    expect(withElsewhere(scene, {})).toBe(scene);
  });
  it("its screens name that request and show that run's activity", () => {
    const e = elsewhereOf([row("d", 4, atQa())], null).qa!;
    expect(elsewhereMonitors(t, "qa", e, [])).toMatchObject([{ title: "#4 Request 4", side: "Shop", rows: [{ parts: [{ text: t("work.justStarted") }] }] }]);
    const two = elsewhereMonitors(t, "builder", e, [{ seq: 1, head: "Running bun test", lines: [] } as unknown as TermBlock]);
    expect(two).toHaveLength(2);
    // beside it, what was asked for there
    expect(lines(two[0])).toEqual(["#4 Request 4", "New filter"]);
    expect(lines(two[1])).toEqual(["❯ Running bun test"]);
  });
});

describe("what appears one by one", () => {
  const m = (rows: string[], x: Partial<Monitor> = {}): Monitor => ({ look: "term", id: "a", title: "", rows: rows.map((s) => ({ parts: [{ text: s, ink: "ink" }] })), ...x });
  it("the lines after the old ones, also when the first are no longer kept", () => {
    expect(freshRows(m(["a", "b"]), m(["a", "b", "c", "d"]))).toEqual([2, 3]);
    expect(freshRows(m(["a", "b", "c"]), m(["b", "c", "d"]))).toEqual([2]);
    expect(freshRows(m(["a"]), m(["a"]))).toEqual([]);
    // the last line grew where it stands: only what came after it is new
    expect(freshRows(m(["a", "b"]), m(["a", "b more", "c"]))).toEqual([2]);
  });
  it("the goals that turned; never the first look or another page", () => {
    const goals = (d: ("open" | "pass")[]): Monitor => ({ look: "check", id: "g", title: "", rows: d.map((dot) => ({ dot, parts: [] })) });
    expect(freshRows(goals(["open", "open"]), goals(["open", "pass"]))).toEqual([1]);
    expect(freshRows(null, m(["a"]))).toEqual([]);
    expect(freshRows(m(["a"]), m(["a", "b"], { id: "b" }))).toEqual([]);
  });
});

describe("wrapParts", () => {
  const lens = (s: string) => s.length, flat = (l: ReturnType<typeof wrapParts>) => l.map((x) => x.map((p) => p.text).join(""));
  it("breaks at spaces, keeps each part's colour, and cuts a word wider than a line", () => {
    expect(flat(wrapParts([{ text: "one two ", ink: "ink" }, { text: "three", ink: "fail" }], 8, lens))).toEqual(["one two ", "three"]);
    expect(wrapParts([{ text: "a ", ink: "ink" }, { text: "b", ink: "fail" }], 8, lens)).toEqual([[{ text: "a ", ink: "ink" }, { text: "b", ink: "fail" }]]);
    expect(flat(wrapParts([{ text: "abcdefghij", ink: "ink" }], 4, lens))).toEqual(["abcd", "efgh", "ij"]);
    expect(wrapParts([], 4, lens)).toEqual([[]]);
  });
});
