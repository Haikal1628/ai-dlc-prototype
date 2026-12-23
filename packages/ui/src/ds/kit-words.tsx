"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { KIT_WORDS, type KitKey, type KitWords } from "../lib/kit-words";

/**
 * The design system's words in the page's language (table chrome, pagination, filters, the column menu, the status
 * legend, relative times, the confirm dialog). A screen in another language gives them once, around the page
 * (`KitWordsProvider`), never prop by prop; without a provider, the English one shows.
 */
export interface KitT {
  (key: KitKey, vars?: Record<string, string | number>): string;
  /** The language of the words in force, or undefined for the kit's own English. */
  lang: string | undefined;
}

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (hole, v: string) => String(vars[v] ?? hole));
function makeKitT(words: KitWords | null): KitT {
  return Object.assign((key: KitKey, vars: Record<string, string | number> = {}) => fill((words?.words ?? KIT_WORDS)[key], vars), { lang: words?.lang });
}

const KitWordsContext = createContext<KitWords | null>(null);
/** `words` null: the kit's English (a page outside the translated area). */
export function KitWordsProvider({ words, children }: { words: KitWords | null; children: ReactNode }) {
  return <KitWordsContext.Provider value={words}>{children}</KitWordsContext.Provider>;
}
export function useKitT(): KitT {
  const words = useContext(KitWordsContext);
  return useMemo(() => makeKitT(words), [words]);
}
