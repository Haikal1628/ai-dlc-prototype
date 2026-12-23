import type { Metadata } from "next";
import { PersonProjectList } from "@/features/aidlc/admin/person-projects";
import { UserDetail } from "@/features/users/user-detail";
import { config } from "@/lib/server/config";
import { guardedTitle, mayOpen, requirePagePermission } from "@/lib/server/page-guard";
import { Prefetch, reads, type SearchParams, toSearch } from "@/lib/server/prefetch";
import { APP_ADMIN_PAGE } from "@/lib/shared/nav";

export const generateMetadata = (): Promise<Metadata> => guardedTitle("User");

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const ctx = await requirePagePermission("user.view");
  const { id } = await params;
  // The user, their sessions and trusted devices, the Superadmin check and their spaces (the starter kit's, space.view
  // only) in one server pass (no detail → sessions waterfall). The product shows the person's projects to an app Admin
  // instead of spaces (PRD decision 31).
  const starter = config().STARTER_MODULES;
  const projects = !starter && mayOpen(ctx, APP_ADMIN_PAGE);
  const list = [reads.user(id), reads.userSessions(id, toSearch(await searchParams)), reads.userDevices(id), reads.superadmins(),
    ...(starter && ctx.perms.includes("space.view") ? [reads.userSpaces(id)] : []), ...(projects ? [reads.aidlcAdminPerson(id)] : [])];
  return (
    <Prefetch reads={list}>
      <UserDetail id={id} projects={projects ? <PersonProjectList userId={id} /> : undefined} />
    </Prefetch>
  );
}
