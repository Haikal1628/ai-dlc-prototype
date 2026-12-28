import type { Metadata } from "next";
import { NotFoundCard } from "@/components/not-found-card";
import { notFoundWords } from "@/features/aidlc/not-found";
import { config } from "@/lib/server/config";
import { viewerLang } from "@/lib/server/viewer-lang";

export const metadata: Metadata = { title: "Page not found" };

/** Outside the shell: one flat card on the app background, the same composition as the sign-in card. */
export default async function NotFound() {
  const lang = config().STARTER_MODULES ? "en" : await viewerLang();
  return (
    <main lang={lang} className="grid min-h-screen place-items-center bg-bg px-4 py-10">
      <NotFoundCard words={config().STARTER_MODULES ? undefined : notFoundWords(lang)} />
    </main>
  );
}
