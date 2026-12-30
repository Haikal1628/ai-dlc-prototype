import { describe, expect, it } from "vitest";
import { makeEvent, type EventInput, type RunEvent } from "@starterkit/shared/aidlc/events";
import { securityView } from "./security-model";
import { workSummary } from "./work-model";

let seq = 0;
const ev = (x: Partial<EventInput> & Pick<EventInput, "actor">): RunEvent =>
  makeEvent({ run: 1, seq: ++seq, at: seq * 1000, kind: "step", title: "Step", text: "", policyVersion: "p1", ...x });
const PATCH = "@@ -1,1 +1,2 @@\n a\n+b";
const roster = (reason: "highRiskPath" | "awaitsDiff") => ev({ actor: "Orchestrator", title: "Agents for this run changed", roster: [{ agent: "Security", assigned: reason === "highRiskPath", reason }] });
const review = (findings: EventInput["findings"], returned: boolean) => ev({
  actor: "Security", title: returned ? "Security review: work sent back" : "Security review: no blocking finding",
  security: { counts: { Low: findings!.filter((f) => f.level === "Low").length, Medium: findings!.filter((f) => f.level === "Medium").length, High: 0, Critical: 0 }, returned }, findings,
});

// PRD 12.11 + 0.62: the Security Engineer's view reads the Software Engineer's diff and its own findings, in words.
describe("securityView", () => {
  it("before a review: the change it reads, the reason it was called, no findings yet", () => {
    const v = securityView([roster("highRiskPath"), ev({ actor: "Builder", kind: "edit", file: "src/export.ts", patch: PATCH }), ev({ actor: "Security", title: "Step started" })]);
    expect(v.reviewed).toBe(false);
    expect(v.reason).toBe("highRiskPath");
    expect(v.files.map((f) => f.file)).toEqual(["src/export.ts"]);
    expect(v.findings).toEqual([]);
  });
  it("findings sit with their file, worst first; one without a file (or a file it did not change) stays in the list only", () => {
    const v = securityView([
      ev({ actor: "Builder", kind: "edit", file: "src/export.ts", patch: PATCH }),
      review([
        { level: "Low", title: "Formula in a cell", file: "src/export.ts", advice: "Prefix a quote." },
        { level: "Medium", title: "Export ignores who is asking", file: "src/export.ts", advice: "Pass the company." },
        { level: "Low", title: "General note", advice: "Keep logs quiet." },
        { level: "Low", title: "Elsewhere", file: "src/other.ts", advice: "x" },
      ], true),
    ]);
    expect(v.reviewed).toBe(true);
    expect(v.returned).toBe(true);
    expect(v.findings.map((f) => f.level)).toEqual(["Medium", "Low", "Low", "Low"]);
    expect(v.byFile.get("src/export.ts")?.map((f) => f.title)).toEqual(["Export ignores who is asking", "Formula in a cell"]);
    expect(v.byFile.has("src/other.ts")).toBe(false);
  });
  it("after a rework, the latest review counts", () => {
    const v = securityView([
      review([{ level: "Medium", title: "First", advice: "a" }], true),
      review([{ level: "Low", title: "Second", advice: "b" }], false),
    ]);
    expect(v.findings.map((f) => f.title)).toEqual(["Second"]);
    expect(v.returned).toBe(false);
  });
  it("an older review event without the findings list says so instead of inventing any", () => {
    const old = ev({ actor: "Security", title: "Security review: no blocking finding", security: { counts: { Low: 1, Medium: 0, High: 0, Critical: 0 }, returned: false } });
    const v = securityView([old]);
    expect(v.reviewed).toBe(true);
    expect(v.findings).toEqual([]);
    expect(v.counts?.Low).toBe(1);
    expect(v.wordsMissing).toBe(true);
  });
  it("Summary only never borrows the Software Engineer's task list for the Security Engineer", () => {
    const evs = [ev({ actor: "Orchestrator", title: "Task list updated", tasks: [{ title: "Add export", done: false }] }), ev({ actor: "Security", title: "Reading the change" })];
    expect(workSummary(evs, "Security", true)).toMatchObject({ kind: "live" });
  });
});
