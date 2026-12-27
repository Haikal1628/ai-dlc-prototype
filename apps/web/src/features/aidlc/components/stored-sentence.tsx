"use client";
import { useSyncExternalStore } from "react";
import { useT } from "../i18n/lang";

type Say = typeof import("../stored-text").storedText;
let say: Say | null = null, asked = false;
const waiting = new Set<() => void>();
function subscribe(wake: () => void) {
  waiting.add(wake);
  if (!asked) {
    asked = true;
    // A chunk that cannot load must not take the card down: the sentence then shows as recorded.
    void import("../stored-text").then((m): Say => m.storedText, (): Say => (_t, text) => text).then((f) => { say = f; for (const w of waiting) w(); });
  }
  return () => { waiting.delete(wake); };
}

/**
 * One recorded sentence in the viewer's words (`storedText`). Its catalog loads on demand, once per page, so the run page's
 * first load stays light; until then the recorded text holds the place, unseen and unread.
 */
export function StoredSentence({ text }: { text: string }) {
  const t = useT();
  const known = useSyncExternalStore(subscribe, () => say, () => null);
  return known ? <>{known(t, text)}</> : <span className="invisible">{text}</span>;
}
