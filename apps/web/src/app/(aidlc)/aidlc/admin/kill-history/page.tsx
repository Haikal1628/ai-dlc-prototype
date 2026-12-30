import type { Metadata } from "next";
import { KillHistoryScreen } from "@/features/aidlc/admin/kill-history-screen";
import { guardedTitle, requirePagePermission } from "@/lib/server/page-guard";
import { Prefetch, reads, type SearchParams, toSearch } from "@/lib/server/prefetch";
import { APP_ADMIN_PAGE } from "@/lib/shared/nav";

/** Settings / Kill switch history (Q12, PRD 0.84): the app's Admins only (Admin or Superadmin); anyone else gets a real 404. */
export const generateMetadata = (): Promise<Metadata> => guardedTitle("Settings");

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePagePermission(APP_ADMIN_PAGE);
  const sp = toSearch(await searchParams);
  return <Prefetch reads={[reads.aidlcAdminKillHistory(sp)]}><KillHistoryScreen /></Prefetch>;
}
