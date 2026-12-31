import { expect, it } from "vitest";
import type { SecurityCheckDto } from "@starterkit/shared/contracts/aidlc-security";
import { checkMonitors, checkScene } from "./check-office-model";
import { outcomeOf, removable } from "./checks-list";
import { beganOf, firstOf, markedOf, nowOf, resultOf, sourcesOf, stepsOf, targetOf, tookOf, type CheckEvent } from "./checks-model";
import { getT } from "./i18n";

const t = getT("en");
const at = (s: number) => new Date(Date.UTC(2026, 11, 30, 1, 0, s)).toISOString();
const ev = (seq: number, step: CheckEvent["step"], what: CheckEvent["what"]): CheckEvent => ({ seq, at: at(seq), step, what });
const check = (o: Partial<SecurityCheckDto> = {}) => ({
  id: "c", name: "Shop", target: { kind: "project", spaceId: "s", projectId: "p" }, kinds: ["code", "secret", "library"], state: "running", waits: null, failure: null, counts: null, unchecked: null,
  startedByName: "Sari", createdAt: at(0), finishedAt: null, steps: (["copy", "secrets", "code", "libraries", "review"] as const).map((step) => ({ step, state: "waiting" })), report: null, codeMoved: null, fixes: [],
  can: { fix: false, fixBlock: null, fixBy: [], again: false, remove: false }, cost: { usd: 0, lowerBound: false }, ...o,
}) as SecurityCheckDto;
const steps = (s: Record<string, string>) => (["copy", "secrets", "code", "libraries", "review"] as const).map((step) => ({ step, state: (s[step] ?? "waiting") as "done" }));
const finding = (o: object) => ({ id: "F-1", keys: [], level: "High", kind: "code", title: "Query from input", effect: "", fix: "", places: [{ file: "src/a.ts", line: 12, commit: null }], morePlaces: 0, source: "scanner", tool: "Semgrep", refs: [], library: null, needs: null, exempted: false, reviewed: true, ...o });
const report = (o: object = {}) => ({ v: 1, language: "en", branch: "main", commit: "abc", files: 9, findings: [], dismissed: [], leftOut: { Critical: 0, High: 0, Medium: 0, Low: 0 }, unchecked: [], exceptions: [], scans: [], reviewed: true, ...o }) as unknown as NonNullable<SecurityCheckDto["report"]>;

it("no findings with a part not checked never reads as clean", () => {
  const none = { Critical: 0, High: 0, Medium: 0, Low: 0 };
  expect(outcomeOf(t, check({ state: "done", counts: none, unchecked: 0 }))).toEqual({ text: "No findings", tone: "done" });
  expect(outcomeOf(t, check({ state: "done", counts: none, unchecked: 2 }))).toEqual({ text: "No findings, parts not checked: 2", tone: "warn" });
  expect(outcomeOf(t, check({ state: "done", counts: { ...none, Critical: 1, Low: 2 }, unchecked: 0 })).tone).toBe("bad");
});

it("a check of an archived project says it does not start, not that AI is stopped", () => {
  expect(outcomeOf(t, check({ state: "pending", waits: "archived" })).text).toBe("Not started, the project is archived");
  const can = { ...check().can, remove: true };
  expect((["archived", "orgStopped", null] as const).map((waits) => removable(check({ state: "pending", waits, can })))).toEqual([true, false, false]);
  expect([removable(check({ state: "done", can })), removable(check({ state: "pending", waits: "archived" }))]).toEqual([true, false]);
});

it("a kind nobody chose is off, and a check that failed has no step still at work", () => {
  const c = check({ kinds: ["code"], steps: steps({ copy: "done", code: "running" }) });
  expect(stepsOf(c)).toEqual({ copy: "done", secrets: "off", code: "running", libraries: "off", review: "waiting" });
  expect(nowOf(c)).toBe("code");
  expect(nowOf({ ...c, state: "failed" })).toBeNull();
});

it("a step began when the one before it last spoke, and a scanner's own time wins over the log's", () => {
  const log = [ev(3, "copy", { kind: "copied", files: 9, branch: "main", commit: "abc" }), ev(8, "secrets", { kind: "scanned", step: "secrets", tool: "Gitleaks", version: null, count: 1 })];
  expect(beganOf(log, at(1), "copy")).toBe(Date.parse(at(1)));
  expect(beganOf(log, at(1), "secrets")).toBe(Date.parse(at(3)));
  expect(tookOf(check(), log, at(1), "secrets")).toBe(5_000);
  expect(tookOf(check({ report: report({ scans: [{ step: "secrets", tool: "Gitleaks", version: null, ms: 900 }] }) }), log, at(1), "secrets")).toBe(900);
  expect(resultOf(t, check(), log, "secrets", "done")).toBe("Findings: 1");
  expect(markedOf(log)).toBe(1);
});

