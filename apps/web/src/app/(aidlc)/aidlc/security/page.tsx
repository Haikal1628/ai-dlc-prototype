import type { Metadata } from "next";
import { cookies } from "next/headers";
import { AidlcChecksScreen } from "@/features/aidlc/checks-screen";
import { guardedTitle, requirePagePermission } from "@/lib/server/page-guard";
import { Prefetch, reads, type SearchParams, toSearch } from "@/lib/server/prefetch";
import { PREFS_COOKIE, parsePrefs } from "@/lib/shared/prefs";

/** AI-DLC Security (PRD 19.9): any signed-in person; the API lists the checks of the projects they may see and the ones they started. */
export const generateMetadata = (): Promise<Metadata> => guardedTitle("Security");

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePagePermission(null);
  const sp = toSearch(await searchParams);
  const project = parsePrefs((await cookies()).get(PREFS_COOKIE)?.value).project;
  return <Prefetch reads={[reads.aidlcHome(), reads.aidlcChecks(sp, project)]}><AidlcChecksScreen /></Prefetch>;
}
