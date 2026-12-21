import { actorName, type Lang } from "@starterkit/shared/aidlc/names";
import type { Actor } from "@starterkit/shared/aidlc/run";
import { formatDate, formatDateTime } from "@starterkit/ui/lib/format";
import type { en } from "./en";

/**
 * The catalog's logic without its text: the keys and placeholder types come from the English source as types only,
 * so client code that imports this file ships no dictionary. The server passes the viewer's one dictionary to
 * `LangProvider` (budget bisect 17 Dec: both dictionaries in every route's first load cost 25 KiB).
 */
export type { Lang };
export type MessageKey = keyof typeof en;
export type Messages = Record<MessageKey, string>;
/** The placeholder names a source text uses, so a call must give each one. */
type Holes<S extends string> = S extends `${string}{${infer V}}${infer R}` ? V | Holes<R> : never;
export type Vars<K extends MessageKey> = [Holes<(typeof en)[K]>] extends [never] ? [] : [vars: Record<Holes<(typeof en)[K]>, string | number>];

export const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();

export const fill = (text: string, vars: Record<string, string | number> = {}) => text.replace(/\{(\w+)\}/g, (_, v: string) => String(vars[v] ?? `{${v}}`));

export interface T {
  <K extends MessageKey>(key: K, ...vars: Vars<K>): string;
  lang: Lang;
  /** An agent's or a person's role as a job name (decision 19), from the shared map. */
  actor(a: Actor): string;
  /** A day ("19 Dec", "19 Des") and a day with its time, through format.ts, with the month in the viewer's language. */
  date(ms: number): string;
  dateTime(ms: number): string;
}

/** format.ts writes en-GB three-letter months; Indonesian differs in four of them (Mei, Agu, Okt, Des). */
const ID_MONTHS: Readonly<Record<string, string>> = { May: "Mei", Aug: "Agu", Oct: "Okt", Dec: "Des" };
const months = (lang: Lang, s: string) => (lang === "id" ? s.replace(/\b(May|Aug|Oct|Dec)\b/g, (m) => ID_MONTHS[m]!) : s);

/** `t` over one dictionary: the same function on the server (`getT`) and in client parts (`useT`). */
export function makeT(lang: Lang, messages: Messages): T {
  const t = (<K extends MessageKey>(key: K, ...vars: Vars<K>) => fill(messages[key], vars[0] as Record<string, string | number> | undefined)) as T;
  t.lang = lang;
  t.actor = (a) => actorName(a, lang);
  t.date = (ms) => months(lang, formatDate(ms));
  t.dateTime = (ms) => months(lang, formatDateTime(ms));
  return t;
}
