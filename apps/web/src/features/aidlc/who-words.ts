import type { ParkCause } from "@starterkit/shared/aidlc/run";
import type { T } from "./i18n";

/**
 * The two wordings the run page and the 3D office share, apart from the page's plain words: the office's lazy file and the
 * page's first load would otherwise split those into a file of their own (bundle budget, `office-weight.test.ts`).
 */
/** Who decides now: the viewer, and the others by name. Null: nobody does. */
export type WaitingFor = { you: boolean; names: readonly string[] } | null;

/**
 * Who, one wording everywhere (design, approving `waitingFor`): "Dimas", "Dimas or Sari", "Dimas, Sari or 2 others";
 * the caller first as "you"; "someone" when nobody is named.
 */
export function people(t: T, who: WaitingFor): string {
  const all = [...(who?.you ? [t("plain.you")] : []), ...(who?.names ?? [])];
  if (!all.length) return t("plain.someone");
  if (all.length === 1) return all[0]!;
  if (all.length === 2) return t("plain.or", { list: all[0]!, last: all[1]! });
  const rest = all.length - 2;
  return t("plain.or", { list: `${all[0]}, ${all[1]}`, last: t(rest === 1 ? "plain.oneOther" : "plain.others", { n: rest }) });
}

/** Why a run is paused. */
export const causeWords = (t: T, cause: ParkCause): string => t(`plain.cause.${cause}`);
