import { createElement as h, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@starterkit/ui/ui/tooltip";
import { KitWordsProvider } from "@starterkit/ui/ds/kit-words";
import { PrefsProvider } from "@/lib/client/prefs-context";
import { DEFAULT_PREFS } from "@/lib/shared/prefs";
import { LangProvider } from "../i18n/lang";
import { kitWordsOf, messagesOf, type Lang } from "../i18n";

/** A part's markup in one language, through the same provider the /aidlc layout sets. */
export const html = (node: ReactNode, lang: Lang = "en") => renderToStaticMarkup(inApp(node, lang));
/** The providers the app shell gives every page (providers.tsx) that the parts need: queries (nothing fetched while
 * rendering to markup), tooltips, the viewer's preferences, the language and the design system's words in it (the /aidlc layout). */
export const inApp = (node: ReactNode, lang: Lang = "en") =>
  h(QueryClientProvider, { client: new QueryClient() }, h(TooltipProvider, null, h(PrefsProvider, { initial: { ...DEFAULT_PREFS, lang }, secure: false, children: h(LangProvider, { value: lang, messages: messagesOf(lang), children: h(KitWordsProvider, { words: kitWordsOf(lang), children: node }) }) })));
/** Both languages, for the "every word from the catalog" checks. */
export const both = (node: ReactNode) => ({ en: html(node, "en"), id: html(node, "id") });
