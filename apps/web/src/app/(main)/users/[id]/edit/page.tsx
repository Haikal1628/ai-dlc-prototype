import type { Metadata } from "next";
import { PersonProjects } from "@/features/aidlc/admin/person-projects";
import { EditUser } from "@/features/users/user-form";
import { config } from "@/lib/server/config";
import { guardedTitle, mayOpen, requirePagePermission } from "@/lib/server/page-guard";
import { Prefetch, reads } from "@/lib/server/prefetch";
import { APP_ADMIN_PAGE } from "@/lib/shared/nav";

export const generateMetadata = (): Promise<Metadata> => guardedTitle("Edit user");

/**
 * The starter kit's form lists every role; the product's has the Admin switch and, under it, the line about project
 * roles, with the person's projects for an app Admin (PRD decision 31).
 */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePagePermission("user.edit");
  const { id } = await params;
  if (config().STARTER_MODULES) return <Prefetch reads={[reads.user(id), reads.roleOptions()]}><EditUser id={id} /></Prefetch>;
  const admin = mayOpen(ctx, APP_ADMIN_PAGE);
  return (
    <Prefetch reads={[reads.user(id), ...(admin ? [reads.aidlcAdminPerson(id)] : [])]}>
      <EditUser id={id} projectRoles={<PersonProjects userId={admin ? id : undefined} />} />
    </Prefetch>
  );
}
