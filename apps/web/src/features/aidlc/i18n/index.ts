import { en } from "./en";
import { id } from "./id";
import type { SearchWords } from "@/components/shell/aidlc-search-words";
import { KIT_WORDS, type KitKey, type KitWords } from "@starterkit/ui/lib/kit-words";
import { SCREEN_WORDS, type ScreenKey, type ScreenWords } from "@/lib/shared/screen-words";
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

/** The palette's AI-DLC search words in `lang` for `SearchWordsProvider` (Q18b); null in English (the shell's own). */
export function searchWordsOf(lang: Lang): SearchWords | null {
  return lang === "en" ? null : searchWordsIn(CATALOG[lang]);
}
/** A dictionary's search words, in the shell's shape (the roles are the project roles' names). */
export function searchWordsIn(m: Messages): SearchWords {
  return {
    placeholder: m["search.placeholder"], none: m["search.none"], heading: m["search.heading"], failed: m["search.failed"], retry: m["search.retry"],
    busy: m["search.busy"], requests: m["search.requests"], projects: m["search.projects"], people: m["search.people"], pages: m["search.pages"], help: m["search.help"], shortcuts: m["search.shortcuts"],
    personIn: m["search.personIn"], more: m["search.more"],
    roles: { Requester: m["projectRole.Requester"], Owner: m["projectRole.Owner"], Approver: m["projectRole.Approver"], Admin: m["projectRole.Admin"], Observer: m["projectRole.Observer"], Member: m["projectRole.Member"] },
  };
}

/** The shell's AI-DLC navigation labels in `lang` (English label → word) for `NavWordsProvider`; null in English. */
export function navWordsOf(lang: Lang): Record<string, string> | null {
  if (lang === "en") return null;
  const m = CATALOG[lang];
  return { Work: m["nav.work"], "Ask AI": m["nav.ask"], Planning: m["nav.plans"], Security: m["nav.security"], Home: m["nav.home"], Decisions: m["nav.decisions"], Requests: m["nav.requests"], Projects: m["nav.projects"], Help: m["nav.help"], "People and access": m["nav.people"], Roles: m["admin.people.tab.roles"], "People and access / Roles": `${m["nav.people"]} / ${m["admin.people.tab.roles"]}`, Settings: m["nav.settings"], "Organization-wide": m["nav.orgWide"] };
}

/** The design system's words (`kit.*`) in `lang` for `KitWordsProvider`; null in English (the kit's own). */
export function kitWordsOf(lang: Lang): KitWords | null {
  if (lang === "en") return null;
  const m = CATALOG[lang];
  return { lang, words: Object.fromEntries(Object.keys(KIT_WORDS).map((k) => [k, m[k as KitKey]])) as Record<KitKey, string> };
}

/**
 * A page's screen words in `lang` for `ScreenWordsProvider`, only the keys under `prefixes` (the ones its screens read:
 * "user.", "action." …); null in English (the screens' own).
 */
export function screenWordsOf(lang: Lang, prefixes: readonly string[]): ScreenWords | null {
  if (lang === "en") return null;
  const m = CATALOG[lang];
  return { lang, words: Object.fromEntries((Object.keys(SCREEN_WORDS) as ScreenKey[]).filter((k) => prefixes.some((p) => k.startsWith(p))).map((k) => [k, m[k]])) };
}
