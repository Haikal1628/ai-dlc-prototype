import type { Metadata } from "next";
import { cookies } from "next/headers";
import { AidlcHomeScreen } from "@/features/aidlc/home-screen";
import { guardedTitle, requirePagePermission } from "@/lib/server/page-guard";
import { Prefetch, reads } from "@/lib/server/prefetch";
import { PREFS_COOKIE, parsePrefs } from "@/lib/shared/prefs";

/** AI-DLC Home (PRD 12.4): any signed-in person; what they see comes from the spaces where they hold aidlc.view. */
export const generateMetadata = (): Promise<Metadata> => guardedTitle("AI-DLC");

export default async function Page() {
  await requirePagePermission(null);
  // The top bar's picked project narrows Home; both summaries are read here, so the first paint is filled either way.
  const project = parsePrefs((await cookies()).get(PREFS_COOKIE)?.value).project;
  return <Prefetch reads={[reads.aidlcHome(), ...(project ? [reads.aidlcHome(project)] : [])]}><AidlcHomeScreen /></Prefetch>;
}
