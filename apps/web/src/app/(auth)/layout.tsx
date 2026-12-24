import { redirect } from "next/navigation";
import { authContext } from "@/lib/server/session";
import { viewerLang } from "@/lib/server/viewer-lang";
import { NewOrderWordmark } from "@/components/brand";
import { BRAND } from "@starterkit/shared/brand";
import { AuthTextProvider } from "@/features/auth/auth-text";
import { StoryPanel } from "@/features/auth/story-panel";
import { authWordsOf } from "@/features/auth/words";

/**
 * Public sign-in pages (PRD 12.4 "Halaman masuk"): the story panel on the left (from md), the form alone on the plain
 * sheet on the right; the phone shows the logo and the form only. Someone already fully signed in goes to the
 * dashboard. The language is the one last chosen in this browser (PRD 12.1), read here so the first paint has it; there
 * is no switch on these pages. The padding grows to a phone's safe-area insets (viewport-fit=cover).
 */
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  if (await authContext()) redirect("/");
  const lang = await viewerLang(), words = authWordsOf(lang);
  return (
    <AuthTextProvider lang={lang} words={words}>
    <main lang={lang} className="flex min-h-svh bg-sheet">
      <StoryPanel className="m-3 basis-[46%] max-md:hidden" />
      <div className="flex min-w-0 flex-1 flex-col items-center px-6 py-8 md:p-8">
        <header className="w-full max-w-95 pb-8 md:hidden"><NewOrderWordmark className="w-32" /></header>
        <div className="flex w-full flex-1 items-center justify-center">{children}</div>
        <footer className="pt-8 text-center text-caption text-fg-3">{BRAND.name} · {words.footer}</footer>
      </div>
    </main>
    </AuthTextProvider>
  );
}
