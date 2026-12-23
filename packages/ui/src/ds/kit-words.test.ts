import { createElement as h, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { KIT_WORDS, type KitKey, type KitWords } from "../lib/kit-words";
import { TooltipProvider } from "../ui/tooltip";
import { UsersIcon } from "../ui/icons";
import { KitEnglishProvider, KitWordsProvider, setKitFallback } from "./kit-words";
import { Pagination } from "./pagination";
import { RelativeTime } from "./relative-time";
import { DataTable } from "./data-table";

/** A made-up language for the test: every word marked, so a word that skips the provider shows as plain English. */
const MARKED: KitWords = { lang: "xx", words: Object.fromEntries(Object.entries(KIT_WORDS).map(([k, v]) => [k, `«${v}»`])) as Record<KitKey, string> };
const html = (words: KitWords | null, el: ReactNode) => renderToStaticMarkup(h(KitWordsProvider, { words, children: h(TooltipProvider, null, el) }));
const pager = h(Pagination, { label: "Users", page: 2, pageSize: 15, total: 40, pageSizes: [15, 25], onPageChange: () => undefined, onPageSizeChange: () => undefined });

describe("the design system's words (one provider, never prop by prop)", () => {
  it("the English comes from the root's KitEnglishProvider, not the bundle; a boundary outside it gives its own few", () => {
    const pager = h(Pagination, { page: 1, pageSize: 15, total: 40, onPageChange: () => {}, label: "Users" });
    expect(renderToStaticMarkup(h(KitEnglishProvider, { words: { ...KIT_WORDS, "kit.pages": "{label} pages, as given" } } as Parameters<typeof KitEnglishProvider>[0], pager))).toContain("Users pages, as given");
    // outside every provider the test setup's English (vitest.setup.ts) stands in for the root's
    setKitFallback({});
    try { expect(renderToStaticMarkup(pager)).toContain("kit.pages"); } finally { setKitFallback(KIT_WORDS); }
    expect(renderToStaticMarkup(pager)).toContain("Users pages");
  });
  it("without a provider, or with null words, the kit speaks its own English", () => {
    const bare = renderToStaticMarkup(pager);
    expect(bare).toContain("Showing 16–30 of 40");
    expect(bare).toContain('aria-label="Rows per page"');
    expect(bare).toContain('aria-label="Users pages"');
    expect(html(null, pager)).toBe(bare);
  });

  it("with words, the pager's every word is theirs, the numbers and the screen's own label kept", () => {
    const out = html(MARKED, pager);
    expect(out).toContain("«Showing 16–30 «of» 40»");
    expect(out).toContain('aria-label="«Rows per page»"');
    expect(out).toContain('aria-label="«Users pages»"');
    expect(out).toContain('aria-label="«Page 3»"');
    expect(out).toContain("«Page 2 of 3»");
    expect(out).not.toMatch(/>(Rows|First page|Next page)</);
  });

  it("a relative time and its touch date take the words and the months of that language", () => {
    const now = Date.UTC(2026, 11, 20, 5);
    const id: KitWords = { lang: "id", words: { ...KIT_WORDS, "kit.daysAgo": "{n} hari lalu" } };
    const out = html(id, h(RelativeTime, { at: now - 3 * 86_400_000, now }));
    expect(out).toContain(">3 hari lalu</time>");
    expect(out).toContain(">17 Des, ");
    expect(renderToStaticMarkup(h(TooltipProvider, null, h(RelativeTime, { at: now - 3 * 86_400_000, now })))).toContain(">17 Dec, ");
  });

  it("the table's own chrome (row select, actions, sort select) reads in them", () => {
    const table = h(DataTable<{ id: string }>, {
      label: "users", rows: [{ id: "a" }], empty: { icon: UsersIcon, title: "No users", description: "None yet." }, rowKey: (r) => r.id, rowLabel: (r) => r.id,
      columns: [{ key: "id", header: "Name", cell: (r) => r.id, mobile: "title", sortable: true }],
      sort: { key: "id", dir: "asc" }, onSortChange: () => undefined, rowActions: () => null,
      selection: { allOn: false, has: () => false, toggle: () => undefined, togglePage: () => undefined, pending: false } as never,
    });
    const out = html(MARKED, table);
    expect(out).toContain('aria-label="«Select all 1 on this page»"');
    expect(out).toContain('aria-label="«Select a»"');
    expect(out).toContain(">«Sort by»</label>");
    expect(out).toContain(">«Name, ascending»</option>");
    expect(out).toContain(">«Actions»</span>");
  });
});
