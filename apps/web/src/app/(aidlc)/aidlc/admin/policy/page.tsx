import type { Metadata } from "next";
import { GroundRulesScreen } from "@/features/aidlc/admin/ground-rules-screen";
import { guardedTitle, requirePagePermission } from "@/lib/server/page-guard";
import { Prefetch, reads } from "@/lib/server/prefetch";
import { APP_ADMIN_PAGE } from "@/lib/shared/nav";

/** Settings / Ground rules (Q12, Q35, PRD "Area admin"): the app's Admins only (Admin or Superadmin); anyone else gets a real 404. */
export const generateMetadata = (): Promise<Metadata> => guardedTitle("Settings");

export default async function Page() {
  await requirePagePermission(APP_ADMIN_PAGE);
  return <Prefetch reads={[reads.aidlcAdminPolicy()]}><GroundRulesScreen /></Prefetch>;
}