const eye = [
  ev(1, "code", { kind: "flagged", step: "code", tool: "Semgrep", rule: "sql", file: "src/a.ts", line: 12, code: { from: 10, lines: ["a", "b", "c"] } }),
  ev(2, "code", { kind: "flagged", step: "code", tool: "Semgrep", rule: "debug", file: "src/b.ts", line: 3, code: { from: 2, lines: ["x", "y"] } }),
  ev(3, "secrets", { kind: "flagged", step: "secrets", tool: "Gitleaks", rule: null, file: ".env", line: 1, code: null }),
  ev(4, "review", { kind: "reading", file: "src/a.ts", from: 12, to: 15, code: { from: 12, lines: ["c", "d", "e", "f"] } }),
];
it("what was marked and what was opened become one file, its pieces joined, with no verdict before the report", () => {
  const { files, now } = sourcesOf(eye, null);
  expect(now).toBe("src/a.ts");
  expect(files.map((f) => f.file)).toEqual(["src/a.ts", "src/b.ts", ".env"]);
  expect(files[0]).toMatchObject({ parts: [{ from: 10, lines: ["a", "b", "c", "d", "e", "f"] }], hits: [{ line: 12, tool: "Semgrep" }], read: true, span: { from: 12, to: 15 } });
  expect(files.flatMap((f) => f.hits).some((h) => h.verdict)).toBe(false);
  expect(files[2]).toMatchObject({ hidden: true, parts: [] });
});
it("pieces with a gap between them stay apart", () => {
  const far = sourcesOf([...eye, ev(5, "review", { kind: "reading", file: "src/a.ts", from: 40, to: 41, code: { from: 40, lines: ["p", "q"] } })], null).files[0]!;
  expect(far.parts.map((p) => p.from)).toEqual([10, 40]);
});
it("the report says which marked lines are real, and the file with one opens first", () => {
  const r = report({ findings: [finding({ places: [{ file: "src/b.ts", line: 3, commit: null }] })], dismissed: [{ ...finding({ title: "x" }), reason: "Only in tests" }] });
  const { files } = sourcesOf(eye, r);
  expect(files[0]!.hits[0]!.verdict).toEqual({ real: false, reason: "Only in tests" });
  expect(files[1]!.hits[0]!.verdict).toEqual({ real: true, title: "Query from input" });
  expect(firstOf(files)).toBe("src/b.ts");
});
it("a file opened without its code says it is hidden; a library's file, marked without a line, does not", () => {
  expect(sourcesOf([ev(1, "review", { kind: "reading", file: "src/a.ts", from: null, to: null, code: null })], null).files[0]).toMatchObject({ parts: [], hidden: true, read: true, span: null });
  expect(sourcesOf([ev(1, "libraries", { kind: "flagged", step: "libraries", tool: "OSV", rule: "GHSA-1", file: "bun.lock", line: null, code: null })], null).files[0]).toMatchObject({ parts: [], hidden: false, hits: [{ line: null, tool: "OSV" }] });
});

it("one field takes a project by its name, a GitHub address or a full folder, and nothing else", () => {
  const all = [{ id: "p", name: "Shop" }];
  expect(targetOf(" shop ", all)).toEqual({ projectId: "p" });
  expect(targetOf("github.com/acme/shop", all)).toEqual({ location: "github.com/acme/shop" });
  expect(targetOf("D:\\work\\shop", all)).toEqual({ location: "D:\\work\\shop" });
  for (const bad of ["", "other", "gitlab.com/a/b", "../shop"]) expect(targetOf(bad, all)).toBeNull();
});

it("the 3D office shows only what the check told: the console its scanners, the desk the opened code", () => {
  const c = check({ steps: steps({ copy: "done", secrets: "done", code: "done", libraries: "unchecked", review: "running" }) });
  expect(checkScene("review", "running")).toMatchObject({ stage: "qa", who: { security: { doing: "work" }, builder: { doing: "idle" } } });
  expect(checkScene("code", "running")).toMatchObject({ stage: "ci", ci: "run" });
  const { desks, rack } = checkMonitors(t, c, eye);
  expect(rack!.rows).toHaveLength(4);
  expect(desks.security![0]).toMatchObject({ look: "code", live: true });
  expect(desks.security![0]!.rows.find((r) => r.no === 12)).toMatchObject({ band: "active", sub: "Flagged by Semgrep" });
  expect(checkMonitors(t, check(), []).desks.security).toHaveLength(1);
});
