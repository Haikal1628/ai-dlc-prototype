import type { T } from "./i18n/core";
import type { KillMiss } from "./use-aidlc-kill";

/**
 * What the Stop AI dialog stops (Q61, mockup stop-pilih), pure: the projects the viewer may stop, which are ticked, and
 * the title, impact and slider words that follow the choice.
 */
export interface KillTarget { id: string; spaceId: string; name: string; running: number; stopped: boolean; parts: readonly string[] }
/**
 * The ticked projects, and `all`: an app Admin's "All projects", which is the organisation's one switch (new projects
 * included), so it is only ever on because that row was pressed, never because every project happens to be ticked.
 */
export interface KillChoice { ids: readonly string[]; all: boolean }

/** More projects than this: the list scrolls under a search field. */
export const KILL_SEARCH_OVER = 6;
/** The longest sentence the slider's track holds beside the knob; past it the track says "Slide to stop AI" and the title names the project. */
const TRACK_CHARS = 42;

const open = (targets: readonly KillTarget[]) => targets.filter((p) => !p.stopped);

/** The dialog opens with the picker's project ticked, when the viewer may stop it and its AI still runs. */
export const firstChoice = (targets: readonly KillTarget[], selected: string | null): KillChoice =>
  ({ ids: open(targets).filter((p) => p.id === selected).map((p) => p.id), all: false });

/** The projects the choice stops, in the list's order; one already stopped is never among them. */
export const chosenOf = (targets: readonly KillTarget[], c: KillChoice): KillTarget[] => open(targets).filter((p) => c.all || c.ids.includes(p.id));

export function toggleOne(targets: readonly KillTarget[], c: KillChoice, id: string): KillChoice {
  const ids = chosenOf(targets, c).map((p) => p.id);
  return { all: false, ids: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] };
}

/** The first row's box: "All projects" (`org`) or "Every project you manage"; "mixed" while some are ticked. */
export function allState(targets: readonly KillTarget[], c: KillChoice, org: boolean): boolean | "mixed" {
  const n = chosenOf(targets, c).length;
  if (org ? c.all : n > 0 && n === open(targets).length) return true;
  return n > 0 ? "mixed" : false;
}
export function toggleAll(targets: readonly KillTarget[], c: KillChoice, org: boolean): KillChoice {
  if (allState(targets, c, org) === true) return { ids: [], all: false };
  return org ? { ids: [], all: true } : { ids: open(targets).map((p) => p.id), all: false };
}

/** "Tasks app", "Tasks app and Invoice portal", or "4 projects". */
const where = (t: T, names: readonly string[]) =>
  names.length === 1 ? names[0]! : names.length === 2 ? t("side.kill.two", { a: names[0]!, b: names[1]! }) : t("side.kill.nProjects", { n: names.length });

export function killWords(t: T, targets: readonly KillTarget[], c: KillChoice, org: boolean): { any: boolean; title: string; impact: string; label: string; ready: string } {
  const chosen = chosenOf(targets, c), names = chosen.map((p) => p.name);
  if (!c.all && !chosen.length) return { any: false, title: t("side.kill.stop"), impact: t("side.kill.impactNothing"), label: t("side.kill.slide"), ready: t("side.kill.slide") };
  const mine = !org && chosen.length > 1 && allState(targets, c, org) === true;
  const name = chosen.length === 1 ? names[0]! : t("side.kill.nProjects", { n: chosen.length });
  const label = c.all ? t("side.kill.slideAll") : mine ? t("side.kill.slideMine") : t("side.kill.slideOne", { name });
  const n = chosen.reduce((sum, p) => sum + p.running, 0), many = !c.all && chosen.length > 1;
  const pauses = n === 0 ? t("side.kill.pauseNone")
    : many ? (n === 1 ? t("side.kill.pauseOneIn", { where: where(t, names) }) : t("side.kill.pauseIn", { n, where: where(t, names) }))
    : n === 1 ? t("side.kill.pauseOne") : t("side.kill.pause", { n });
  return {
    any: true,
    title: c.all ? t("side.kill.titleAll") : mine ? t("side.kill.titleMine") : t("side.kill.titleOne", { name }),
    impact: [pauses, ...(c.all ? [t("side.kill.newWait")] : []), t("side.kill.nothingLost")].join(" "),
    label, ready: label.length <= TRACK_CHARS ? label : t("side.kill.slide"),
  };
}

/** The server's reasons, each once; "Try again." for a failure without one. */
const reasons = (t: T, missed: readonly KillMiss[]) => [...new Set(missed.map((m) => m.reason ?? t("side.kill.tryAgain")))].join(" ");

/** After calls that failed for some projects, by name: which stopped, which did not and why, and which nobody could confirm. */
export function stopFailure(t: T, chosen: readonly KillTarget[], missed: readonly KillMiss[]): string {
  const names = (of: readonly KillMiss[]) => chosen.filter((p) => of.some((m) => m.space === p.spaceId)).map((p) => p.name).join(", ");
  const done = chosen.filter((p) => !missed.some((m) => m.space === p.spaceId)).map((p) => p.name).join(", ");
  const not = missed.filter((m) => m.sure), unsure = missed.filter((m) => !m.sure);
  return [
    ...(done ? [t("side.kill.didStop", { names: done })] : []),
    ...(not.length ? [t("side.kill.didNot", { names: names(not) }), reasons(t, not)] : []),
    ...(unsure.length ? [t("side.kill.unsure", { names: names(unsure) }), t("side.kill.checkConnection")] : []),
  ].join(" ");
}
/** After the organisation's one call failed to stop AI. */
export const stopAllFailure = (t: T, missed: readonly KillMiss[]) =>
  (missed.every((m) => m.sure) ? [t("side.kill.failedAll"), reasons(t, missed)] : [t("side.kill.unsureAll"), t("side.kill.checkConnection")]).join(" ");
/** After turning AI on failed: in one project (`name`), under the organisation's switch (`org`), or in some of several. */
export function onFailure(t: T, missed: readonly KillMiss[], of: { name: string } | { org: true } | { total: number }): string {
  if (!missed.every((m) => m.sure)) return ["name" in of ? t("side.kill.onUnsureIn", { name: of.name }) : t("side.kill.onUnsure"), t("side.kill.checkConnection")].join(" ");
  const what = "name" in of ? t("side.kill.onNotIn", { name: of.name }) : "org" in of ? t("side.kill.onNotAll") : t("side.kill.onNotSome", { n: missed.length, total: of.total });
  return `${what} ${reasons(t, missed)}`;
}
