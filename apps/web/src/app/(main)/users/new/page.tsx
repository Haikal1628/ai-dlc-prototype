import type { Metadata } from "next";
import { PersonProjects } from "@/features/aidlc/admin/person-projects";
import { CreateUser } from "@/features/users/user-form";
import { config } from "@/lib/server/config";
import { guardedTitle, requirePagePermission } from "@/lib/server/page-guard";
import { Prefetch, reads } from "@/lib/server/prefetch";

export const generateMetadata = (): Promise<Metadata> => guardedTitle("New user");

/** The starter kit's form lists every role; the product's starts with Admin off, so no role (PRD decision 31). */
export default async function Page() {
  await requirePagePermission("user.create");
  if (config().STARTER_MODULES) return <Prefetch reads={[reads.roleOptions()]}><CreateUser /></Prefetch>;
  return <CreateUser projectRoles={<PersonProjects />} />;
}
