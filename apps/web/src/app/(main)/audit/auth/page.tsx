import type { Metadata } from "next";
import { AuthLogPage } from "@/features/audit/auth-log-page";
import { guardedTitle, requirePagePermission } from "@/lib/server/page-guard";
import { Prefetch, reads, type SearchParams, toSearch } from "@/lib/server/prefetch";
import { ScreenWordsProvider } from "@/components/screen-words";
import { screenWordsOf, translate } from "@/features/aidlc/i18n";
import { config } from "@/lib/server/config";
import { viewerLang } from "@/lib/server/viewer-lang";

export const generateMetadata = async (): Promise<Metadata> =>
  guardedTitle(config().STARTER_MODULES ? "Sign-in log" : translate(await viewerLang(), "audit.title"));

/** The product's Audit page reads the viewer's language (decision 6): its own words, the time controls' and the sign-in events'. */
const WORDS = ["audit.", "event.", "method.", "time."];

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePagePermission("audit.view");
  const words = config().STARTER_MODULES ? null : screenWordsOf(await viewerLang(), WORDS);
  return <Prefetch reads={[reads.authLog(toSearch(await searchParams))]}><ScreenWordsProvider words={words}><AuthLogPage /></ScreenWordsProvider></Prefetch>;
}
