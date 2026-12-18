"use client";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { makeT, type Lang, type Messages, type T } from "./core";

/**
 * The viewer's language for client parts, set once by the signed-in layout from the prefs cookie (DEC-066), with that
 * language's dictionary only (the layout reads it on the server, `messagesOf`): a route never ships the other one.
 */
const LangContext = createContext<{ lang: Lang; messages: Messages } | null>(null);
export function LangProvider({ value, messages, children }: { value: Lang; messages: Messages; children: ReactNode }) {
  const v = useMemo(() => ({ lang: value, messages }), [value, messages]);
  return <LangContext.Provider value={v}>{children}</LangContext.Provider>;
}
export function useT(): T {
  const v = useContext(LangContext);
  if (!v) throw new Error("useT needs a LangProvider (the signed-in layout sets it)");
  return useMemo(() => makeT(v.lang, v.messages), [v]);
}

/** The viewer's language as a BCP 47 tag for Intl (weekday names on Home's chart). */
export function useLang(): string {
  const v = useContext(LangContext);
  return v?.lang === "id" ? "id-ID" : "en-US";
}
