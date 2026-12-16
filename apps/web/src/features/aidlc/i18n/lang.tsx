"use client";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { getT, type Lang, type T } from "./index";

/** The viewer's language for client parts, set once by the /aidlc layout from the prefs cookie (DEC-066). */
const LangContext = createContext<Lang>("en");
export function LangProvider({ value, children }: { value: Lang; children: ReactNode }) {
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}
export function useT(): T {
  const lang = useContext(LangContext);
  return useMemo(() => getT(lang), [lang]);
}
