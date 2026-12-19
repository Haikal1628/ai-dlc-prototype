"use client";

import { createContext, useContext } from "react";
import { SEARCH_WORDS_EN, type SearchWords } from "./aidlc-search-words";

/**
 * The navigation's words in the viewer's AI-DLC language (English label → word), passed in by the signed-in layout;
 * `wordedSections` / `wordedCrumbs` (lib/shared/nav.ts) apply them on /aidlc pages only. Null: English.
 */
const NavWordsContext = createContext<Readonly<Record<string, string>> | null>(null);
export function NavWordsProvider({ words, children }: { words: Readonly<Record<string, string>> | null; children: React.ReactNode }) {
  return <NavWordsContext.Provider value={words}>{children}</NavWordsContext.Provider>;
}
export const useNavWords = () => useContext(NavWordsContext);

/** The palette's AI-DLC search words in the viewer's language (Q18b), passed in by the signed-in layout. Null: English. */
const SearchWordsContext = createContext<SearchWords | null>(null);
export function SearchWordsProvider({ words, children }: { words: SearchWords | null; children: React.ReactNode }) {
  return <SearchWordsContext.Provider value={words}>{children}</SearchWordsContext.Provider>;
}
export const useSearchWords = (): SearchWords => useContext(SearchWordsContext) ?? SEARCH_WORDS_EN;
