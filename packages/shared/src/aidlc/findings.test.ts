import { describe, expect, it } from "vitest";
import { EVENT_SCHEMA_VERSION, parseEvent } from "./events";
import { FINDINGS_MAX, FINDING_ADVICE_MAX, FINDING_TITLE_MAX, findingList } from "./findings";

// PRD 0.62: the Security Engineer's findings ride on its event, redacted and capped, so See the work can show them in words.
describe("findingList: the findings as the log carries them", () => {
  it("keeps level, title, file and advice; masks secrets the way the log does", () => {
    const out = findingList([
      { level: "Medium", title: "Export ignores who is asking", file: "src/export.ts", advice: "Pass the viewer's company, as the list does." },
      { level: "Low", title: "Token in a comment", advice: "Remove secret=abc123 from the comment." },
    ]);
    expect(out[0]).toEqual({ level: "Medium", title: "Export ignores who is asking", file: "src/export.ts", advice: "Pass the viewer's company, as the list does." });
    expect(out[1]!.file).toBeUndefined();
    expect(out[1]!.advice).not.toContain("abc123");
  });
  it("caps titles at 200, advice at 600 and the list at 20", () => {
    expect([FINDING_TITLE_MAX, FINDING_ADVICE_MAX, FINDINGS_MAX]).toEqual([200, 600, 20]);
    const many = Array.from({ length: 25 }, (_, i) => ({ level: "Low" as const, title: "t".repeat(300) + i, advice: "a".repeat(900) }));
    const out = findingList(many);
    expect(out).toHaveLength(20);
    expect(out[0]!.title.length).toBe(200);
    expect(out[0]!.advice.length).toBe(600);
  });
});

describe("parseEvent: findings (PRD 0.62)", () => {
  const base = { run: 1, seq: 9, at: 1, actor: "Security", kind: "step", title: "Security review done", text: "", policyVersion: "p1", source: "agent", basis: "narrative" };
  const f = { level: "Low", title: "Spreadsheet formula in a cell", file: "src/csv.ts", advice: "Prefix a quote mark." };
  it("parses on v4", () => {
    expect(EVENT_SCHEMA_VERSION).toBe(4);
    expect(parseEvent({ ...base, v: 4, findings: [f] })?.findings).toEqual([f]);
    expect(parseEvent({ ...base, v: 4, findings: [] })?.findings).toEqual([]);
  });
  it("refused on an older line", () => {
    expect(parseEvent({ ...base, v: 3, findings: [f] })).toBeNull();
  });
  it("refused on a bad shape or past the caps", () => {
    expect(parseEvent({ ...base, v: 4, findings: "x" })).toBeNull();
    expect(parseEvent({ ...base, v: 4, findings: [{ ...f, level: "Severe" }] })).toBeNull();
    expect(parseEvent({ ...base, v: 4, findings: [{ ...f, title: 3 }] })).toBeNull();
    expect(parseEvent({ ...base, v: 4, findings: [{ ...f, file: 3 }] })).toBeNull();
    expect(parseEvent({ ...base, v: 4, findings: [{ ...f, title: "t".repeat(201) }] })).toBeNull();
    expect(parseEvent({ ...base, v: 4, findings: [{ ...f, advice: "a".repeat(601) }] })).toBeNull();
    expect(parseEvent({ ...base, v: 4, findings: Array.from({ length: 21 }, () => f) })).toBeNull();
  });
});
