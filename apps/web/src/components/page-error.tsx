"use client";

import { ErrorState, ReloadButton } from "@starterkit/ui/ds";
import { useKitT } from "@starterkit/ui/ds/kit-words";
import { isChunkError } from "@starterkit/ui/lib/chunk-error";

/**
 * Body of a route error boundary (app/error.tsx, app/(main)/error.tsx): what + why + next step. A render error offers
 * "Try again": Next's `retry` re-fetches the segment from the server and re-renders it (Next 16.3 error.js; `reset`
 * would only re-render the client part, so a server render error would stay). A chunk that failed to load offers
 * "Reload page". No error message is shown (it may carry internals), only the server's digest as a reference.
 * Its words are the page's (`useKitT`): Indonesian on a product page read in Indonesian, English everywhere else.
 */
export function PageError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const k = useKitT();
  const detail = error.digest ? k("kit.reference", { id: error.digest }) : null;
  if (isChunkError(error)) return <ErrorState title={k("kit.pageOld")} cause={k("kit.pageOldText")} detail={detail} action={<ReloadButton />} />;
  return <ErrorState title={k("kit.pageFailed")} cause={k("kit.pageFailedText")} detail={detail} onRetry={retry} />;
}
