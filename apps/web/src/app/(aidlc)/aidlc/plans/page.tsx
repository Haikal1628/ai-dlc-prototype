import type { Metadata } from "next";
import { cookies } from "next/headers";
import { AidlcPlansScreen } from "@/features/aidlc/plans-screen";
import { guardedTitle, requirePagePermission } from "@/lib/server/page-guard";
import { Prefetch, reads, type SearchParams, toSearch } from "@/lib/server/prefetch";
import { PREFS_COOKIE, parsePrefs } from "@/lib/shared/prefs";

/** AI-DLC Planning (PRD 1.53): any signed-in person; the product plans of the spaces where they hold aidlc.view, like Requests. */
export const generateMetadata = (): Promise<Metadata> => guardedTitle("Planning");

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePagePermission(null);
  const sp = toSearch(await searchParams);
  const project = parsePrefs((await cookies()).get(PREFS_COOKIE)?.value).project;
  return <Prefetch reads={[reads.aidlcHome(), reads.aidlcPlans(sp, project)]}><AidlcPlansScreen /></Prefetch>;
}
