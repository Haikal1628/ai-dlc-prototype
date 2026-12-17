import type { Metadata } from "next";
import { cookies } from "next/headers";
import { PREFS_COOKIE, parsePrefs } from "@/lib/shared/prefs";
import { guardedTitle, requireCatalog } from "@/lib/server/page-guard";
import { langOf, messagesOf } from "@/features/aidlc/i18n";
import { PartsPreview } from "@/features/aidlc/parts-preview";

/** The AI-DLC parts preview (W1.0 review), hidden like the design system pages; `?lang=id` shows the Indonesian words. */
export const generateMetadata = (): Promise<Metadata> => guardedTitle("AI-DLC parts");

export default async function AidlcPartsPage({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  requireCatalog();
  const q = (await searchParams).lang;
  const lang = q ? langOf(q) : parsePrefs((await cookies()).get(PREFS_COOKIE)?.value).lang;
  return <PartsPreview lang={lang} messages={messagesOf(lang)} />;
}
