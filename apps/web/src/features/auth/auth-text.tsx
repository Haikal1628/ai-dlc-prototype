"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { ApiError, errorText } from "@/lib/client/api";
import type { Prefs } from "@/lib/shared/prefs";
import type { AuthKey, AuthWords } from "./words";

export interface AuthT { (key: AuthKey, vars?: Record<string, string | number>): string; lang: Prefs["lang"] }
export function makeAuthT(lang: Prefs["lang"], words: AuthWords): AuthT {
  return Object.assign((key: AuthKey, vars: Record<string, string | number> = {}) => words[key].replace(/\{(\w+)\}/g, (hole, v: string) => String(vars[v] ?? hole)), { lang });
}

const AuthTextContext = createContext<AuthT | null>(null);
/** The sign-in pages' language, set once by their layout from the prefs cookie, with that language's words only. */
export function AuthTextProvider({ lang, words, children }: { lang: Prefs["lang"]; words: AuthWords; children: ReactNode }) {
  return <AuthTextContext.Provider value={useMemo(() => makeAuthT(lang, words), [lang, words])}>{children}</AuthTextContext.Provider>;
}
export function useAuthT(): AuthT {
  const t = useContext(AuthTextContext);
  if (!t) throw new Error("useAuthT needs an AuthTextProvider (the sign-in layout sets it)");
  return t;
}

/**
 * A failed step in the page's language. The API writes its messages in English, so English shows them as they are;
 * Indonesian says the same from the error's code and the step it happened in: `invalid_code` is a used link on the reset
 * page, and `unauthenticated` after a trusted-device sign-in may also mean the device lost its trust. An error without its
 * own words here keeps the server's message rather than hide it.
 */
export function authErrorText(t: AuthT, e: unknown, flow: "password" | "device" | "code" | "reset" = "password"): string {
  if (t.lang === "en") return errorText(e);
  if (!(e instanceof ApiError)) return t("error.unreachable");
  switch (e.code) {
    case "invalid_credentials": return t("error.credentials");
    case "account_inactive": return t("error.inactive");
    case "invalid_code": return t(flow === "reset" ? "error.link" : "error.code");
    case "unauthenticated": return t(flow === "device" ? "error.device" : "error.expired");
    case "rate_limited": {
      const wait = /(\d+) (second|minute)/.exec(e.original);
      return wait ? t(wait[2] === "minute" ? "error.limitedMinutes" : "error.limitedSeconds", { n: wait[1]! }) : t("error.limited");
    }
    case "csrf": case "forbidden": return t("error.reload");
    case "bad_request": return t("error.input");
    case "internal": return t("error.server");
    default: return e.message;
  }
}
