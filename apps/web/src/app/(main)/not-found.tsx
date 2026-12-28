import { NotFoundCard } from "@/components/not-found-card";
import { notFoundWords } from "@/features/aidlc/not-found";
import { config } from "@/lib/server/config";
import { viewerLang } from "@/lib/server/viewer-lang";

/**
 * A signed-in page the role can't open (page-guard `notFound()`), inside the shell like `error.tsx`: the sidebar
 * stays usable and `#content` stays the only main landmark (the root not-found.tsx brings its own <main> and a
 * full-height frame), and in the viewer's language where the product stands alone. A streamed page answers 200 with `noindex`: Next can't change the status once streaming started.
 */
export default async function MainNotFound() {
  return (
    <div className="grid justify-items-center py-10">
      <NotFoundCard words={config().STARTER_MODULES ? undefined : notFoundWords(await viewerLang())} />
    </div>
  );
}
