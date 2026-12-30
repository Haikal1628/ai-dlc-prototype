"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { formatDateTime, formatDateTimeLong, monthsIn } from "@starterkit/ui/lib/format";
import { fillWords, type ScreenWords, type WordOf, type Words, type WordVars } from "@/lib/shared/words/fill";

export interface ScreenT<K extends string> extends WordOf {
  (key: K, vars?: WordVars): string;
  /** A time as format.ts writes it, with the month in the words' language. */
  dateTime(ms: number): string;
  dateTimeLong(ms: number): string;
}

function makeScreenT<E extends Words>(english: E, words: ScreenWords | null): ScreenT<keyof E & string> {
  const own = words?.words ?? {};
  const t = ((key: keyof E & string, vars?: WordVars) => fillWords(own[key] ?? english[key]!, vars)) as ScreenT<keyof E & string>;
  t.lang = words?.lang;
  t.word = (key) => own[key];
  t.dateTime = (ms) => monthsIn(t.lang, formatDateTime(ms));
  t.dateTimeLong = (ms) => monthsIn(t.lang, formatDateTimeLong(ms));
  return t;
}

const ScreenWordsContext = createContext<ScreenWords | null>(null);
/**
 * A page's screen words in the product's language (`screenWordsOf` on the server, only the prefixes its screens read);
 * null, or no provider (the starter kit, /me, English): each part's own English.
 */
export function ScreenWordsProvider({ words, children }: { words: ScreenWords | null; children: ReactNode }) {
  return <ScreenWordsContext.Provider value={words}>{children}</ScreenWordsContext.Provider>;
}
/** `english`: the part's own group (`lib/shared/words/*`), a module constant; the page's words where it has them. */
export function useScreenT<E extends Words>(english: E): ScreenT<keyof E & string> {
  const words = useContext(ScreenWordsContext);
  return useMemo(() => makeScreenT(english, words), [english, words]);
}
