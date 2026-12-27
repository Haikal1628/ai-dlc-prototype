import { ACTION_LABEL, EVENT_LABEL, METHOD_LABEL } from "@starterkit/shared/audit";
import { CHANGE_WORDS } from "@starterkit/shared/audit-changes";
import { AUDIT_ENTRY_WORDS } from "./words/audit-entry-words";
import { DEVICES_WORDS, NOT_FOUND_WORDS, SESSIONS_WORDS, TIME_WORDS } from "./words/shell-words";
import { FORM_WORDS, USER_WORDS } from "./words/user-words";

export type { ScreenWords } from "./words/fill";

type Prefixed<P extends string, T extends Record<string, string>> = { [K in keyof T & string as `${P}${K}`]: T[K] };
const prefixed = <P extends string, T extends Record<string, string>>(p: P, t: T) => Object.fromEntries(Object.entries(t).map(([k, v]) => [`${p}${k}`, v])) as Prefixed<P, T>;

/**
 * Every word of the product's people and audit screens (/users below its list, /audit/*), English as the source
 * (Alvien's decision 6): the AI-DLC catalog spreads them into its English and `id.ts` translates every one, and a page
 * in the product's language passes its screens' Indonesian ones to `ScreenWordsProvider` (`screenWordsOf`). The server
 * and the tests read this; a client part imports only its own group (`./words/*`), so no page carries the rest. Stored
 * values (names, role names, permission names, IDs, CSV files) are never here: only labels and sentences.
 */
export const SCREEN_WORDS = {
  ...NOT_FOUND_WORDS, ...SESSIONS_WORDS, ...DEVICES_WORDS, ...TIME_WORDS, ...USER_WORDS, ...FORM_WORDS, ...AUDIT_ENTRY_WORDS,
  // The activity log's vocabulary (packages/shared/audit.ts), each action, sign-in event and method by its own name.
  ...prefixed("action.", ACTION_LABEL),
  ...prefixed("event.", EVENT_LABEL),
  ...prefixed("method.", METHOD_LABEL),
  // What an activity entry changed, as the comparison and the table's preview write it (packages/shared/audit-changes.ts).
  ...prefixed("change.", CHANGE_WORDS),
};
export type ScreenKey = keyof typeof SCREEN_WORDS;
