import { cookies } from "next/headers";
import MainLayout from "@/app/(main)/layout";
import { NarrowBanner } from "@/features/aidlc/components/banners";
import { LangProvider } from "@/features/aidlc/i18n/lang";
import { PREFS_COOKIE, parsePrefs } from "@/lib/shared/prefs";

/**
 * /aidlc (DEC-066, PRD 12.4): the signed-in frame every other page has (sign-in, the auth context, the query client, the
 * shell), the viewer's AI-DLC language from the prefs cookie, and the desktop-only banner below 1280 px. The prototype's
 * own shell and browser-only store are no longer used here; its old pages send the browser to the new ones.
 */
export default async function AidlcLayout({ children }: { children: React.ReactNode }) {
  const lang = parsePrefs((await cookies()).get(PREFS_COOKIE)?.value).lang;
  return (
    <MainLayout>
      <LangProvider value={lang}>
        <div className="grid gap-section">
          <NarrowBanner />
          {children}
        </div>
      </LangProvider>
    </MainLayout>
  );
}
