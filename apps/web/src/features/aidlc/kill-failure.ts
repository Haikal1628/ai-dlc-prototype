import type { T } from "./i18n/core";
import type { KillMiss } from "./use-aidlc-kill";

/**
 * What failed when AI was turned on, for the sidebar's row on every page. Its own file, so the Stop AI dialog's own words
 * and choices (kill-model.ts) load with the dialog only.
 */
/** The server's reasons, each once; "Try again." for a failure without one. */
export const reasons = (t: T, missed: readonly KillMiss[]) => [...new Set(missed.map((m) => m.reason ?? t("side.kill.tryAgain")))].join(" ");

export const inState = (missed: readonly KillMiss[], state: KillMiss["state"]) => missed.filter((m) => m.state === state);

/** After turning AI on failed: in one project (`name`), under the organisation's switch (`org`), or in some of several. */
export function onFailure(t: T, missed: readonly KillMiss[], of: { name: string } | { org: true } | { total: number }): string {
  const not = inState(missed, "unchanged"), refused = inState(missed, "refused"), unknown = inState(missed, "unknown");
  const say = (one: "side.kill.onNotIn" | "side.kill.onRefusedIn", all: "side.kill.onNotAll" | "side.kill.onRefusedAll", some: "side.kill.onNotSome" | "side.kill.onRefusedSome", n: number) =>
    ("name" in of ? t(one, { name: of.name }) : "org" in of ? t(all) : t(some, { n, total: of.total }));
  return [
    ...(not.length ? [say("side.kill.onNotIn", "side.kill.onNotAll", "side.kill.onNotSome", not.length), reasons(t, not)] : []),
    ...(refused.length ? [say("side.kill.onRefusedIn", "side.kill.onRefusedAll", "side.kill.onRefusedSome", refused.length), reasons(t, refused)] : []),
    ...(unknown.length ? ["name" in of ? t("side.kill.onUnsureIn", { name: of.name }) : t("side.kill.onUnsure"), t("side.kill.checkConnection")] : []),
  ].join(" ");
}
