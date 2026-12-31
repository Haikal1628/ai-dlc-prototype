import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import type { SecurityFixes } from "@starterkit/shared/aidlc/security-check";
import type { SecurityCheckDto, SecurityFindingDto, SecurityReportDto } from "@starterkit/shared/contracts/aidlc-security";
import { CheckResult } from "./check-result";
import CodeCompare from "./code-compare";
import FixedFindings from "./fixed-findings";
import { both, html } from "./render.test-util";

// PRD 19.9: the report to choose from, what a request made from it says, and the code before and after.
const f = (id: string, level: SecurityFindingDto["level"], more: Partial<SecurityFindingDto> = {}): SecurityFindingDto => ({
  id, keys: [], level, kind: "code", title: `Finding ${id}`, effect: "What it does.", fix: "How to fix it.", places: [{ file: `src/${id}.ts`, line: 3, commit: null }], morePlaces: 0,
  source: "scanner", tool: "Semgrep", refs: ["CWE-89"], library: null, needs: null, exempted: false, reviewed: true, ...more,
});
const report = (findings: SecurityFindingDto[], more: Partial<SecurityReportDto> = {}) => ({
  v: 1, language: "en", branch: "main", commit: "a".repeat(40), files: 9, findings, dismissed: [], unchecked: [], exceptions: [], scans: [], reviewed: true, leftOut: { findings: 0, dismissed: 0, unchecked: 0, exceptions: 0 }, ...more,
}) as SecurityReportDto;
const check = (more: Partial<SecurityCheckDto> = {}) => ({
  id: "c1", name: "Shop", target: { kind: "project" }, kinds: ["code", "secret", "library"], state: "done", codeMoved: false, fixes: [],
  can: { fix: true, fixBlock: null, fixBy: [], again: true, remove: true }, ...more,
}) as unknown as SecurityCheckDto;
const ticks = (s: string) => [...s.matchAll(/role="checkbox" aria-checked="(\w+)"/g)].map((m) => m[1]);

describe("a check's report (K-4)", () => {
  it("Medium and up are ticked, Low is not, and one already sent says where instead of a tick", () => {
    const fixes = [{ runId: "r1", spaceId: "s", projectId: "p", number: 14, findings: ["F-1"], byHand: [] as string[], done: false, closed: false }];
    const s = html(h(CheckResult, { check: check({ fixes }), report: report([f("F-1", "Critical"), f("F-2", "Medium"), f("F-3", "Low")]) }));
    expect(ticks(s)).toEqual(["true", "false"]);
    expect(s).toMatch(/href="\/aidlc\/requests\/r1[^"]*"/);
  });
  it("a request that ended without the fix frees its findings again", () => {
    const fixes = [{ runId: "r1", spaceId: "s", projectId: "p", number: 14, findings: ["F-1"], byHand: [] as string[], done: false, closed: true }];
    expect(ticks(html(h(CheckResult, { check: check({ fixes }), report: report([f("F-1", "Critical")]) })))).toHaveLength(1);
  });
  it("one only a person can close stays open on the report, also when its request is in the app", () => {
    const fixes = [{ runId: "r1", spaceId: "s", projectId: "p", number: 14, findings: ["F-1", "F-2"], byHand: ["F-1"], done: true, closed: false }];
    const s = html(h(CheckResult, { check: check({ fixes }), report: report([f("F-1", "Critical"), f("F-2", "High")]) }));
    expect([s.match(/still open/g)?.length, s.match(/already in the app/g)?.length, s.match(/Fixed in request/g)?.length]).toEqual([1, 1, 1]);
    expect(s).toContain("take it out of git and replace the keys");
  });
  it("nothing found is never called safe, and what was not looked at is said first", () => {
    const { en, id } = both(h(CheckResult, { check: check(), report: report([], { unchecked: [{ step: "code", why: "notInstalled", what: "Semgrep", files: null }] }) }));
    expect(en).toContain("Semgrep");
    expect(en.indexOf("Semgrep")).toBeLessThan(en.indexOf("Findings"));
    expect(id).toContain("bukan jaminan");
  });
});

describe("a request made from a report (K-4, K-6)", () => {
  it("names what it fixes, what a person still has to do, and what is gone already", () => {
    const fixes = { check: "c1", commit: "a", findings: [f("F-1", "High", { needs: "rotateSecret" }), { ...f("F-2", "High", { needs: "rotateSecret" }), gone: true }] } as SecurityFixes;
    const s = html(h(FixedFindings, { fixes }));
    expect(s).toContain("src/F-1.ts:3");
    expect(s).toContain("no longer in the code");
    expect(s.match(/data-slot="icon"|<svg/g)).toHaveLength(1);
    expect(s).toContain('href="/aidlc/security/c1"');
  });
  it("one in a file no agent may change is said to be open and a person's to do, never fixed", () => {
    const s = html(h(FixedFindings, { fixes: { check: "c1", commit: "a", findings: [{ ...f("F-1", "High"), byHand: true }, f("F-2", "High")] } as SecurityFixes }));
    expect(s.match(/AI does not change this file/g)).toHaveLength(1);
  });
  it("offers no way to a check the viewer may not read", () => {
    expect(html(h(FixedFindings, { fixes: { check: "c1", commit: "a", findings: [f("F-1", "High")] } as SecurityFixes, open: false }))).not.toContain("/aidlc/security/");
  });
});

describe("the code before and after (K-3)", () => {
  const PATCH = "@@ -1,2 +1,2 @@\n const a = 1;\n-old(<b>);\n+fresh();";
  const text = (s: string) => s.replace(/<[^>]+>/g, "");
  it("both sides, as text only, with the finding this file's change is for", () => {
    const fixes = { check: "c1", commit: "a", findings: [f("F-1", "High")] } as SecurityFixes;
    const s = html(h(CodeCompare, { changes: [{ path: "src/F-1.ts", added: 1, removed: 1, patch: PATCH }], fixes }));
    expect(s.match(/data-line="ctx"/g)).toHaveLength(2);
    expect([s.match(/data-line="del"/g)?.length, s.match(/data-line="add"/g)?.length]).toEqual([1, 1]);
    expect(s).not.toContain("<b>");
    expect(text(s)).toContain("old(&lt;b&gt;);");
    expect(s).toContain("Finding F-1");
  });
  it("a file whose change is not kept says so, and no total is claimed", () => {
    const s = html(h(CodeCompare, { changes: [{ path: ".env.example", added: null, removed: null, patch: null }] }));
    expect(s).not.toContain("data-line");
    expect(text(s)).not.toMatch(/\d+ lines/);
  });
});
