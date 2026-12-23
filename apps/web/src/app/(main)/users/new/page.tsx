import type { Metadata } from "next";
import { PersonProjects } from "@/features/aidlc/admin/person-projects";
import { CreateUser } from "@/features/users/user-form";
import { config } from "@/lib/server/config";
import { guardedTitle, requirePagePermission } from "@/lib/server/page-guard";
import { Prefetch, reads } from "@/lib/server/prefetch";
import { ScreenWordsProvider } from "@/components/screen-words";
import { screenWordsOf, translate } from "@/features/aidlc/i18n";
import { viewerLang } from "@/lib/server/viewer-lang";

export const generateMetadata = async (): Promise<Metadata> =>
  guardedTitle(config().STARTER_MODULES ? "New user" : translate(await viewerLang(), "form.newTitle"));

const FORM_WORDS = ["notFound.", "user.", "form."];

/** The starter kit's form lists every role; the product's starts with Admin off, so no role (PRD decision 31). */
export default async function Page() {
  await requirePagePermission("user.create");
  if (config().STARTER_MODULES) return <Prefetch reads={[reads.roleOptions()]}><CreateUser /></Prefetch>;
  // The product's people pages are in the viewer's language (decision 6): only the words this form reads.
  return <ScreenWordsProvider words={screenWordsOf(await viewerLang(), FORM_WORDS)}><CreateUser projectRoles={<PersonProjects />} /></ScreenWordsProvider>;
}
