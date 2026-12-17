import { en } from "./en";
import { id } from "./id";
import { fill, makeT, type Lang, type MessageKey, type Messages, type T, type Vars } from "./core";

/**
 * The AI-DLC two-language catalog (DEC-066), no library: `translate`/`getT` work anywhere on the server (a server
 * component renders text without becoming a client one). Client parts never import this file as a value: they read `t`
 * through `useT()` (`lang.tsx`) over the one dictionary the layout passes (`messagesOf`).
 */
export { makeT, placeholders } from "./core";
export type { Lang, MessageKey, Messages, T } from "./core";
export const LANGS: readonly Lang[] = ["en", "id"];
const CATALOG: Record<Lang, Messages> = { en, id };

/** The viewer's one dictionary, for the layout to pass to `LangProvider`. */
export const messagesOf = (lang: Lang): Messages => CATALOG[lang];

export function translate<K extends MessageKey>(lang: Lang, key: K, ...vars: Vars<K>): string {
  return fill(CATALOG[lang][key], vars[0] as Record<string, string | number> | undefined);
}

export const getT = (lang: Lang): T => makeT(lang, CATALOG[lang]);
/** The language from the prefs cookie's value, English when unset or unknown. */
export const langOf = (v: unknown): Lang => (v === "id" ? "id" : "en");
