import type { Metadata } from "next";
import { CreatorSwitch } from "@/features/aidlc/admin/creator-switch";
import { EditUser } from "@/features/users/user-form";
import { config } from "@/lib/server/config";
import { guardedTitle, mayOpen, requirePagePermission } from "@/lib/server/page-guard";
import { Prefetch, reads } from "@/lib/server/prefetch";
import { APP_ADMIN_PAGE } from "@/lib/shared/nav";

export const generateMetadata = (): Promise<Metadata> => guardedTitle("Edit user");

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePagePermission("user.edit");
  const { id } = await params;
  // "Can create projects" (PRD 0.74): in the product, for an app Admin (the admin pages' rule).
  const creator = !config().STARTER_MODULES && mayOpen(ctx, APP_ADMIN_PAGE);
  return (
    <Prefetch reads={[reads.user(id), reads.roleOptions(), ...(creator ? [reads.aidlcAdminCreator(id)] : [])]}>
      <EditUser id={id} extra={creator ? <CreatorSwitch userId={id} /> : undefined} />
    </Prefetch>
  );
}
