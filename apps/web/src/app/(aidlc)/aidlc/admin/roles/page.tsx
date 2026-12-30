import type { Metadata } from "next";
import { RolesScreen } from "@/features/aidlc/admin/roles-screen";
import { guardedTitle, requirePagePermission } from "@/lib/server/page-guard";
import { APP_ADMIN_PAGE } from "@/lib/shared/nav";

/** People and access / Roles (F-B3): the app's Admins only (Admin or Superadmin), as its tab; anyone else gets a real 404. */
export const generateMetadata = (): Promise<Metadata> => guardedTitle("Roles");

export default async function Page() {
  await requirePagePermission(APP_ADMIN_PAGE);
  return <RolesScreen />;
}
