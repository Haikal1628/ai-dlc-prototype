import { CHANGE_WORDS, type ChangeKey, type ChangeWords } from "@starterkit/shared/audit-changes";
import type { WordOf } from "./words/fill";

/** The change presentation's words (`readableActivityChanges`, `activityHighlights`) in the page's language, English where it has none. */
export const changeWordsOf = (t: WordOf): ChangeWords => ({
  lang: t.lang,
  words: Object.fromEntries((Object.keys(CHANGE_WORDS) as ChangeKey[]).map((k) => [k, t.word(`change.${k}`) ?? CHANGE_WORDS[k]])) as Record<ChangeKey, string>,
});
