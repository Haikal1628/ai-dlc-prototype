import { describe, expect, it } from "vitest";
import { FixFindingsBody, NewSecurityCheckBody, SecurityReportDto } from "../contracts/aidlc-security";
import { countLevels, dangerous, nothingFound, preselected, type CheckFinding, type SecurityReport } from "./security-check";

const finding = (over: Partial<CheckFinding> = {}): CheckFinding => ({
  id: "F-1", keys: ["k1"], level: "High", kind: "code", title: "Search words go straight into the database command", effect: "Anyone can read all data.", fix: "Pass the words as a value.",
  places: [{ file: "src/search.ts", line: 4, commit: null }], morePlaces: 0, source: "scanner", tool: "Semgrep", refs: ["CWE-89"], library: null, needs: null, exempted: false, reviewed: true, ...over,
});
const report = (over: Partial<SecurityReport> = {}): SecurityReport => ({
  v: 1, language: "id", branch: "master", commit: "a".repeat(40), files: 3, findings: [finding()], dismissed: [], leftOut: countLevels([]), unchecked: [], exceptions: [], scans: [], ...over,
});

describe("a security report", () => {
  it("is the same shape in the contract", () => expect(SecurityReportDto.parse(report())).toEqual(report()));
  it("counts High and Critical as dangerous", () => expect(dangerous(countLevels([finding(), finding({ level: "Critical" }), finding({ level: "Low" })]))).toBe(2));
  it("ticks Medium and up, never one without a fix or one already sent", () => {
    expect((["Low", "Medium", "High", "Critical"] as const).map((level) => preselected({ level, needs: null }))).toEqual([false, true, true, true]);
    expect(preselected({ level: "Critical", needs: "noFixYet" })).toBe(false);
    expect(preselected({ level: "Critical", needs: "rotateSecret" })).toBe(true);
    expect(preselected({ level: "High", needs: null }, true)).toBe(false);
  });
  it("is clean only when everything was looked at", () => {
    expect(nothingFound(report({ findings: [] }))).toBe("clean");
    expect(nothingFound(report({ findings: [], unchecked: [{ step: "code", why: "notInstalled", what: "Semgrep", files: null }] }))).toBe("partly");
    expect(nothingFound(report({ findings: [], leftOut: { Low: 1, Medium: 0, High: 0, Critical: 0 } }))).toBe("found");
  });
});

describe("what a person sends", () => {
  const projectId = "0197f000-0000-7000-8000-000000000001";
  it("checks one thing: a project, or an address", () => {
    expect(NewSecurityCheckBody.safeParse({ projectId, language: "id" }).success).toBe(true);
    expect(NewSecurityCheckBody.safeParse({ location: "https://github.com/a/b", language: "en" }).success).toBe(true);
    expect(NewSecurityCheckBody.safeParse({ language: "id" }).success).toBe(false);
    expect(NewSecurityCheckBody.safeParse({ projectId, location: "D:/x", language: "id" }).success).toBe(false);
  });
  it("chooses one or more kinds, each once; none named is all of them", () => {
    for (const kinds of [["code"], ["code", "secret", "library"]]) expect(NewSecurityCheckBody.safeParse({ projectId, language: "id", kinds }).success).toBe(true);
    for (const kinds of [[], ["code", "code"], ["xss"]]) expect(NewSecurityCheckBody.safeParse({ projectId, language: "id", kinds }).success).toBe(false);
  });
  it("chooses findings once each, by their id", () => {
    expect(FixFindingsBody.safeParse({ findings: ["F-1", "F-2"] }).success).toBe(true);
    for (const findings of [[], ["F-1", "F-1"], ["D-1"], ["x"]]) expect(FixFindingsBody.safeParse({ findings }).success).toBe(false);
  });
});
