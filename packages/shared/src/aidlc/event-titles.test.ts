import { describe, expect, it } from "vitest";
import { eventFlows } from "./event-flows.test-util";
import { EVENT_TITLES, parseTitle, type EventTitleKey } from "./event-titles";

/**
 * Event titles from the write side (design ruling on W1): every transition that writes a title is driven here, through
 * parks, reroutes, effects and budget and system stops, and every title written must have an entry. The engine's own
 * titles are driven in apps/engine (event-titles-engine.test.ts). Then every entry must have been written by one of them.
 */
/** Written outside the run rules: by the engine (driven in apps/engine) and by the demo seed (checked in apps/api). */
const ENGINE_ONLY: EventTitleKey[] = ["stepStarted", "appliedToBranch", "gatePassed", "gateRefused", "photosPlaced", "testsRetired", "structureRecorded", "phoneApp", "appFilesAside", "appFilesBack", "appFilesStay", "edited", "ran", "didNotRun", "queued", "handoff", "autoTestsLocked", "demoData", "pushed", "pushFailed", "pushOff", "pushAsked", "pushHeld", "tookSource", "tasksUpdated", "findingsAgain"]; // pushOff, tookSource: the worker's send to and take from the source (source-push.ts)

describe("event titles", () => {
  const titles = [...new Set(eventFlows().flatMap((r) => r.log.map((e) => e.title)))].sort();
  it("every title the run rules write has an entry", () => {
    expect(titles.filter((t) => !parseTitle(t))).toEqual([]);
  });
  it("every entry but the engine's own is written by some transition (no dead entry)", () => {
    const seen = new Set(titles.map((t) => parseTitle(t)!.key));
    expect((Object.keys(EVENT_TITLES) as EventTitleKey[]).filter((k) => !seen.has(k) && !ENGINE_ONLY.includes(k))).toEqual([]);
  });
  it("parameters come out as written", () => {
    expect(parseTitle("CI failed (1/2)")).toEqual({ key: "ciFailed", params: { n: "1", max: "2" } });
    expect(parseTitle("Triage: light path, risk Medium")).toEqual({ key: "triage", params: { path: "light", risk: "Medium" } });
    expect(parseTitle("The question escalated")).toEqual({ key: "escalated", params: { gate: "The question" } });
    expect(parseTitle("Ran bun test")).toEqual({ key: "ran", params: { command: "bun test" } });
    expect(parseTitle("Did not run flutter test")).toEqual({ key: "didNotRun", params: { command: "flutter test" } });
  });
  it("matches whole titles only, a parameter only its own kind of value", () => {
    for (const t of ["CI green.", "Merged into main", "QA verdict: MAYBE", "CI failed (one/2)", "Triage: medium path, risk Medium", "G3 escalated", " Merged"]) {
      expect(parseTitle(t), t).toBeNull();
    }
  });
});
