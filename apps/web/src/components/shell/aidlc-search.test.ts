import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Command, CommandList } from "@starterkit/ui/ui/command";
import { searchWordsOf } from "@/features/aidlc/i18n";
import { AidlcSearchGroups } from "./aidlc-search";
import { SearchWordsProvider } from "./nav-words";

vi.mock("@/lib/client/api", () => ({ api: vi.fn() }));
const render = (words: ReturnType<typeof searchWordsOf>) => renderToStaticMarkup(h(QueryClientProvider, { client: new QueryClient() },
  h(SearchWordsProvider, { words, children: h(Command, null, h(CommandList, null, h(AidlcSearchGroups, { text: "", go: () => {}, select: () => {} }))) })));

describe("the palette's AI-DLC search speaks the viewer's language (Q18b)", () => {
  it("prefs.lang id: the layout's words, in Indonesian", () => {
    const out = render(searchWordsOf("id"));
    expect(out).toContain(searchWordsOf("id")!.none);
    expect(out).not.toContain("No requests, projects, people or pages match.");
  });
  it("prefs.lang en: English, the shell's own words", () => {
    expect(searchWordsOf("en")).toBeNull();
    expect(render(null)).toContain("No requests, projects, people or pages match.");
  });
});

describe("one English source (Q18b)", () => {
  it("the English dictionary's search words are the shell's own", async () => {
    const { searchWordsIn } = await import("@/features/aidlc/i18n");
    const { en } = await import("@/features/aidlc/i18n/en");
    const { SEARCH_WORDS_EN } = await import("./aidlc-search-words");
    expect(searchWordsIn(en)).toEqual(SEARCH_WORDS_EN);
  });
});
