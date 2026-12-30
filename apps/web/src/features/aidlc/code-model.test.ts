import { expect, it } from "vitest";
import type { SecurityFixes } from "@starterkit/shared/aidlc/security-check";
import { countOf, fixesIn, isNew, oneColumn, pairsOf } from "./code-model";

const PATCH = `diff --git a/src/a.ts b/src/a.ts
--- a/src/a.ts
+++ b/src/a.ts
@@ -4,4 +4,5 @@
 const a = 1;
-old();
+one();
+two();
 done();
@@ -20,1 +21,0 @@
-gone();
cut at 4,000 characters, the full change is in the branch`;

it("what was removed stands beside what took its place, and a line without a partner leaves the other side empty", () => {
  expect(pairsOf(PATCH)).toEqual([
    { at: 4 },
    { l: { no: 4, text: "const a = 1;", kind: "ctx" }, r: { no: 4, text: "const a = 1;", kind: "ctx" } },
    { l: { no: 5, text: "old();", kind: "del" }, r: { no: 5, text: "one();", kind: "add" } },
    { l: null, r: { no: 6, text: "two();", kind: "add" } },
    { l: { no: 6, text: "done();", kind: "ctx" }, r: { no: 7, text: "done();", kind: "ctx" } },
    { at: 21 },
    { l: { no: 20, text: "gone();", kind: "del" }, r: null },
    { note: "cut at 4,000 characters, the full change is in the branch" },
  ]);
});
it("one column keeps every line once, a place's old lines before its new ones", () => {
  const rows = oneColumn(pairsOf(PATCH)).flatMap((r) => ("kind" in r ? [`${r.kind} ${r.text}`] : []));
  expect(rows).toEqual(["ctx const a = 1;", "del old();", "add one();", "add two();", "ctx done();", "del gone();"]);
});
it("a change that was cut is never counted as whole; the evidence's own numbers win", () => {
  expect(countOf({ path: "a", added: null, removed: null, patch: PATCH })).toBeNull();
  expect(countOf({ path: "a", added: null, removed: null, patch: "@@ -1 +1 @@\n-a\n+b\n+c" })).toEqual({ added: 2, removed: 1 });
  expect(countOf({ path: "a", added: 9, removed: 3, patch: PATCH })).toEqual({ added: 9, removed: 3 });
  expect(countOf({ path: "a", added: null, removed: null, patch: null })).toBeNull();
});
it("a new file, and the findings a file's change is for", () => {
  expect([isNew("@@ -0,0 +1,2 @@\n+a\n+b"), isNew(PATCH)]).toEqual([true, false]);
  const f = (title: string, file: string, gone?: true) => ({ title, places: [{ file, line: 1, commit: null }], gone });
  expect(fixesIn({ findings: [f("A", "src/a.ts"), f("B", "src/b.ts"), f("C", "src/a.ts", true)] } as unknown as SecurityFixes, "src/a.ts")).toEqual(["A"]);
});
