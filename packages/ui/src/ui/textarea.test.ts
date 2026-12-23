import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { KitKey } from "../lib/kit-words";
import { Textarea } from "./textarea";

const ID: Partial<Record<KitKey, string>> = {
  "kit.charsUsed": "{used} dari {limit} karakter", "kit.charsOver": "{n} karakter terlalu banyak", "kit.charOver": "1 karakter terlalu banyak",
  "kit.charsLeft": "{n} karakter tersisa", "kit.charLeft": "1 karakter tersisa",
};
const kit = (key: KitKey, vars: Record<string, string | number> = {}) => (ID[key] ?? key).replace(/\{(\w+)\}/g, (_, v: string) => String(vars[v]));
const html = (value: string, k?: typeof kit) => renderToStaticMarkup(h(Textarea, { value, limit: 100, readOnly: true, kit: k }));

describe("Textarea's character count in the page's language (kit words)", () => {
  it("keeps its English without kit words", () => {
    expect(html("a".repeat(77))).toContain("77 of 100 characters");
    expect(html("a".repeat(101))).toContain("1 character too many");
  });
  it("reads every count through the kit words it is given", () => {
    expect(html("a".repeat(77), kit)).toContain("77 dari 100 karakter");
    expect(html("a".repeat(102), kit)).toContain("2 karakter terlalu banyak");
    expect(html("a".repeat(101), kit)).toContain("1 karakter terlalu banyak");
    expect(html("a".repeat(90), kit)).toContain("10 karakter tersisa");
    expect(html("a".repeat(99), kit)).toContain("1 karakter tersisa");
    expect(html("a".repeat(99), kit)).not.toMatch(/character/);
  });
});
