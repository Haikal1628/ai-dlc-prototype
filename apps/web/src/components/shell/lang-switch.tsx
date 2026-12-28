"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import { Segmented } from "@starterkit/ui/ds";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { Icon } from "@starterkit/ui/ui/icon";
import { SpinnerIcon } from "@starterkit/ui/ui/icons";
import { usePrefs } from "@/lib/client/prefs-context";
import { inProductLanguage, pageLang } from "@/lib/shared/nav";
import { useNavStarter } from "./nav-words";
import type { Prefs } from "@/lib/shared/prefs";

type Lang = Prefs["lang"];
const OPTIONS = [{ value: "en", label: "EN" }, { value: "id", label: "ID" }] as const satisfies readonly { value: Lang; label: string }[];
/** Each language named in its own words, so a reader of either finds it (PRD 1.11 §12.1). */
export const LANG_LABEL: Record<Lang, string> = { en: "Language: English", id: "Bahasa: Indonesia" };

/**
 * The AI-DLC language (PRD 1.11 §12.1, FR-UI-34). The choice goes to the prefs cookie at once, then the server renders
 * the page again in a transition: React keeps the old text on screen until the new one has arrived and swaps it once
 * (no flicker, no keys or blanks), and the URL, the scroll position and the open tab stay. Meanwhile the control shows a
 * spinner (after the usual LOADING delay). Only on the pages in two languages (`inProductLanguage`: /aidlc, and in this product /users and /audit).
 */
/**
 * Where the control is: on those pages, its own row in the sidebar footer above the account row; with the sidebar collapsed
 * (too narrow for EN|ID) a Language group in the account menu instead, so switching is never impossible (design, 21 Dec).
 */
export function langPlace(path: string, collapsed: boolean, starter: boolean): "footer" | "menu" | null {
  if (!inProductLanguage(path, starter)) return null;
  return collapsed ? "menu" : "footer";
}

export function useLangSwitch() {
  const router = useRouter();
  const { prefs, update } = usePrefs();
  const [pending, start] = useTransition();
  const pick = (lang: Lang) => {
    if (lang === prefs.lang) return;
    update({ lang });
    start(() => router.refresh());
  };
  return { lang: prefs.lang, pick, pending };
}

export function LangSwitch({ collapsed = false }: { collapsed?: boolean }) {
  const path = usePathname();
  const starter = useNavStarter();
  const { lang, pick, pending } = useLangSwitch();
  const busy = useDelayedFlag(pending);
  useEffect(() => { document.documentElement.lang = pageLang(path, starter, lang); }, [path, starter, lang]);
  if (langPlace(path, collapsed, starter) !== "footer") return null;
  return (
    <div data-slot="lang-switch" aria-busy={busy || undefined} className="relative">
      <Segmented value={lang} onChange={pick} label={LANG_LABEL[lang]} options={OPTIONS} fill />
      {busy && <Icon icon={SpinnerIcon} className="absolute top-2 right-2 z-10 size-4 text-fg-3 motion-safe:animate-spin" />}
    </div>
  );
}
