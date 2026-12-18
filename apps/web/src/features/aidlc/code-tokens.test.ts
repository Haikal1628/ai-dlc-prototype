import { describe, expect, it } from "vitest";
import { codeTokens, langOf, outputTone } from "./code-tokens";

/** See the work's neon editor (PRD 0.68): keywords pink, functions cyan, strings mint, comments grey italic. */
const kinds = (line: string) => codeTokens(line, "js").filter((t) => t.kind !== "plain").map((t) => `${t.kind}:${t.text}`);

describe("outputTone: a terminal line's result stands out (design review of 60618cf)", () => {
  it("passes mint, failures red, everything else quiet", () => {
    for (const l of ["(pass) AC-1: a signed-in user adds a task [0.37ms]", " 19 pass", "✓ formats a date"]) expect(outputTone(l), l).toBe("pass");
    for (const l of ["(fail) AC-2: a completed task shows as done", " 2 fail", "✗ keeps two decimals"]) expect(outputTone(l), l).toBe("fail");
    for (const l of [" 0 fail", " 25 expect() calls", "test\\acceptance\\tasks.accept.test.ts:", "Ran 19 tests"]) expect(outputTone(l), l).toBe("plain");
  });
});

describe("codeTokens: one line of a script, coloured by kind", () => {
  it("keywords, a string and a function call", () => {
    expect(kinds('import { exportCsv } from "./export";')).toEqual(["keyword:import", "keyword:from", 'string:"./export"']);
    expect(kinds("export function ExportButton({ month }) {")).toEqual(["keyword:export", "keyword:function", "fn:ExportButton"]);
    expect(kinds("  const [busy, setBusy] = useState(false);")).toEqual(["keyword:const", "fn:useState", "keyword:false"]);
  });
  it("a line comment runs to the end; a word inside a string or a comment is not a keyword", () => {
    expect(kinds("// the button on the invoice list")).toEqual(["comment:// the button on the invoice list"]);
    expect(kinds('x = "return if"; // const here')).toEqual(['string:"return if"', "comment:// const here"]);
    expect(kinds(" * a line inside a block comment")).toEqual(["comment: * a line inside a block comment"]);
  });
  it("the tokens put back together are the line, every character kept (spaces too)", () => {
    for (const line of ['  return <Button pending={busy} onClick={() => run(month)}>', "const a = `x ${y}`;", "", "if (a) /* b */ c();"]) {
      expect(codeTokens(line, "js").map((t) => t.text).join("")).toBe(line);
    }
  });
  it("an unclosed string runs to the end of the line; an identifier is a keyword only as a whole word", () => {
    expect(kinds('const s = "open')).toEqual(["keyword:const", 'string:"open']);
    expect(kinds("const returned = imports;")).toEqual(["keyword:const"]);
  });
  it("a file that is not a script is plain text, one token", () => {
    expect(langOf("README.md")).toBe("plain");
    expect(langOf("ui/labels.ts")).toBe("js");
    expect(langOf("src/App.TSX")).toBe("js");
    expect(codeTokens("import x from y", "plain")).toEqual([{ kind: "plain", text: "import x from y" }]);
  });
});
