"use client";

import { createContext, useContext } from "react";

/**
 * The navigation's words in the viewer's AI-DLC language (English label → word), passed in by the signed-in layout;
 * `wordedSections` / `wordedCrumbs` (lib/shared/nav.ts) apply them on /aidlc pages only. Null: English.
 */
const NavWordsContext = createContext<Readonly<Record<string, string>> | null>(null);
export function NavWordsProvider({ words, children }: { words: Readonly<Record<string, string>> | null; children: React.ReactNode }) {
  return <NavWordsContext.Provider value={words}>{children}</NavWordsContext.Provider>;
}
export const useNavWords = () => useContext(NavWordsContext);
