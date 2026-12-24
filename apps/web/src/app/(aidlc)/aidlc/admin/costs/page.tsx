import type { Metadata } from "next";
import { AdminSpendingScreen } from "@/features/aidlc/admin/spending-screen";
import { guardedTitle, requirePagePermission } from "@/lib/server/page-guard";
import { Prefetch, reads, type SearchParams, toSearch } from "@/lib/server/prefetch";
import { APP_ADMIN_PAGE } from "@/lib/shared/nav";

/** Insights / Spending (Q10, PRD "Area admin"): the app's Admins only (Admin or Superadmin); anyone else gets a real 404. */
export const generateMetadata = (): Promise<Metadata> => guardedTitle("Insights");

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePagePermission(APP_ADMIN_PAGE);
  const sp = toSearch(await searchParams);
  return <Prefetch reads={[reads.aidlcAdminSpending(sp), reads.aidlcAdminSpendRequests(sp)]}><AdminSpendingScreen /></Prefetch>;
}
