import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { kitWordsOf, messagesOf, navWordsOf, searchWordsOf } from "@/features/aidlc/i18n";
import { isTraining } from "@/features/aidlc/training/list";
import { recorded } from "@/features/aidlc/training/recorded";
import { AidlcTrainingScreen } from "@/features/aidlc/training-screen";
import { guardedTitle, requirePagePermission } from "@/lib/server/page-guard";
import { PREFS_COOKIE, parsePrefs } from "@/lib/shared/prefs";

/** A guided training of Help, for any signed-in person: outside the signed-in frame, since it brings its own around an example. */
export const generateMetadata = (): Promise<Metadata> => guardedTitle("Training");

export default async function Page({ params }: { params: Promise<{ kind: string }> }) {
  const { user } = await requirePagePermission(null);
  const { kind } = await params;
  if (!isTraining(kind)) notFound();
  const prefs = parsePrefs((await cookies()).get(PREFS_COOKIE)?.value), lang = prefs.lang;
  return <AidlcTrainingScreen kind={kind} lang={lang} messages={messagesOf(lang)} nav={navWordsOf(lang)} kit={kitWordsOf(lang)} search={searchWordsOf(lang)}
    prefs={{ ...prefs, views: {}, columns: {}, space: null, project: null }} viewer={user.id} recorded={recorded(kind, lang)} />;
}
