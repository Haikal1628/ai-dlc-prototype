// "Fix selected" (PRD 19.9, K-4): what a request made from a report carries and how it reads. No database.
import type { FixFinding, SecurityReport } from "@starterkit/shared/aidlc/security-check";
import { describe, expect, it } from "bun:test";
import { chosen, requestWords } from "../../security-fix";

const finding = (n: number, title = `Finding ${n}`): FixFinding => ({
  id: `F-${n}`, keys: [`k${n}`], level: "High", kind: "code", title, effect: "e", fix: "f", places: [{ file: "src/a.ts", line: n, commit: null }], morePlaces: 0, tool: "Semgrep", refs: [], library: null, needs: null,
});
const report = { language: "en", commit: "c".repeat(40), findings: [1, 2, 3].map((n) => ({ ...finding(n), source: "scanner", reviewed: true, exempted: false })) } as unknown as SecurityReport;

describe("a request made from a report", () => {
  it("carries the ticked findings in the report's order, and nothing the report does not have", () => {
    expect(chosen({ id: "x", report }, ["F-3", "F-1"])).toEqual({ check: "x", commit: report.commit, findings: [finding(1), finding(3)] });
    expect(() => chosen({ id: "x", report }, ["F-1", "F-9"])).toThrow();
    expect(() => chosen({ id: "x", report: null }, ["F-1"])).toThrow();
  });
  it("one finding gives the title, several give their number", () => {
    expect(requestWords("en", [finding(1, "The search is open")]).title).toBe("Fix a security weakness: The search is open");
    expect(requestWords("id", [finding(1), finding(2)])).toEqual({ title: "Perbaiki 2 temuan keamanan", text: "Perbaiki temuan dari laporan keamanan ini, tanpa mengubah hal lain:\n- F-1: Finding 1 (src/a.ts:1)\n- F-2: Finding 2 (src/a.ts:2)" });
  });
  it("fifty long titles still fit a request, and the ones left out of the words are counted", () => {
    const w = requestWords("en", Array.from({ length: 50 }, (_, n) => finding(n + 1, "x".repeat(300)))), shown = w.text.split("\n").filter((l) => l.startsWith("- F-")).length;
    expect(w.text.length).toBeLessThanOrEqual(2_000);
    expect(shown).toBeGreaterThan(5);
    expect(w.text).toEndWith(`- and ${50 - shown} more that this request carries`);
    expect(requestWords("en", [finding(1, "x".repeat(300))]).title.length).toBeLessThanOrEqual(120);
  });
});
