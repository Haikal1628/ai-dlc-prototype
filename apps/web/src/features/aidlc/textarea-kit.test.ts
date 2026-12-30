// Every AI-DLC Textarea with a character count reads it in the page's language (design, 23 Dec 2026): the count's words
// come from the kit words (`kit={useKitT()}` or a `kit` from it), never the kit's English in an Indonesian page.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.join(__dirname);
const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
  const p = path.join(dir, n);
  return statSync(p).isDirectory() ? files(p) : /\.tsx$/.test(n) && !/\.test\./.test(n) ? [p] : [];
});
/** `<Textarea …>` tags with a `limit` and without a `kit`, as "file: tag start". */
const missingKit = (name: string, src: string) =>
  [...src.matchAll(/<Textarea\b[^>]*>/g)].filter((m) => /\blimit=/.test(m[0]) && !/\bkit=/.test(m[0])).map((m) => `${name}: ${m[0].slice(0, 60)}`);

describe("AI-DLC Textareas count in the page's language", () => {
  it("fixture: a limit without kit is caught, with kit it passes, without a limit it is left alone", () => {
    expect(missingKit("a.tsx", `<Textarea id="x" limit={20} value={v} />`)).toHaveLength(1);
    expect(missingKit("a.tsx", `<Textarea id="x" limit={20} kit={kit} value={v} />`)).toEqual([]);
    expect(missingKit("a.tsx", `<Textarea id="x" value={v} />`)).toEqual([]);
  });
  it("every one with a limit passes kit", () => {
    expect(files(root).flatMap((f) => missingKit(path.relative(root, f), readFileSync(f, "utf8")))).toEqual([]);
  });
});
