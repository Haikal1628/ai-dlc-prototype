/**
 * See the work's editor (PRD 0.68): one line of code split into coloured pieces. A diff shows lines one by one, so a
 * line is read alone: a line that starts with `*` is taken as inside a block comment, an unclosed string runs to its end.
 * Only scripts are coloured; any other file is one plain piece. The pieces joined are the line, every character kept.
 */
export type CodeLang = "js" | "plain";
export type CodeKind = "keyword" | "string" | "comment" | "fn" | "plain";
export type CodeToken = { kind: CodeKind; text: string };

const SCRIPT = /\.(?:[cm]?[jt]sx?)$/i;
export const langOf = (file: string): CodeLang => (SCRIPT.test(file) ? "js" : "plain");

const KEYWORDS = new Set([
  "import", "export", "from", "default", "const", "let", "var", "function", "return", "if", "else", "for", "while", "do",
  "switch", "case", "break", "continue", "new", "class", "extends", "async", "await", "try", "catch", "finally", "throw",
  "typeof", "instanceof", "in", "of", "type", "interface", "enum", "true", "false", "null", "undefined", "this", "void",
  "as", "satisfies", "yield",
]);

export function codeTokens(line: string, lang: CodeLang): CodeToken[] {
  if (lang === "plain" || !line) return line ? [{ kind: "plain", text: line }] : [];
  if (/^\s*(\*|\/\*)/.test(line)) return [{ kind: "comment", text: line }];
  const out: CodeToken[] = [];
  const push = (kind: CodeKind, text: string) => {
    const last = out.at(-1);
    if (last && last.kind === kind && kind === "plain") last.text += text;
    else out.push({ kind, text });
  };
  let i = 0;
  while (i < line.length) {
    const c = line[i]!, rest = line.slice(i);
    if (rest.startsWith("//")) { push("comment", rest); break; }
    if (rest.startsWith("/*")) {
      const end = line.indexOf("*/", i + 2);
      const j = end < 0 ? line.length : end + 2;
      push("comment", line.slice(i, j)); i = j; continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      let j = i + 1;
      while (j < line.length && line[j] !== c) j += line[j] === "\\" ? 2 : 1;
      j = Math.min(line.length, j + 1);
      push("string", line.slice(i, j)); i = j; continue;
    }
    const word = /^[A-Za-z_$][\w$]*/.exec(rest)?.[0];
    if (word) {
      const next = line.slice(i + word.length).match(/^\s*(.)/)?.[1];
      push(KEYWORDS.has(word) ? "keyword" : next === "(" ? "fn" : "plain", word);
      i += word.length; continue;
    }
    push("plain", c); i += 1;
  }
  return out;
}

/** What an agent's block is about, by the word the engine opens it with: it writes, looks, thinks, or hands its answer in; "" is what a search or a read gave back ("  ⎿ 21 results"). */
export type WorkKind = "write" | "look" | "think" | "answer";
const KIND: Record<string, WorkKind> = { "": "look", Writing: "write", Editing: "write", Reading: "look", Listing: "look", Searching: "look", Thinking: "think", "Thinking:": "think", "Says:": "think" };
export const workKind = (word: string): WorkKind => (Object.hasOwn(KIND, word) ? KIND[word]! : "answer");

/** The colour a file's tab carries, by its ending, as editors do. */
export type FileTint = "gold" | "orange" | "cyan" | "pink" | "mute";
export function fileTint(file: string): FileTint {
  if (langOf(file) === "js") return "gold";
  return /\.html?$/i.test(file) ? "orange" : /\.css$/i.test(file) ? "cyan" : /\.md$/i.test(file) ? "pink" : "mute";
}

/** A terminal line's result (design review of 60618cf): a pass or a count of passes, a failure or a count above 0. */
export function outputTone(line: string): "pass" | "fail" | "plain" {
  const l = line.trim();
  if (/^\(fail\)|^✗/.test(l) || /^[1-9]\d* fail\b/.test(l)) return "fail";
  if (/^\(pass\)|^✓/.test(l) || /^\d+ pass\b/.test(l)) return "pass";
  return "plain";
}
