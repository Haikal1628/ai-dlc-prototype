import MainLayout from "@/app/(main)/layout";
import { NarrowBanner } from "@/features/aidlc/components/banners";

/**
 * /aidlc (DEC-066, PRD 12.4): the signed-in frame every other page has (sign-in, the auth context, the query client, the
 * shell), the viewer's AI-DLC language from the prefs cookie, and the desktop-only banner below 1280 px. The prototype's
 * own shell and browser-only store are no longer used here; its old pages send the browser to the new ones.
 */
export default function AidlcLayout({ children }: { children: React.ReactNode }) {
  // The viewer's language and its one dictionary come from MainLayout's LangProvider (a second one here sent the
  // dictionary twice).
  return (
    <MainLayout>
      <div className="grid gap-section">
        <NarrowBanner />
        {children}
      </div>
    </MainLayout>
  );
}
