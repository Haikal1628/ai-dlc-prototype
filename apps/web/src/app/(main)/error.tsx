"use client";

import { CardSurface } from "@starterkit/ui/ds/card-surface";
import { useKitT } from "@starterkit/ui/ds/kit-words";
import { PageError } from "@/components/page-error";

/**
 * A page that failed while rendering, shown inside the shell (the sidebar and top bar stay usable). Every route carries
 * this file in its first load, so it takes the card itself, not `Panel` with its header, legend and bulk bar.
 */
export default function MainError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const k = useKitT();
  return (
    <div className="grid gap-section">
      <h1 className="text-title-1 text-fg">{k("kit.pageUnavailable")}</h1>
      <CardSurface flush><PageError error={error} retry={retry} /></CardSurface>
    </div>
  );
}
