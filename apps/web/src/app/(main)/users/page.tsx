import type { Metadata } from "next";
import { PeopleScreen } from "@/features/aidlc/admin/people-screen";
import { config } from "@/lib/server/config";
import { guardedTitle, mayOpen, requirePagePermission } from "@/lib/server/page-guard";
import { Prefetch, reads, type SearchParams, toSearch } from "@/lib/server/prefetch";
import { APP_ADMIN_PAGE } from "@/lib/shared/nav";
import { translate } from "@/features/aidlc/i18n";
import { viewerLang } from "@/lib/server/viewer-lang";
import { ScreenWordsProvider } from "@/components/screen-words";
import { screenWordsOf } from "@/features/aidlc/i18n";

export const generateMetadata = async (): Promise<Metadata> =>
  guardedTitle(config().STARTER_MODULES ? "Users" : translate(await viewerLang(), "nav.people"));

/**
 * /users: the starter kit's Users page while the deployment shows the starter modules; otherwise People and access
 * (F-B3), whose list depends on the viewer: an app Admin (the Roles page's rule, APP_ADMIN_PAGE) reads the people list
 * with every project and its filter's project names, anyone else the users list.
 */
export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requirePagePermission("user.view");
  const sp = toSearch(await searchParams);
  if (config().STARTER_MODULES) {
    // Only in its branch: a deployment of the product never renders the starter's screen, so its code never comes
    // with the page (the route sits at the first-load budget, design 23 Dec 2026).
    const { UsersPage } = await import("@/features/users/users-page");
    return <Prefetch reads={[reads.users(sp), reads.roleOptions(), reads.superadmins()]}><UsersPage /></Prefetch>;
  }
  const admin = mayOpen(ctx, APP_ADMIN_PAGE);
  // The list's own words come from the AI-DLC catalog; its toolbar's time controls read the screen words (time.*).
  return <Prefetch reads={admin ? [reads.aidlcAdminPeople(sp)] : [reads.users(sp)]}><ScreenWordsProvider words={screenWordsOf(await viewerLang(), ["time."])}><PeopleScreen admin={admin} /></ScreenWordsProvider></Prefetch>;
}
