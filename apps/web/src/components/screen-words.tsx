"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { formatDateTime, formatDateTimeLong, monthsIn } from "@starterkit/ui/lib/format";
import { actionLabel } from "@starterkit/shared/audit";
import { CHANGE_WORDS, type ChangeKey, type ChangeWords } from "@starterkit/shared/audit-changes";
import { screenText, type ScreenKey, type ScreenVars, type ScreenWords } from "@/lib/shared/screen-words";

export interface ScreenT {
  (key: ScreenKey, vars?: ScreenVars): string;
  /** The words' language, or undefined for the screens' own English. */
  lang: string | undefined;
  /** An activity action's name; an action this build doesn't know keeps its English label (or the action as recorded). */
  action(action: string): string;
  /** A time as format.ts writes it, with the month in the words' language. */
  dateTime(ms: number): string;
  dateTimeLong(ms: number): string;
  /** The change presentation's words (`readableActivityChanges`, `activityHighlights`) in the words' language. */
  changes: ChangeWords;
}

function makeScreenT(words: ScreenWords | null): ScreenT {
  const own = (words?.words ?? {}) as Partial<Record<string, string>>;
  const t = ((key: ScreenKey, vars?: ScreenVars) => screenText(words?.words, key, vars)) as ScreenT;
  t.lang = words?.lang;
  t.action = (a) => own[`action.${a}`] ?? actionLabel(a);
  t.dateTime = (ms) => monthsIn(t.lang, formatDateTime(ms));
  t.dateTimeLong = (ms) => monthsIn(t.lang, formatDateTimeLong(ms));
  t.changes = { lang: t.lang, words: Object.fromEntries((Object.keys(CHANGE_WORDS) as ChangeKey[]).map((k) => [k, own[`change.${k}`] ?? CHANGE_WORDS[k]])) as Record<ChangeKey, string> };
  return t;
}

const ScreenWordsContext = createContext<ScreenWords | null>(null);
/**
 * A page's screen words in the product's language (`screenWordsOf` on the server, only the prefixes its screens read);
 * null, or no provider (the starter kit, /me): the screens' English (`SCREEN_WORDS`).
 */
export function ScreenWordsProvider({ words, children }: { words: ScreenWords | null; children: ReactNode }) {
  return <ScreenWordsContext.Provider value={words}>{children}</ScreenWordsContext.Provider>;
}
export function useScreenT(): ScreenT {
  const words = useContext(ScreenWordsContext);
  return useMemo(() => makeScreenT(words), [words]);
}
