import { actorName, type Lang } from "@starterkit/shared/aidlc/names";
import type { Actor } from "@starterkit/shared/aidlc/run";
import { en } from "./en";
import { id } from "./id";

/**
 * The AI-DLC two-language catalog (DEC-066), no library: `translate`/`getT` work anywhere (a server component renders
 * text without becoming a client one); client parts read the same `t` through `useT()` (`lang.tsx`).
 */
export type { Lang };
export const LANGS: readonly Lang[] = ["en", "id"];
export type MessageKey = keyof typeof en;
/** The placeholder names a source text uses, so a call must give each one. */
type Holes<S extends string> = S extends `${string}{${infer V}}${infer R}` ? V | Holes<R> : never;
type Vars<K extends MessageKey> = [Holes<(typeof en)[K]>] extends [never] ? [] : [vars: Record<Holes<(typeof en)[K]>, string | number>];
const CATALOG: Record<Lang, Record<MessageKey, string>> = { en, id };

export const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();

export function translate<K extends MessageKey>(lang: Lang, key: K, ...vars: Vars<K>): string {
  const values = (vars[0] ?? {}) as Record<string, string | number>;
  return CATALOG[lang][key].replace(/\{(\w+)\}/g, (_, v: string) => String(values[v] ?? `{${v}}`));
}

export interface T {
  <K extends MessageKey>(key: K, ...vars: Vars<K>): string;
  lang: Lang;
  /** An agent's or a person's role as a job name (decision 19), from the shared map. */
  actor(a: Actor): string;
}
export function getT(lang: Lang): T {
  const t = (<K extends MessageKey>(key: K, ...vars: Vars<K>) => translate(lang, key, ...vars)) as T;
  t.lang = lang;
  t.actor = (a) => actorName(a, lang);
  return t;
}
/** The language from the prefs cookie's value, English when unset or unknown. */
export const langOf = (v: unknown): Lang => (v === "id" ? "id" : "en");
