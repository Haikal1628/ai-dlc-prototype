"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { KitKey, KitWords } from "../lib/kit-words";
import { TIME_UNITS, type TimeUnit, type TimeWords } from "../lib/time-range";

/**
 * The design system's words in the page's language (table chrome, pagination, filters, the column menu, the status
 * legend, relative times, the confirm dialog). A screen in another language gives them once, around the page
 * (`KitWordsProvider`), never prop by prop. The English ones come from the server too, once per document
 * (`KitEnglishProvider` in the root layout, with `KIT_WORDS`), so the list is page data and never first-load JS: the
 * bundler would copy it into every error boundary's chunk (DEC-040).
 */
export interface KitT {
  (key: KitKey, vars?: Record<string, string | number>): string;
  /** The language of the words in force, or undefined for the kit's own English. */
  lang: string | undefined;
}

export type KitEnglish = Partial<Record<KitKey, string>>;
const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (hole, v: string) => String(vars[v] ?? hole));
function makeKitT(words: KitWords | null, english: KitEnglish): KitT {
  return Object.assign((key: KitKey, vars: Record<string, string | number> = {}) => fill(words?.words[key] ?? english[key] ?? key, vars), { lang: words?.lang });
}

/** The English outside any provider: none in the app (the root layout gives it); a test setup registers `KIT_WORDS`. */
let fallback: KitEnglish = {};
/** For test setups only (`vitest.setup.ts`): the English a component rendered outside the root layout reads. */
export function setKitFallback(english: KitEnglish) { fallback = english; }

const KitEnglishContext = createContext<KitEnglish | null>(null);
/** The kit's English, given once at the root (`KIT_WORDS` from the server); a boundary outside it gives the few it shows. */
export function KitEnglishProvider({ words, children }: { words: KitEnglish; children: ReactNode }) {
  return <KitEnglishContext.Provider value={words}>{children}</KitEnglishContext.Provider>;
}

const KitWordsContext = createContext<KitWords | null>(null);
/** `words` null: the kit's English (a page outside the translated area). */
export function KitWordsProvider({ words, children }: { words: KitWords | null; children: ReactNode }) {
  return <KitWordsContext.Provider value={words}>{children}</KitWordsContext.Provider>;
}
export function useKitT(): KitT {
  const words = useContext(KitWordsContext), english = useContext(KitEnglishContext) ?? fallback;
  return useMemo(() => makeKitT(words, english), [words, english]);
}

const units = (k: KitT, prefix: "kit.unit_" | "kit.one_") => Object.fromEntries(TIME_UNITS.map((u) => [u, k(`${prefix}${u}` as KitKey)])) as Record<TimeUnit, string>;
/** The time-range words of `k`'s language, for `timeRangeLabel` and its kin (lib/time-range.ts). */
export function timeWordsOf(k: KitT): TimeWords {
  return { last: k("kit.lastRange"), lastRounded: k("kit.lastRangeRounded"), today: k("kit.today"), thisWeek: k("kit.thisWeek"), now: k("kit.now"), unit: units(k, "kit.unit_"), one: units(k, "kit.one_") };
}
