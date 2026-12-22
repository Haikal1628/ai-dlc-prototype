import type { Metadata } from "next";
import { AdminAuditScreen } from "@/features/aidlc/admin/audit-screen";
import { guardedTitle, requirePagePermission } from "@/lib/server/page-guard";
import { Prefetch, reads, type SearchParams, toSearch } from "@/lib/server/prefetch";
import { APP_ADMIN_PAGE } from "@/lib/shared/nav";

/** Audit / Run decisions (Q11, PRD "Area admin"): the app's Admins only (Admin or Superadmin); anyone else gets a real 404. */
export const generateMetadata = (): Promise<Metadata> => guardedTitle("Audit");

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePagePermission(APP_ADMIN_PAGE);
  const sp = toSearch(await searchParams);
  return <Prefetch reads={[reads.aidlcAdminDecisions(sp), reads.aidlcAdminDecisionList(sp), ...(sp.get("decision") ? [reads.aidlcAdminDecision(sp.get("decision")!)] : [])]}><AdminAuditScreen /></Prefetch>;
}
