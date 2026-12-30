"use client";
import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useNavStarter } from "@/components/shell/nav-words";
import { setFailWords } from "@/lib/client/api";
import { inProductLanguage } from "@/lib/shared/nav";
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
/** The same language with a few texts said otherwise below here: the 3D office at a security check, which is no request. */
export function LangWords({ words, children }: { words: Partial<Messages>; children: ReactNode }) {
  const v = useContext(LangContext);
  if (!v) throw new Error("LangWords needs a LangProvider");
  return <LangProvider value={v.lang} messages={useMemo(() => ({ ...v.messages, ...words }), [v, words])}>{children}</LangProvider>;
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

/**
 * Gives the API client this page's words for a failed call, on the pages in the viewer's language (`inProductLanguage`).
 * During render, as `AuthProvider` gives the CSRF token: a child's first query runs before an effect here would; the
 * effect takes them back once the shell is gone (a sign-in page, the starter kit). Browser only: the server module is
 * shared by all requests.
 */
export function FailWords() {
  const v = useContext(LangContext), here = inProductLanguage(usePathname(), useNavStarter());
  const words = useMemo(() => (here && v ? { lang: v.lang, words: v.messages } : null), [here, v]);
  if (typeof window !== "undefined") setFailWords(words);
  useEffect(() => { setFailWords(words); return () => setFailWords(null); }, [words]);
  return null;
}
