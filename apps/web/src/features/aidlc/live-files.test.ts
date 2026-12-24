import { describe, expect, test } from "vitest";
import { liveFiles, liveText, quietBlocks } from "./live-files";

const b = (seq: number, block: string) => { const [head = "", ...lines] = block.split("\n"); return { seq, head, lines }; };
const PAGE = [
  b(1, "Reading src/a.ts"), b(2, "Writing src/page.html"), b(3, "Writing src/page.html\n+ <html>\n+ "), b(4, "Writing src/page.html (from line 3)\n+   <h1>Bali</h1>"),
];

describe("what the agent types, for the editor", () => {
  test("a file grows line by line under its own line numbers, and is at work until its closing line", () => {
    const [f] = liveFiles(PAGE);
    expect(f).toMatchObject({ file: "src/page.html", kind: "write", done: false });
    expect(f!.lines.map((x) => x.line)).toEqual([{ kind: "add", text: "<html>", new: 1 }, { kind: "add", text: "", new: 2 }, { kind: "add", text: "  <h1>Bali</h1>", new: 3 }]);
    expect(f!.lines.map((x) => x.step)).toEqual([0, 1, 0]);
    const end = liveFiles([...PAGE, b(5, "Writing src/page.html (3 lines)")])[0]!;
    expect([end.done, end.lines.length]).toEqual([true, 3]);
  });
  test("the closing line may come before the last lines (run #5): nothing is lost and the file is done", () => {
    const [f] = liveFiles([...PAGE, b(5, "Writing src/page.html (4 lines)"), b(6, "Writing src/page.html (from line 4)\n+ </html>")]);
    expect([f!.done, f!.lines.map((x) => x.line.text)]).toEqual([true, ["<html>", "", "  <h1>Bali</h1>", "</html>"]]);
    expect(quietBlocks([...PAGE, b(5, "Writing src/page.html (4 lines)"), b(6, "Writing src/page.html (from line 4)\n+ </html>")], () => true).at(-1)!.head).toBe("Writing src/page.html (4 lines)");
  });
  test("the same file written again starts over; a short file comes whole", () => {
    const again = liveFiles([...PAGE, b(5, "Writing src/page.html (3 lines)"), b(6, "Writing src/page.html\n+ new")])[0]!;
    expect(again.lines.map((x) => x.line)).toEqual([{ kind: "add", text: "new", new: 1 }]);
    expect(liveFiles([b(1, "Writing a.css"), b(2, "Writing a.css (1 line)\n+ h1{}")])[0]).toMatchObject({ done: true, lines: [{ line: { text: "h1{}" } }] });
  });
  test("an edit shows what goes and what comes without a line number; the file touched last is last", () => {
    const files = liveFiles([...PAGE, b(5, "Writing src/page.html (3 lines)"), b(6, "Editing src/a.ts"), b(7, "Editing src/a.ts (1 line replaced by 2, every occurrence)\n- old\n+ one\n+ two\n… 4 more lines"), b(8, "Editing src/page.html")]);
    expect(files.map((f) => f.file)).toEqual(["src/a.ts", "src/page.html"]);
    expect(files[0]!.lines.map((x) => x.line)).toEqual([{ kind: "del", text: "old", old: 0 }, { kind: "add", text: "one", new: 0 }, { kind: "add", text: "two", new: 0 }, { kind: "note", text: "… 4 more lines" }]);
    expect([files[1]!.done, files[1]!.lines.length]).toEqual([false, 3]);
  });
  test("a document's text so far; an edit has none", () => {
    expect(liveText(liveFiles([b(1, "Writing plan.md\n+ # Plan\n+ - one")])[0]!)).toBe("# Plan\n- one");
    expect(liveText(liveFiles([b(1, "Editing plan.md (1 line replaced by 1)\n- a\n+ b")])[0]!)).toBeNull();
  });
});

describe("the Terminal beside it", () => {
  test("a file being typed is one row without its lines, in its own place; everything else stays", () => {
    expect(quietBlocks([...PAGE, b(5, "Writing src/page.html (3 lines)"), b(6, "Says:\nDone.")], () => true)).toEqual([
      { seq: 1, head: "Reading src/a.ts", lines: [] }, { seq: 2, head: "Writing src/page.html (3 lines)", lines: [] }, { seq: 6, head: "Says:", lines: ["Done."] },
    ]);
    expect(quietBlocks(PAGE, (f) => f.endsWith(".md"))).toEqual(PAGE);
  });
});
