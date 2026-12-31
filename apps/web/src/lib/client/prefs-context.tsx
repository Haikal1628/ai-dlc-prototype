"use client";

import { createContext, type ReactNode, useCallback, useContext, useMemo, useRef, useState } from "react";
import { type Prefs, prefsCookie } from "@/lib/shared/prefs";

const Ctx = createContext<{ prefs: Prefs; update: (patch: Partial<Prefs>) => void } | null>(null);

/**
 * Viewer preferences (sidebar, density) kept in a cookie, so the server renders the right layout on the next load.
 * `forget`: they last only as long as the page (the guided training must not change the viewer's own).
 */
export function PrefsProvider({ initial, secure, forget = false, children }: { initial: Prefs; secure: boolean; forget?: boolean; children: ReactNode }) {
  const [prefs, setPrefs] = useState(initial);
  // The cookie is written at once, not in a state updater React may run later: a server render asked for right after
  // (the language switch's refresh) must read the new choice.
  const current = useRef(initial);
  const update = useCallback((patch: Partial<Prefs>) => {
    const next = { ...current.current, ...patch };
    current.current = next;
    if (!forget) document.cookie = prefsCookie(next, secure);
    document.documentElement.dataset.density = next.density;
    setPrefs(next);
  }, [secure, forget]);
  const value = useMemo(() => ({ prefs, update }), [prefs, update]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePrefs() {
  const v = useContext(Ctx);
  if (!v) throw new Error("usePrefs must be used inside PrefsProvider");
  return v;
}
