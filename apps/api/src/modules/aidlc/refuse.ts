import { keptOf } from "@starterkit/shared/aidlc/kept-problems";
import { problemOf } from "@starterkit/shared/aidlc/new-project";
import { refusal, refusalText, type Refusal, type RefusalKey, type RefusalValues } from "@starterkit/shared/aidlc/refusals";
import type { ErrorCode, ErrorReason } from "@starterkit/shared/contracts/common";
import { ApiError } from "../../kernel/errors";

/** A refusal of these routes: its English sentence, and its key and values so the screen says it in the page's language. */
export const refuse = <K extends RefusalKey>(code: ErrorCode, key: K, ...values: RefusalValues<K>) => refuseAs(code, refusal(key, ...values));
export const refuseAs = (code: ErrorCode, r: Refusal & { key: RefusalKey }) => new ApiError(code, refusalText(r), undefined, undefined, r);

const locationReason = (text: string): ErrorReason | null => { const p = problemOf(text); return p && { key: `location.problem.${p.key}`, values: p.vars }; };

/** A refused folder or address (`problemText`): the same, by the key the web's catalog holds it under. */
export const refuseLocation = (code: ErrorCode, text: string) => new ApiError(code, text, undefined, undefined, locationReason(text) ?? undefined);

/** The key and values of a sentence the worker kept with a project (its setup, its parts), or null for any other text. */
export function keptReason(text: string | null): ErrorReason | null {
  if (!text) return null;
  const k = keptOf(text);
  return k ? { key: k.key, values: k.vars } : locationReason(text);
}
