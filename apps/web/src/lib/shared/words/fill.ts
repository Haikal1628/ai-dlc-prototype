/**
 * Screen words without any words: what the client parts share to read a page's language over their own English
 * (`useScreenT(english)` in `components/screen-words.tsx`). It imports no word list, so a part carries only its own.
 */
export type Words = Readonly<Record<string, string>>;
export type WordVars = Record<string, string | number>;
/** One language's screen words, `lang` its tag; a page passes only the prefixes its screens read (`screenWordsOf`). */
export type ScreenWords = { lang: string; words: Partial<Record<string, string>> };
/** A sentence with its `{holes}` filled; a hole with no value stays as written. */
export const fillWords = (text: string, vars: WordVars = {}) => text.replace(/\{(\w+)\}/g, (hole, v: string) => String(vars[v] ?? hole));
/** The words a pure helper takes: `useScreenT()`'s `t`, or its English (`englishOf`). */
export type Say<K extends string> = (key: K, vars?: WordVars) => string;
export const englishOf = <E extends Words>(english: E): Say<keyof E & string> => (key, vars) => fillWords(english[key]!, vars);
/** A page's word for a key outside a part's own English (an activity action, event, method or change word). */
export type WordOf = { lang: string | undefined; word(key: string): string | undefined };
