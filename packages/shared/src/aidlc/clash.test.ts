import { describe, expect, it } from "vitest";
import { parseEvent, toEvents } from "./events";
import { logEvents } from "./store";
import { clashWarning, CLASH_MAX_FILES, CLASH_MAX_RUNS, newRun, plannedFiles, type RunState } from "./run";

/**
 * The early clash warning at G1 (kontrak-agent-0.79 section 4, pesanan B3): a plan that expects to change files another
 * active run of the project plans or already changed adds one event naming each such run and file. Nothing is blocked.
 */
const T = 1_700_000_000_000;
const atG1 = (): RunState => ({ ...newRun({ id: 7, title: "Add a total", text: "People want the total.", requester: "Rina", at: T }), stage: "g1" });

describe("plannedFiles: the files a plan names", () => {
  it("reads repository paths from the plan's text, once each, never the run's own folder or a folder", () => {
    const text = "Change `src/billing/total.ts` and src/billing/total.ts again.\n- [ ] T1 Add test/total.test.ts\nSee .aidlc/runs/7/plan.md and src/billing/.";
    expect(plannedFiles(text)).toEqual(["src/billing/total.ts", "test/total.test.ts"]);
  });
  it("leaves out words with a dot that are not paths: versions, sentences, addresses", () => {
    expect(plannedFiles("Use v1.2.3 here. Then e.g. this. See https://example.com/a/b.html and ./src/a.ts.")).toEqual(["src/a.ts"]);
  });
  it("reads a name with an accent or in another script whole, not up to its first such letter", () => {
    expect(plannedFiles("- [ ] T1 change `src/café.ts`, src/résumé/daftar.ts and `src/挨拶.ts`.")).toEqual(["src/café.ts", "src/résumé/daftar.ts", "src/挨拶.ts"]);
  });
  it("reads the folders a web framework routes by, and leaves out brackets that only stand around a path", () => {
    expect(plannedFiles("Change `src/app/(shop)/[id]/page.tsx`, `pages/[...slug].tsx`, `pages/[[...all]].tsx` and src/app/@modal/(.)photo/page.tsx."))
      .toEqual(["src/app/(shop)/[id]/page.tsx", "pages/[...slug].tsx", "pages/[[...all]].tsx", "src/app/@modal/(.)photo/page.tsx"]);
    expect(plannedFiles("The page (src/a.ts) and [src/b.ts](src/b.ts), src/c.ts(new), see [src/d.ts].")).toEqual(["src/a.ts", "src/b.ts", "src/c.ts", "src/d.ts"]);
  });
  it("a long line of path-like words is read at once", () => {
    const t0 = performance.now();
    plannedFiles(`src/${"a".repeat(40_000)}(${"[".repeat(5_000)}`);
    expect(performance.now() - t0).toBeLessThan(1_000);
  });
});

describe("clashWarning", () => {
  it("one event naming each other run and the files it shares, with the data for the plan card", () => {
    const r = clashWarning(atG1(), [{ run: 3, files: ["src/billing/total.ts"] }, { run: 5, files: ["src/a.ts", "src/b.ts"] }], T + 1);
    const e = r.log.at(-1)!;
    expect(e).toMatchObject({ actor: "Orchestrator", title: "Same files as another run", clash: [{ run: 3, files: ["src/billing/total.ts"] }, { run: 5, files: ["src/a.ts", "src/b.ts"] }] });
    expect(e.text).toBe("Run #3 also changes src/billing/total.ts. Run #5 also changes src/a.ts, src/b.ts. Nothing is blocked: you decide, and the merge still checks for a real conflict.");
    expect(r.stage).toBe("g1");
  });
  it("no overlap: nothing is added", () => {
    const r = atG1();
    expect(clashWarning(r, [], T)).toBe(r);
    expect(clashWarning(r, [{ run: 3, files: [] }], T)).toBe(r);
  });
  it("capped: at most CLASH_MAX_RUNS runs and CLASH_MAX_FILES files each, the rest counted", () => {
    const many = Array.from({ length: CLASH_MAX_RUNS + 2 }, (_, i) => ({ run: i + 1, files: Array.from({ length: CLASH_MAX_FILES + 3 }, (_, j) => `src/f${j}.ts`) }));
    const e = clashWarning(atG1(), many, T).log.at(-1)!;
    expect(e.clash).toHaveLength(CLASH_MAX_RUNS);
    expect(e.clash![0]!.files).toHaveLength(CLASH_MAX_FILES);
    expect(e.text).toContain("and 3 more");
    expect(e.text).toContain("2 more runs");
  });
  it("travels as an event and is read back; a malformed one is not read", () => {
    const r = clashWarning(atG1(), [{ run: 3, files: ["src/a.ts"] }], T);
    const ev = toEvents(r).at(-1)!;
    expect(ev.clash).toEqual([{ run: 3, files: ["src/a.ts"] }]);
    expect(parseEvent(JSON.parse(JSON.stringify(ev)))).toEqual(ev);
    expect(parseEvent({ ...ev, clash: [{ run: "3", files: ["src/a.ts"] }] })).toBeNull();
    expect(parseEvent({ ...ev, clash: [{ run: 3, files: "src/a.ts" }] })).toBeNull();
    expect(parseEvent({ ...ev, v: 3, clash: ev.clash })).toBeNull();
  });
  it("is stored with the event the engine and the API write (logEvents), so the G1 card can read it", () => {
    const r = clashWarning(atG1(), [{ run: 3, files: ["src/a.ts"] }], T);
    const { events } = logEvents({ run: r, seq: 0, logged: 0 } as Parameters<typeof logEvents>[0]);
    expect(events.at(-1)!.clash).toEqual([{ run: 3, files: ["src/a.ts"] }]);
    expect(events.slice(0, -1).every((e) => e.clash == null)).toBe(true);
  });
});
