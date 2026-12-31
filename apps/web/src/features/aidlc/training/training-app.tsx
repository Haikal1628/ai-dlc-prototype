"use client";
import { MotionLayer } from "@starterkit/ui/motion";
import type { KitWords } from "@starterkit/ui/lib/kit-words";
import { AIDLC_ROLE_PERMS } from "@starterkit/shared/aidlc/space-roles";
import type { UserDto } from "@starterkit/shared/contracts/users";
// Internal Next API (also in components/route-skeleton.tsx): recheck on every Next upgrade.
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { NavigationPromisesContext, PathnameContext, PathParamsContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { type MouseEvent, type ReactNode, useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { QueryProvider } from "@/components/query-provider";
import type { SearchWords } from "@/components/shell/aidlc-search-words";
import { AppShell } from "@/components/shell/app-shell";
import { NavWordsProvider, SearchWordsProvider } from "@/components/shell/nav-words";
import { answeredHere, setAnswers } from "@/lib/client/api";
import { AuthProvider } from "@/lib/client/auth-context";
import { PrefsProvider } from "@/lib/client/prefs-context";
import type { Prefs } from "@/lib/shared/prefs";
import type { Lang, Messages } from "../i18n/core";
import { LangProvider } from "../i18n/lang";
import { draftStore, dropDraftsOf } from "../new-request-draft";
import { AidlcSideExtra, AidlcSideTop } from "../side-bar";
import { AidlcRole, DecisionBadge, ProjectsBadge, RequestsBadge } from "../top-bar";
import { EXAMPLES } from "./example";
import type { Training } from "./list";
import { type Recorded, TRAINEE, TRAINEE_NAME, trainingServer } from "./server";
import { Tour } from "./tour";

// Each screen loads when the training comes to it.
const AidlcCheckScreen = dynamic(() => import("../check-screen").then((m) => m.AidlcCheckScreen), { ssr: false });
const AidlcChecksScreen = dynamic(() => import("../checks-screen").then((m) => m.AidlcChecksScreen), { ssr: false });
const AidlcHomeScreen = dynamic(() => import("../home-screen").then((m) => m.AidlcHomeScreen), { ssr: false });
const AidlcPlansScreen = dynamic(() => import("../plans-screen").then((m) => m.AidlcPlansScreen), { ssr: false });
const AidlcProjectScreen = dynamic(() => import("../project-screen").then((m) => m.AidlcProjectScreen), { ssr: false });
const AidlcProjectsScreen = dynamic(() => import("../projects-screen").then((m) => m.AidlcProjectsScreen), { ssr: false });
const AidlcRunScreen = dynamic(() => import("../run-screen").then((m) => m.AidlcRunScreen), { ssr: false });

export interface TrainingProps {
  kind: Training; lang: Lang; messages: Messages; nav: Record<string, string> | null; kit: KitWords | null; search: SearchWords | null;
  /** The person's own view of the pages, without what they last had open; nothing of it is written back. */
  prefs: Prefs;
  /** Whose progress is kept. */
  viewer: string;
  /** The states its requests go through (recorded.ts). */
  recorded: Recorded;
}
const HELP = "/aidlc/help?tab=training", START = "/aidlc";
const NAV_BADGES = { "/aidlc/decisions": <DecisionBadge />, "/aidlc/requests": <RequestsBadge />, "/aidlc/projects": <ProjectsBadge /> };

/** The pages a training goes through, the real ones; any other address of the example stays where it is. */
function screenOf(path: string): ReactNode {
  const [, area, id] = /^\/aidlc(?:\/(\w+)(?:\/([\w-]+))?)?$/.exec(path) ?? [];
  if (area === "requests" && id) return <AidlcRunScreen key={id} id={id} />;
  if (area === "projects") return id ? <AidlcProjectScreen key={id} id={id} can={AIDLC_ROLE_PERMS.aidlc_owner} roles={["aidlc_owner"]} /> : <AidlcProjectsScreen />;
  if (area === "plans") return <AidlcPlansScreen />;
  if (area === "security") return id ? <AidlcCheckScreen key={id} id={id} /> : <AidlcChecksScreen />;
  return path === START ? <AidlcHomeScreen /> : null;
}

/**
 * A guided training (Alvien, 31 Dec 2026; PRD, Help "Training"): the real shell and screens over an example of their own.
 * Every call is answered in the page (`trainingServer`), the example has its own addresses, viewer, cache and preferences,
 * and the browser's address stays the training's, so Back leaves it. Nothing here reads or changes real work.
 */
export default function TrainingApp({ kind, lang, messages, nav, kit, search, prefs, viewer, recorded }: TrainingProps) {
  const real = useRouter();
  const [server] = useState(() => trainingServer(kind, lang, recorded));
  const [at, setAt] = useState(() => ({ path: START, params: new URLSearchParams() }));
  // The screens come only once their calls are answered here; it ends before the next page asks for its own.
  const answering = useCallback((tell: () => void) => {
    setAnswers(server.answer);
    tell();
    return () => { setAnswers(null); dropDraftsOf(draftStore(), TRAINEE); };
  }, [server]);
  const on = useSyncExternalStore(answering, answeredHere, () => false);

  const go = useCallback((href: string) => {
    const u = new URL(href, window.location.origin);
    if (u.origin !== window.location.origin || !screenOf(u.pathname)) return;
    setAt({ path: u.pathname, params: u.searchParams });
    window.scrollTo(0, 0);
  }, []);
  const leave = useCallback(() => real.push(HELP), [real]);
  const router = useMemo<AppRouterInstance>(() => ({ ...real, push: go, replace: go, back: () => {}, forward: () => {}, refresh: () => {}, prefetch: () => {} }), [real, go]);
  const { path, params } = at;
  const none = useMemo(() => ({}), []);
  // A link of the page goes through Next's own router, whatever the contexts say: its press is taken here instead.
  const follow = (e: MouseEvent) => {
    const a = (e.target as Element).closest?.<HTMLAnchorElement>("a[href]");
    if (a) { e.preventDefault(); go(a.href); }
  };
  const you = EXAMPLES[lang].you;
  const user = useMemo<UserDto>(() => ({
    id: TRAINEE, name: you, username: TRAINEE_NAME, email: "training@example.invalid", avatarUrl: null, isActive: true, isLdap: false, twoFactorEnabled: false, mustChangePassword: false, roles: [], connected: [], lastLoginAt: null, createdAt: new Date(0).toISOString(),
  } as unknown as UserDto), [you]);
  if (!on) return null;
  return (
    <AppRouterContext.Provider value={router}><PathnameContext.Provider value={path}><SearchParamsContext.Provider value={params}><PathParamsContext.Provider value={none}><NavigationPromisesContext.Provider value={null}>
      <AuthProvider user={user} perms={[]} grantablePermissions={[]} csrf="" showcase={false} starter={false}>
        <PrefsProvider initial={prefs} secure={false} forget>
          <QueryProvider>
            <MotionLayer>
              <LangProvider value={lang} messages={messages}><NavWordsProvider words={nav} starter={false} kit={kit}><SearchWordsProvider words={search}>
                <div className="contents" onClickCapture={follow}>
                  <AppShell sideTop={<AidlcSideTop />} sideExtra={<AidlcSideExtra />} role={<AidlcRole />} navBadges={NAV_BADGES}>{screenOf(path)}</AppShell>
                </div>
                <Tour kind={kind} viewer={viewer} server={server} path={path} go={go} leave={leave} />
              </SearchWordsProvider></NavWordsProvider></LangProvider>
            </MotionLayer>
          </QueryProvider>
        </PrefsProvider>
      </AuthProvider>
    </NavigationPromisesContext.Provider></PathParamsContext.Provider></SearchParamsContext.Provider></PathnameContext.Provider></AppRouterContext.Provider>
  );
}
