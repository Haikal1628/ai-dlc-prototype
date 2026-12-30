"use client";

import { useDelayedFlag } from "@starterkit/ui/motion";
import { Skeleton } from "@starterkit/ui/ui/skeleton";
import { useT } from "../i18n/lang";

/**
 * The loading shape of a part that arrives on demand (a project tab, the run's network view): its region's height,
 * shown through useDelayedFlag (nothing for the first 150 ms, then at least 300 ms), so a fast chunk shows no flash.
 */
export function LazyShape({ h }: { h: number }) {
  const t = useT();
  const shown = useDelayedFlag(true);
  return (
    <div role="status" aria-label={t("lazy.loading")} aria-busy={shown || undefined} style={{ height: h }}>
      {shown && <Skeleton className="size-full rounded-lg" />}
    </div>
  );
}
