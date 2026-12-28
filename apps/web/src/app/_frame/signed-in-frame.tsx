import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { MotionLayer, PageTransitionRoot } from "@starterkit/ui/motion";
import { QueryProvider } from "@/components/query-provider";
import { AppShell, type ShellSlots } from "@/components/shell/app-shell";
import { NotificationBell } from "@/features/notifications/notification-bell";
import { SpaceSwitcher } from "@/features/spaces/space-switcher";
import { AuthProvider } from "@/lib/client/auth-context";
import { PrefsProvider } from "@/lib/client/prefs-context";
import { config } from "@/lib/server/config";
import { catalogHidden, openSpace, requirePagePermission, spaceIdOf, mayOpen } from "@/lib/server/page-guard";
import { Prefetch, reads } from "@/lib/server/prefetch";
import { pagePerm } from "@/lib/shared/nav";
import { PREFS_COOKIE, parsePrefs, type Prefs } from "@/lib/shared/prefs";

/**
 * The signed-in frame, once for both signed-in route groups: (main) (the product's pages, with the AI-DLC shell parts)
 * and (starter) (the starter kit's modules, without them, so their first load carries none of features/aidlc).
 *
 * The design-system catalog while the deployment hides it → a real 404 (catalogHidden); no session → sign-in; a page the
 * role can't open → a real 404 on a document load (pagePerm, and for `/spaces/<id>/…` the caller's access to that space,
 * checked here before anything streams; the page's own guard covers client navigations); then auth context (user,
 * permissions, CSRF token), prefs, query client, the space switcher's list (server-prefetched, so every page's shell
 * renders it filled), shell. MotionLayer: the deferred Framer layer (loaded after idle, never in first-load JS);
 * PageTransitionRoot: the page crossfade around the page slot once it is loaded (the CSS enter in template.tsx until then).
 *
 * `aidlc`: the AI-DLC frame of PRD 12.4 (the floating sidebar with the project picker and mode, the kill switch banner,
 * the counts, the role on the name card), used while the deployment hides the starter modules and no password must
 * change. `wrap`: what goes around the shell, given the viewer's language (the AI-DLC dictionary and the navigation's
 * words, which /aidlc pages read). Both are passed by the (main) layout only, so nothing here imports features/aidlc.
 */
export async function SignedInFrame({ aidlc, wrap, children }: { aidlc?: ShellSlots; wrap?: (shell: React.ReactNode, lang: Prefs["lang"]) => React.ReactNode; children: React.ReactNode }) {
  const h = await headers();
  const path = h.get("x-pathname") ?? "/";
  // The catalog while the deployment hides it: the unknown page's 404 for everyone, so before the sign-in redirect.
  if (catalogHidden(path)) notFound();
  const { user, perms, grantablePermissions, csrf } = await requirePagePermission(null);
  // Document loads only: a client navigation or router.refresh (an RSC request) keeps the shell and lets the page's own
  // guard render "Page not found" inside it.
  const need = pagePerm(path);
  if (need && !mayOpen({ user, perms }, need) && h.get("rsc") !== "1") notFound();
  // A space page: membership comes from the API (openSpace, cached for the page in the same request). Checked here, not
  // only in spaces/[spaceId]/layout.tsx: that layout renders inside this segment's loading boundary, after the response
  // has started, so its notFound() alone answers 200.
  const spaceId = spaceIdOf(path);
  if (spaceId && h.get("rsc") !== "1") {
    const space = await openSpace(spaceId);
    if (/^\/spaces\/[^/]+\/mappings(?:[/?#]|$)/.test(path) && !space?.can.includes(/^\/spaces\/[^/]+\/mappings\/bindings(?:[?#]|$)/.test(path) ? "member.manage" : "mapping.view")) notFound();
    if (!space || (/^\/spaces\/[^/]+\/reports(?:[/?#]|$)/.test(path) && !space.can.includes("report.view"))) notFound();
  }
  const prefs = parsePrefs((await cookies()).get(PREFS_COOKIE)?.value);
  // Not while a password must change: the API answers nothing else.
  const product = !!aidlc && !config().STARTER_MODULES && !user.mustChangePassword;
  const slots = product ? aidlc : {};
  return (
    <AuthProvider user={user} perms={perms} grantablePermissions={grantablePermissions} csrf={csrf} showcase={config().DESIGN_SYSTEM_PAGES} starter={config().STARTER_MODULES}>
      <PrefsProvider initial={prefs} secure={process.env.COOKIE_SECURE === "true"}>
        <QueryProvider>
          <Prefetch reads={[reads.spaceOptions(), ...(product ? [reads.aidlcHome(), reads.aidlcWorker()] : !user.mustChangePassword ? [reads.notificationSummary(), reads.notificationPreferences()] : [])]}>
            <MotionLayer>
              {/* The space switcher belongs to the starter modules (AI-DLC gets its project picker, PRD 12.4). */}
              {(wrap ?? ((s) => s))(
                <AppShell {...slots} notifications={<NotificationBell />} space={config().STARTER_MODULES ? <SpaceSwitcher /> : undefined} drawerSpace={config().STARTER_MODULES ? <SpaceSwitcher drawer /> : undefined}><PageTransitionRoot>{children}</PageTransitionRoot></AppShell>,
                prefs.lang,
              )}
            </MotionLayer>
          </Prefetch>
        </QueryProvider>
      </PrefsProvider>
    </AuthProvider>
  );
}
