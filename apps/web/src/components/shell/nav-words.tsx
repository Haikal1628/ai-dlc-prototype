"use client";

import { createContext, useContext } from "react";
import { usePathname } from "next/navigation";
import { KitWordsProvider } from "@starterkit/ui/ds/kit-words";
import type { KitWords } from "@starterkit/ui/lib/kit-words";
import { inProductLanguage } from "@/lib/shared/nav";
import { SEARCH_WORDS_EN, type SearchWords } from "./aidlc-search-words";

/**
 * The navigation's words in the viewer's AI-DLC language (English label → word), passed in by the signed-in layout;
 * `wordedSections` / `wordedCrumbs` (lib/shared/nav.ts) apply them on the pages `inProductLanguage` names. Null: English.
 * `starter`: the deployment shows the starter kit (config STARTER_MODULES), whose own screens stay English.
 * `kit`: the design system's words in that language, given to the page's tables, filters and dialogs on those pages only.
 */
const NavWordsContext = createContext<{ words: Readonly<Record<string, string>> | null; starter: boolean }>({ words: null, starter: true });
export function NavWordsProvider({ words, starter, kit, children }: { words: Readonly<Record<string, string>> | null; starter: boolean; kit: KitWords | null; children: React.ReactNode }) {
  const here = inProductLanguage(usePathname(), starter);
  return <NavWordsContext.Provider value={{ words, starter }}><KitWordsProvider words={here ? kit : null}>{children}</KitWordsProvider></NavWordsContext.Provider>;
}
export const useNavWords = () => useContext(NavWordsContext).words;
/** The layout's `starter`, for the shell's parts that may render outside the signed-in auth (`inProductLanguage`). */
export const useNavStarter = () => useContext(NavWordsContext).starter;

/** The palette's AI-DLC search words in the viewer's language (Q18b), passed in by the signed-in layout. Null: English. */
const SearchWordsContext = createContext<SearchWords | null>(null);
export function SearchWordsProvider({ words, children }: { words: SearchWords | null; children: React.ReactNode }) {
  return <SearchWordsContext.Provider value={words}>{children}</SearchWordsContext.Provider>;
}
export const useSearchWords = (): SearchWords => useContext(SearchWordsContext) ?? SEARCH_WORDS_EN;
