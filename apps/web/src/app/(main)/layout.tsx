import { SignedInFrame } from "@/app/_frame/signed-in-frame";
import { AidlcRole, DecisionBadge, ProjectsBadge, RequestsBadge } from "@/features/aidlc/top-bar";
import { AidlcSideExtra, AidlcSideTop } from "@/features/aidlc/side-bar";
import { StopLine, WorkerLine } from "@/features/aidlc/kill-row";
import { kitWordsOf, messagesOf, navWordsOf, searchWordsOf } from "@/features/aidlc/i18n";
import { config } from "@/lib/server/config";
import { FailWords, LangProvider } from "@/features/aidlc/i18n/lang";
import { NavWordsProvider, SearchWordsProvider } from "@/components/shell/nav-words";

/**
 * The product's signed-in pages (/, /aidlc through its own layout, users, roles, the activity log, me): the signed-in
 * frame with the AI-DLC shell parts of PRD 12.4. Sidebar v4 (PRD 0.83): no top bar; the picker and search top the
 * floating sidebar, NOW and PROJECTS follow the menu, the mode is the picker's second line. The starter kit's modules
 * are in (starter), whose first load carries none of these parts.
 */
export default function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <SignedInFrame
      // The viewer's AI-DLC language: its one dictionary, the navigation's and the design system's words, around the whole shell.
      wrap={(shell, lang) => <LangProvider value={lang} messages={messagesOf(lang)}><NavWordsProvider words={navWordsOf(lang)} starter={config().STARTER_MODULES} kit={kitWordsOf(lang)}><FailWords /><SearchWordsProvider words={searchWordsOf(lang)}>{shell}</SearchWordsProvider></NavWordsProvider></LangProvider>}
      aidlc={{ sideTop: <AidlcSideTop />, sideExtra: <AidlcSideExtra />, banner: <><StopLine /><WorkerLine /></>, navBadges: { "/aidlc/decisions": <DecisionBadge />, "/aidlc/requests": <RequestsBadge />, "/aidlc/projects": <ProjectsBadge /> }, role: <AidlcRole /> }}>
      {children}
    </SignedInFrame>
  );
}
