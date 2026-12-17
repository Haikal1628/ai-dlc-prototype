"use client";

import { createContext, useContext, type ReactNode } from "react";

const TitleAside = createContext<ReactNode>(null);

/**
 * What the product puts beside every page title (curated bar, PRD 0.55: the AI-DLC mode as a dot and a word). The layout
 * passes it to AppShell, a feature never imports the shell's slot; a page that names its own `status` keeps that.
 */
export function TitleAsideProvider({ value, children }: { value: ReactNode; children: ReactNode }) {
  return <TitleAside.Provider value={value}>{children}</TitleAside.Provider>;
}
export const useTitleAside = (): ReactNode => useContext(TitleAside);
