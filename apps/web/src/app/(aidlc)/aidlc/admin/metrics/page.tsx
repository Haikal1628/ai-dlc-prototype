import type { Metadata } from "next";
import { AdminResultsScreen } from "@/features/aidlc/admin/results-screen";
import { guardedTitle, requirePagePermission } from "@/lib/server/page-guard";
import { Prefetch, reads, type SearchParams, toSearch } from "@/lib/server/prefetch";
import { APP_ADMIN_PAGE } from "@/lib/shared/nav";

/** Insights / Results (Q9, PRD "Area admin"): the app's Admins only (Admin or Superadmin); anyone else gets a real 404. */
export const generateMetadata = (): Promise<Metadata> => guardedTitle("Insights");

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePagePermission(APP_ADMIN_PAGE);
  return <Prefetch reads={[reads.aidlcAdminResults(toSearch(await searchParams))]}><AdminResultsScreen /></Prefetch>;
}
