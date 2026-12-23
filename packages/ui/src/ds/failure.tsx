"use client";

import { describeFailure, staleText } from "../lib/failure";
import { Notice } from "./notice";
import { ErrorState } from "./states";
import { useKitT } from "./kit-words";

/**
 * Error with no data: ErrorState with a guide-style cause; the raw message sits in a muted detail line.
 * `error` is any thrown value; a `{ status, code, message }` API error reads as such.
 */
export function Failure({ title, error, source, next, onRetry }: {
  title: string; error: unknown; source: string; next?: string; onRetry?: () => void;
}) {
  const k = useKitT();
  const f = describeFailure(error, source, next, { timeout: k("kit.failTimeout"), notFound: k("kit.failNotFound"), server: k("kit.failServer"), unreachable: k("kit.failUnreachable"), other: k("kit.failOther"), next: k("kit.failNext") });
  return <ErrorState title={title} cause={f.cause} detail={f.detail} onRetry={onRetry} />;
}

/** Refetch failed but earlier data is still shown (error with data / stale): keep the data, say its age and source. */
export function StaleNotice({ at, source }: { at: number; source: string }) {
  return <Notice tone="warn" live>{staleText(at, source)}</Notice>;
}
