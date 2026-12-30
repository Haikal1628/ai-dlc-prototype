import type { T } from "./i18n";
import { deskRole } from "./network";
import { OFFICE_ROLE } from "./office-layout";
import type { Held, OfficeScene } from "./office-model";
import { people, type WaitingFor } from "./who-words";

/**
 * The 3D office's clean navigation (PRD §12.12.7, 1.06, Q46 and Q49): what the two bars, the one line for a person and Esc
 * say and do. Pure, so the rules are tested without a canvas; components/office-view.tsx draws them.
 */

/** The dot beside the run's title: someone is at work, a person is needed, it is live, or nothing happens. */
export type StageTone = "work" | "wait" | "done" | "off";
type Now = Pick<OfficeScene, "stage" | "turn" | "held" | "asks">;
/** The person a decision waits for, by role. */
const turnRole = (t: T, turn: NonNullable<OfficeScene["turn"]>): string => deskRole(t, { role: OFFICE_ROLE[turn] });
export const stageTone = (s: Now): StageTone =>
  s.stage === "parked" || s.turn ? "wait" : s.stage === "done" ? "done" : s.held || s.stage === "ended" || s.stage === "rest" ? "off" : "work";
/** Why nobody works on it, in one word: Home's word for a queued request, else that it waits. */
export const heldWord = (t: T, held: Held): string => t(held === "queued" ? "home4.legend.queued" : "office.word.waiting");
/** What happens now, in a sentence; while nobody works on it, only that; while a person is asked something, whose turn it is. */
export const stageText = (t: T, s: Now): string =>
  s.held ? heldWord(t, s.held) : s.asks && s.turn ? t(`office.stage.asks.${s.asks}`, { who: turnRole(t, s.turn) }) : t(`office.stage.${s.stage}`);
/** The same on the wall screen, where the step is already marked: the line under it when a person is asked something. */
export const asksLine = (t: T, s: Partial<Now>): string | null => (s.asks && s.turn ? t(`office.dash.line.${s.asks}`, { who: turnRole(t, s.turn) }) : null);
/** The run's state in one word. A person's turn is "Waiting" whatever the step; a paused run says so. */
export const stageWord = (t: T, s: Now): string => s.held ? heldWord(t, s.held) : t(`office.word.${s.turn && s.stage !== "parked" ? "waiting" : s.stage}` as "office.word.build");

/** What the run needs a person for, by name where the page knows them ("Waiting for Rina's plan approval"); null: nobody. */
export function needOf(t: T, s: Now, who: WaitingFor): string | null {
  if (!s.turn) return null;
  const act = t(`office.act.${s.stage === "g1" ? "plan" : s.stage === "g2" ? "final" : s.stage === "parked" ? "decision" : s.asks === "release" ? "release" : "answer"}`);
  const names = who?.names.length ?? 0;
  if (!who || (!who.you && !names)) return t("office.need.role", { act, who: turnRole(t, s.turn) });
  if (who.you && !names) return t("office.need.you", { act });
  return t(!who.you && names === 1 ? "office.need.one" : "office.need.many", { act, who: people(t, who) });
}

/** What is open over the plain office. `camera`: at a desk, at the wall screen, or following the Owner in; `area`: down in a part of the room. */
export interface Open { menu: boolean; full: boolean; camera: boolean; card: boolean; area: boolean }
/** What Esc (and the browser leaving full screen, which is the same key) takes back: one thing at a time, then the office. */
export const escStep = (o: Open): keyof Open | "leave" => (o.menu ? "menu" : o.full ? "full" : o.camera ? "camera" : o.card ? "card" : o.area ? "area" : "leave");

/** The arrow keys go round the people in the room; Home and End to the first and the last. Null: another key. */
export function arrowTo<W>(list: readonly W[], at: W, key: string): W | null {
  const n = list.length, i = Math.max(0, list.indexOf(at));
  if (!n) return null;
  if (key === "ArrowRight" || key === "ArrowDown") return list[(i + 1) % n]!;
  if (key === "ArrowLeft" || key === "ArrowUp") return list[(i + n - 1) % n]!;
  return key === "Home" ? list[0]! : key === "End" ? list[n - 1]! : null;
}

/** How the office is drawn, remembered on this device (PRD §12.12.7a): Auto starts sharp and steps down on a slow one; Still is the flat picture, with no scene at all. */
export const QUALITIES = ["high", "auto", "low", "still"] as const;
export type Quality = (typeof QUALITIES)[number];
const KEY = "aidlc.office.quality";
type Store = Pick<Storage, "getItem" | "setItem">;
// Storage may be blocked or full: the choice then lasts as long as the office is open.
export function readQuality(store: () => Store): Quality {
  try { const q = store().getItem(KEY); return QUALITIES.find((x) => x === q) ?? "auto"; } catch { return "auto"; }
}
export function writeQuality(store: () => Store, q: Quality): void {
  try { store().setItem(KEY, q); } catch { /* see above */ }
}

/** How the scene draws now: canvas pixels per CSS pixel and the fewest Auto may go to, and every how many frames the shadows are drawn again (0: none). */
export interface Draw { ratio: number; least: number; shadowEvery: number; slow: number }
export const drawOf = (q: Quality, dpr: number): Draw => {
  const least = Math.min(dpr, 1.25);
  return q === "high" ? { ratio: Math.min(dpr, 2), least, shadowEvery: 1, slow: 0 } : q === "auto" ? { ratio: Math.min(dpr, 1.5), least, shadowEvery: 2, slow: 0 } : { ratio: least, least, shadowEvery: 0, slow: 0 };
};
const SLOW_MS = 28, PATIENCE = 45, RAREST = 8;
/** Auto, one frame later: after about a second more slow frames than quick ones, shadows less often first, then fewer pixels. Never back up: it would flicker. */
export function autoDraw(d: Draw, ms: number): Draw {
  if (ms > 250) return d; // the tab was away, not slow
  const slow = ms > SLOW_MS ? d.slow + 1 : Math.max(0, d.slow - 1);
  if (slow <= PATIENCE) return slow === d.slow ? d : { ...d, slow };
  return d.shadowEvery < RAREST ? { ...d, shadowEvery: d.shadowEvery * 2, slow: 0 } : { ...d, ratio: Math.max(d.least, d.ratio - 0.25), slow: 0 };
}
