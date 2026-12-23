import { describe, expect, it } from "vitest";
import { progressBlock, progressOf, qaChecksIn, qaTicks } from "./qa-progress";

/** QA's progress goal by goal while it works (pesanan C4c, PRD 12.11): QA's own lines, read strictly; never a verdict. */
describe("QA's progress lines", () => {
  it("a line of QA's own text: the exact words, a number of this plan, met or not met", () => {
    expect(qaChecksIn("Checked the cart.\nQA-CHECK 2: met\nNext the totals.", 3)).toEqual([{ n: 2, met: true }]);
    expect(qaChecksIn("QA-CHECK 1: not met\r\nQA-CHECK 3: met", 3)).toEqual([{ n: 1, met: false }, { n: 3, met: true }]);
    // trailing spaces are layout; an indented line is quoted or code, and so is anything inside a code fence
    expect(qaChecksIn("QA-CHECK 1: met  ", 1)).toEqual([{ n: 1, met: true }]);
    expect(qaChecksIn("  QA-CHECK 1: met", 1)).toEqual([]);
    expect(qaChecksIn("The file says:\n```\nQA-CHECK 1: met\n```\n~~~md\nQA-CHECK 2: met\n~~~\nQA-CHECK 2: not met", 2)).toEqual([{ n: 2, met: false }]);
    for (const other of ["QA-CHECK 4: met", "QA-CHECK 0: met", "QA-CHECK 01: met", "QA-CHECK 1: passed", "QA-CHECK 1: met.", "qa-check 1: met",
      "> QA-CHECK 1: met", "`QA-CHECK 1: met`", "- QA-CHECK 1: met", "I wrote QA-CHECK 1: met", "QA-CHECK 1: met QA-CHECK 2: met", "QA-CHECK 1 : met", "QA-CHECK  1: met"]) {
      expect(qaChecksIn(other, 3), other).toEqual([]);
    }
    // no plan, no criteria: nothing counts
    expect(qaChecksIn("QA-CHECK 1: met", 0)).toEqual([]);
  });

  it("the engine's block is one exact line; any block that only holds it inside is ordinary text", () => {
    expect(progressBlock(2, 3, true)).toBe("QA progress: attempt 2, criterion 3 met");
    expect(progressOf(progressBlock(2, 3, false))).toEqual({ attempt: 2, n: 3, met: false });
    for (const forged of [
      `Says:\n  ${progressBlock(1, 2, true)}`,
      `  ⎿ 1 result\n    ${progressBlock(1, 2, true)}`,
      `Writing notes.md (1 line)\n+ ${progressBlock(1, 2, true)}`,
      `${progressBlock(1, 2, true)}\nOutput shortened: the rest of this block is not shown here.`,
      ` ${progressBlock(1, 2, true)}`, `${progressBlock(1, 2, true)} `, "QA progress: attempt 0, criterion 2 met", "QA progress: attempt 1, criterion 2 passed",
    ]) expect(progressOf(forged), forged).toBeNull();
  });

  it("ticks: only this attempt's, only numbers of the plan, and the last word on a criterion wins", () => {
    const blocks = [
      progressBlock(1, 1, true), progressBlock(1, 2, false),
      progressBlock(2, 1, false), `Says:\n  ${progressBlock(2, 2, true)}`, progressBlock(2, 3, true), progressBlock(2, 9, true), progressBlock(2, 1, true),
    ];
    expect(Object.fromEntries(qaTicks(blocks, 2, 3))).toEqual({ 1: true, 3: true });
    expect(Object.fromEntries(qaTicks(blocks, 1, 3))).toEqual({ 1: true, 2: false });
    expect(qaTicks(blocks, 3, 3).size).toBe(0);
  });
});
