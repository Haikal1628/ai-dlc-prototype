import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { eventFlows } from "@starterkit/shared/aidlc/event-flows.test-util";
import { EVENT_TEXTS, readText, type EventTextKey } from "@starterkit/shared/aidlc/event-texts";
import { describe, expect, it } from "vitest";
import { placeholders } from "./core";
import { GLOSSARY, termPattern } from "./glossary";
import { LOG_WORDS, ROSTER_WORDS } from "./log";

const rows = (Object.entries(LOG_WORDS) as [EventTextKey, { en?: string; id: string }][]).map(([key, w]) => ({ key, recorded: EVENT_TEXTS[key] as string, en: w.en ?? EVENT_TEXTS[key] as string, id: w.id, own: w.en }));
/** The agents' names come from the shared map, so a sentence may name one that its recorded English spelled out. */
const values = (s: string) => placeholders(s).filter((p) => p !== "planner" && p !== "builder");

/** The log's words live outside en.ts and id.ts (they load with the Activity tab), so the catalogs' rules are held here too. */
describe("the log's words", () => {
  it("keep every value the recorded sentence carries, in both languages", () => {
    for (const r of rows) {
      expect(values(r.en), r.key).toEqual(values(r.recorded));
      expect(placeholders(r.id), r.key).toEqual(placeholders(r.en));
    }
  });
  it("no gate code, no Goal Baseline, no internal agent name, no long dash", () => {
    const bad = /\bG[123]\b|Goal Baseline|\bPlanner\b|\bBuilder\b|\bApprovers?\b|check\(s\)|[\u2013\u2014]/;
    expect(rows.filter((r) => bad.test(r.en) || bad.test(r.id)).map((r) => r.key)).toEqual([]);
  });
  it("Indonesian is a translation and uses the glossary's forms", () => {
    expect(rows.filter((r) => r.en === r.id).map((r) => r.key)).toEqual([]);
    const avoided = GLOSSARY.flatMap((g) => g.avoid);
    expect(rows.flatMap((r) => avoided.filter((a) => termPattern(a).test(r.id.replace(/\{\w+\}/g, ""))).map((a) => `${r.key}: ${a}`))).toEqual([]);
    for (const w of Object.values(ROSTER_WORDS)) expect(w.id).not.toBe(w.en);
  });
  it("the demo's recorded run, from before several sentences were reworded, reads as words except its command output", () => {
    const lines = readFileSync(path.resolve(import.meta.dirname, "../../../../../api/src/db/seed/aidlc-e3-light.events.jsonl"), "utf8").split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l) as { title: string; text?: string });
    expect(lines.length).toBeGreaterThan(15);
    expect(lines.filter((e) => !e.title.startsWith("Ran ") && readText(e.text ?? "").some((p) => typeof p === "string" && p.trim())).map((e) => e.text)).toEqual([]);
  });
  it("`en` is given only where it differs from the recorded English", () => {
    expect(rows.filter((r) => r.own === r.recorded).map((r) => r.key)).toEqual([]);
  });
});

/**
 * A recorded sentence that is reworded stops being recognised and would show in English. The rules' own are driven
 * (event-texts.test.ts in packages/shared fails on one); what the engine, the API and the seed write must still stand in
 * their source, word for word.
 */
describe("every entry is still a sentence some writer records", () => {
  const ROOT = path.resolve(import.meta.dirname, "../../../../../..");
  const OLD_LOGS = new Set<EventTextKey>(["nextPlanOld", "checksRoundsOld", "whoDecidesOld", "mergedOld", "appliedOld", "planStructure"]);
  /** Put together from parts in the code: the parts to look for. */
  const PARTS: Partial<Record<EventTextKey, string[]>> = {
    queueProject: ["Waiting for its turn behind earlier requests ", "in this project"], queuePart: ["Waiting for its turn behind earlier requests ", "on this part of the app"],
    stagingSilent: ["did not answer", "The test server"], productionSilent: ["did not answer", "Production"], backSilent: ["Production did not answer as healthy after the rollback (", "no answer"],
  };
  const code = (dir: string) => readdirSync(path.join(ROOT, dir), { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts") && !/test|event-texts/.test(f)).map((f) => readFileSync(path.join(ROOT, dir, f), "utf8")).join("\n");
  // A template's values, a quote's escapes and a line continued in another string all break a sentence up in the source.
  const source = [code("packages/shared/src/aidlc"), code("apps/engine/src"), code("apps/api/src/modules/aidlc"), code("apps/api/src/db/seed")].join("\n").replace(/\\(["'`])/g, "$1");
  const pieces = (s: string) => s.replace("check(s)", "check{s}").split(/\{\w+\}/).flatMap((x) => x.split(/(?<=[.;:!?]) /)).map((x) => x.replace(/^[\s.,;:()"#$]+|[\s.,;:()"#$]+$/g, "")).filter((x) => x.length > 3);
  it("each entry no scenario reaches stands in the source", () => {
    const driven = new Set(eventFlows().flatMap((r) => r.log.flatMap((e) => readText(e.text).flatMap((p) => (typeof p !== "string" && "key" in p ? [p.key] : [])))));
    const written = rows.filter((r) => !driven.has(r.key) && !OLD_LOGS.has(r.key));
    expect(written.length).toBeGreaterThan(50);
    expect(written.flatMap((r) => (PARTS[r.key] ?? pieces(r.recorded)).filter((x) => !source.includes(x)).map((x) => `${r.key}: ${x}`))).toEqual([]);
  });
});
