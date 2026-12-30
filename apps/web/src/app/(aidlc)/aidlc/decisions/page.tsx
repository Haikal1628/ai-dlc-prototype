import type { Metadata } from "next";
import { cookies } from "next/headers";
import { AidlcDecisionsScreen } from "@/features/aidlc/decisions-screen";
import { guardedTitle, requirePagePermission } from "@/lib/server/page-guard";
import { Prefetch, reads, type SearchParams, toSearch } from "@/lib/server/prefetch";
import { PREFS_COOKIE, parsePrefs } from "@/lib/shared/prefs";

/** AI-DLC Decisions (PRD 12.4, decision 0.31): any signed-in person; across the spaces where they hold aidlc.view, like Home. */
export const generateMetadata = (): Promise<Metadata> => guardedTitle("Decisions");

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePagePermission(null);
  const sp = toSearch(await searchParams);
  // The top bar's project narrows the list; Home's summary names the projects the bar offers.
  const project = parsePrefs((await cookies()).get(PREFS_COOKIE)?.value).project;
  return <Prefetch reads={[reads.aidlcHome(), reads.aidlcDecisions(sp, project)]}><AidlcDecisionsScreen /></Prefetch>;
}
