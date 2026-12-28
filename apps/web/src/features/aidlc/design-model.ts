import { DESIGN_STATES, DESIGN_SYSTEM, type DesignState, type DesignTheme, screenKey, systemKey } from "@starterkit/shared/aidlc/figma";
import type { AidlcDesignDto } from "@starterkit/shared/contracts/aidlc";
import type { MessageKey, T } from "./i18n";

/** One place on the board: a screen in one of its states, or the design system page (which has no states). */
export interface DesignSpotAt { screen: string; state: DesignState }
export type DesignMode = DesignTheme | "both";
type Pictures = Pick<AidlcDesignDto, "pictures" | "screens">;

export const SYSTEM_SPOT: DesignSpotAt = { screen: DESIGN_SYSTEM, state: "data" };
export const isSystem = (x: DesignSpotAt) => x.screen === DESIGN_SYSTEM;
export const pictureOf = (d: Pictures, x: DesignSpotAt, theme: DesignTheme) => {
  const key = isSystem(x) ? systemKey(theme) : screenKey(x.screen, x.state, theme);
  return d.pictures.find((y) => y.key === key) ?? null;
};
export const pictureUrl = (space: string, design: string, picture: string) =>
  `/api/spaces/${encodeURIComponent(space)}/aidlc/designs/${encodeURIComponent(design)}/pictures/${encodeURIComponent(picture)}`;

/** `?design=`: the board, or one picture large ("cart.loading"), so a view is shareable and Back closes it. */
export const spotParam = (x: DesignSpotAt | null) => (!x ? "board" : isSystem(x) ? DESIGN_SYSTEM : `${x.screen}.${x.state}`);
/** What the address asks for; a screen this design does not have opens the board. Undefined: closed. */
export function spotFrom(v: string | null, d: Pictures): DesignSpotAt | null | undefined {
  if (v === null) return undefined;
  if (v === DESIGN_SYSTEM) return SYSTEM_SPOT;
  const [screen, state] = v.split(".");
  return d.screens.some((s) => s.id === screen) && (DESIGN_STATES as readonly string[]).includes(state ?? "") ? { screen: screen!, state: state as DesignState } : null;
}

/** The arrow keys in the large view: left and right through the states, up and down through the screens. */
export function moveSpot(d: Pictures, x: DesignSpotAt, key: string): DesignSpotAt | null {
  const rows = [DESIGN_SYSTEM, ...d.screens.map((s) => s.id)], i = rows.indexOf(x.screen), j = DESIGN_STATES.indexOf(x.state);
  if (key === "ArrowLeft" || key === "ArrowRight") {
    const state = isSystem(x) ? undefined : DESIGN_STATES[j + (key === "ArrowRight" ? 1 : -1)];
    return state ? { ...x, state } : null;
  }
  const screen = key === "ArrowDown" ? rows[i + 1] : key === "ArrowUp" ? rows[i - 1] : undefined;
  return screen ? { screen, state: "data" } : null;
}

/** A person's notes on the design they are asked to approve, by place (`spotParam`). */
export type DesignNotes = Readonly<Record<string, string>>;
/** One note's length, and the longest reason the API takes with a decision. */
export const NOTE_MAX = 500, REASON_MAX = 2000;
/** The notes in the board's own order, each with the name of its picture; one for a place this design does not have is left out. */
export function noteList(t: T, d: Pictures, notes: DesignNotes): { key: string; name: string; text: string }[] {
  const spots = [SYSTEM_SPOT, ...d.screens.flatMap((s) => DESIGN_STATES.map((state): DesignSpotAt => ({ screen: s.id, state })))];
  return spots.flatMap((x) => { const key = spotParam(x), text = notes[key]; return text ? [{ key, name: spotName(t, d, x), text }] : []; });
}
/** What "Ask for changes" sends: each note under its picture's name, then what else was written. */
export const changeReason = (notes: readonly { name: string; text: string }[], text: string) =>
  [...notes.map((n) => `${n.name}: ${n.text}`), ...(text.trim() ? [text.trim()] : [])].join("\n");

export const stateName = (t: T, s: DesignState) => t(`design.state.${s}`);
export const screenName = (t: T, d: Pictures, screen: string) => (screen === DESIGN_SYSTEM ? t("design.system") : d.screens.find((s) => s.id === screen)?.name ?? screen);
/** "Cart, loading". */
export const spotName = (t: T, d: Pictures, x: DesignSpotAt) => (isSystem(x) ? t("design.system") : `${screenName(t, d, x.screen)}, ${stateName(t, x.state).toLowerCase()}`);

/** The state was drawn although the app's code does not have it. */
export const notInApp = (d: Pick<AidlcDesignDto, "notInCode">, x: DesignSpotAt) => !isSystem(x) && d.notInCode.includes(`${x.screen}/${x.state}`);

/** What the check noticed in one picture, in words; about the app itself when the design records an app already built. */
export function pictureNotes(t: T, d: Pick<AidlcDesignDto, "check" | "basis">, key: string): string[] {
  const c = d.check;
  if (!c?.done) return [];
  const count = (kind: "text" | "control") => c.contrast.filter((x) => x.kind === kind).reduce((n, x) => n + (x.places.find((p) => p.key === key)?.count ?? 0), 0);
  const text = count("text"), control = count("control"), loose = c.loose.find((x) => x.key === key)?.count ?? 0;
  const about = d.basis === "app" ? "app" : "design";
  return [
    ...(text ? [t(`design.note.text.${about}`, { n: String(text) })] : []),
    ...(control ? [t(`design.note.control.${about}`, { n: String(control) })] : []),
    ...(loose ? [t("design.note.loose", { n: String(loose) })] : []),
  ];
}

const WHY = {
  notConnected: "design.why.notConnected", noPlan: "design.why.noPlan", stopped: "design.why.stopped", interrupted: "design.why.interrupted", noMerge: "design.why.noMerge",
  noDesign: "design.why.noDesign", budget: "design.why.budget", version: "design.why.version",
} as const satisfies Record<string, MessageKey>;
/**
 * A failed design in words. Only its pictures missing: the drawing is safe in Figma. Otherwise why, and, once drawing had
 * begun, that a page may be left in the Figma file and which kept version of the file holds it as it was.
 */
export function failedWords(t: T, d: Pick<AidlcDesignDto, "reason" | "begun" | "keptVersion">): { title: string; text: string } {
  if (d.reason === "pictures") return { title: t("design.failed.pictures"), text: t("design.failed.picturesText") };
  const why = t(Object.hasOwn(WHY, d.reason ?? "") ? WHY[d.reason as keyof typeof WHY] : "design.why.other");
  const left = !d.begun ? "" : d.keptVersion ? t("design.failed.left", { version: d.keptVersion }) : t("design.failed.leftNew");
  return { title: t("design.failed.title"), text: left ? `${why} ${left}` : why };
}
