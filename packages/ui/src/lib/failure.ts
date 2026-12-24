// Error / stale copy shared by every page (copy guide §4: what + why + next; raw text apart).
import { formatDateTimeLong } from "./format";

/** Any thrown value or `{ status, message }` → the parts describeFailure reads. */
function failureParts(err: unknown): { status?: number; message?: string } {
  if (typeof err === "string") return { message: err };
  if (err == null || typeof err !== "object") return {};
  const o = err as { status?: unknown; message?: unknown };
  return { status: typeof o.status === "number" ? o.status : undefined, message: typeof o.message === "string" ? o.message : undefined };
}

export const DEFAULT_NEXT_STEP = "Try again in a minute. If it continues, contact an administrator.";

/**
 * Failure → "why" sentence + raw detail (shown muted, never as the headline).
 * `source` names the system behind the endpoint. `next` overrides the next-step sentence.
 */
/** describeFailure's sentences, `{source}` filled in; English by default (the kit's words give another language's). */
export type FailureWords = { timeout: string; notFound: string; server: string; unreachable: string; other: string; next: string };
const FAILURE_EN: FailureWords = {
  timeout: "{source} didn't respond in time.", notFound: "{source} couldn't find the requested record.", server: "{source} returned an error.",
  unreachable: "The app couldn't reach its server.", other: "{source} couldn't provide the data.", next: DEFAULT_NEXT_STEP,
};

export function describeFailure(err: unknown, source: string, next?: string, w: FailureWords = FAILURE_EN): { why: string; cause: string; detail: string } {
  const { status, message } = failureParts(err);
  const raw = (message ?? "").trim().replace(/\.+$/, "");
  const text = status === 504 || /time(d)?[ -]?out|etimedout|aborted/i.test(raw) ? w.timeout
    : status === 404 ? w.notFound
    : status != null && status >= 500 ? w.server
    : status == null || status === 0 || /failed to fetch|network|econnrefused|fetch failed/i.test(raw) ? w.unreachable
    : w.other;
  const why = text.replace("{source}", source);
  return { why, cause: `${why} ${next ?? w.next}`, detail: raw };
}

/** Stale line (copy guide §4): age + source, plainly. */
export function staleText(at: number | null | undefined, source: string): string {
  return `Showing data from ${formatDateTimeLong(at)}. ${source} isn't responding; values may be out of date.`;
}
