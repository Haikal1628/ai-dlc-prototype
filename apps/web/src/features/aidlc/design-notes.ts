import { DESIGN_STATES, DESIGN_SYSTEM, type DesignScreen, type DesignState } from "@starterkit/shared/aidlc/figma";
import type { T } from "./i18n";

// The places of a design, their names, and a person's notes on them: what the design's
// viewer and the note sent with "Ask for changes" share. Neither loads with the run page.
type Screens = { screens: readonly DesignScreen[] };

/** One place on the board: a screen in one of its states, or the design system page (which has no states). */
export interface DesignSpotAt { screen: string; state: DesignState }
export const SYSTEM_SPOT: DesignSpotAt = { screen: DESIGN_SYSTEM, state: "data" };
export const isSystem = (x: DesignSpotAt) => x.screen === DESIGN_SYSTEM;
/** `?design=`: the board, or one picture large ("cart.loading"), so a view is shareable and Back closes it. */
export const spotParam = (x: DesignSpotAt | null) => (!x ? "board" : isSystem(x) ? DESIGN_SYSTEM : `${x.screen}.${x.state}`);

/** A person's notes on the design they are asked to approve, by place (`spotParam`). */
export type DesignNotes = Readonly<Record<string, string>>;
/** One note's length, and the longest reason the API takes with a decision. */
export const NOTE_MAX = 500, REASON_MAX = 2000;
/** The notes in the board's own order, each with the name of its picture; one for a place this design does not have is left out. */
export function noteList(t: T, d: Screens, notes: DesignNotes): { key: string; name: string; text: string }[] {
  const spots = [SYSTEM_SPOT, ...d.screens.flatMap((s) => DESIGN_STATES.map((state): DesignSpotAt => ({ screen: s.id, state })))];
  return spots.flatMap((x) => { const key = spotParam(x), text = notes[key]; return text ? [{ key, name: spotName(t, d, x), text }] : []; });
}
/** What "Ask for changes" sends: each note under its picture's name, then what else was written. */
export const changeReason = (notes: readonly { name: string; text: string }[], text: string) =>
  [...notes.map((n) => `${n.name}: ${n.text}`), ...(text.trim() ? [text.trim()] : [])].join("\n");

export const stateName = (t: T, s: DesignState) => t(`design.state.${s}`);
export const screenName = (t: T, d: Screens, screen: string) => (screen === DESIGN_SYSTEM ? t("design.system") : d.screens.find((s) => s.id === screen)?.name ?? screen);
/** "Cart, loading". */
export const spotName = (t: T, d: Screens, x: DesignSpotAt) => (isSystem(x) ? t("design.system") : `${screenName(t, d, x.screen)}, ${stateName(t, x.state).toLowerCase()}`);
