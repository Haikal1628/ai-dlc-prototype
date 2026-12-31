/**
 * The pictures of a project's Figma design (docs/aidlc/rancangan-figma.md, point 8): every screen in every state and the
 * design system page, each in light and dark. The web's design viewer is a board of screens by states, so a picture is
 * kept under a fixed key and any other value is refused.
 */
export const DESIGN_STATES = ["data", "loading", "empty", "error", "stale"] as const;
export type DesignState = (typeof DESIGN_STATES)[number];
export const DESIGN_THEMES = ["light", "dark"] as const;
export type DesignTheme = (typeof DESIGN_THEMES)[number];

/** A screen to draw: `id` names it in keys and files, `name` is what a person reads. */
export interface DesignScreen { id: string; name: string }
export const DESIGN_SYSTEM = "design-system";
/** Lower-case letters, digits and dashes; the design system's own name is taken. */
export const screenIdOk = (id: string): boolean => /^[a-z0-9][a-z0-9-]{0,39}$/.test(id) && id !== DESIGN_SYSTEM;

/** "design-system/light", "cart/loading-dark": the picture's key, and its file with ".png" behind it. */
export const systemKey = (theme: DesignTheme): string => `${DESIGN_SYSTEM}/${theme}`;
export const screenKey = (screen: string, state: DesignState, theme: DesignTheme): string => `${screen}/${state}-${theme}`;

/** Every picture a design needs: a design that lacks one of them is not complete. */
export function designKeys(screens: readonly DesignScreen[]): string[] {
  return [
    ...DESIGN_THEMES.map(systemKey),
    ...screens.flatMap((s) => DESIGN_STATES.flatMap((state) => DESIGN_THEMES.map((theme) => screenKey(s.id, state, theme)))),
  ];
}

/**
 * The most one design may hold, the same in the engine's download and the database's checks: screens, and one picture's
 * bytes and side in pixels. 20 screens are 202 pictures.
 */
export const DESIGN_LIMITS = { screens: 20, bytes: 10 * 1024 * 1024, side: 20_000 } as const;
export const DESIGN_PICTURES_MAX = DESIGN_THEMES.length * (1 + DESIGN_LIMITS.screens * DESIGN_STATES.length);

/** Whether a project keeps its design in Figma (PRD 1.27, Alvien, 28 Dec 2026). Not asked yet is no "on": no call, no cost. */
export const FIGMA_CHOICES = ["on", "off", "unasked"] as const;
export type FigmaChoice = (typeof FIGMA_CHOICES)[number];
/** `skipped`: nothing was drawn, as the merge changed no screen, or Figma or its agent was off then (reason `DESIGN_OFF`). */
export const DESIGN_OFF = "off";
export const DESIGN_JOB_STATES = ["pending", "running", "failed", "done", "skipped"] as const;
export type DesignJobState = (typeof DESIGN_JOB_STATES)[number];
/**
 * What a design follows. `app`: an app that is built already, recorded as people use it, so a colour that is too faint
 * stays as it is and the note on it is about the app. `design`: drawn before the code, which will follow it, so the design
 * itself has to reach the contrast.
 */
export const DESIGN_BASES = ["app", "design"] as const;
export type DesignBasis = (typeof DESIGN_BASES)[number];
/** The agent calls of one design, in order. `screens`: which screens a merge changed; `version`: the file kept as it was. */
export const DESIGN_STEPS = ["screens", "file", "version", "draw", "check", "repair", "recheck", "pictures"] as const;
export type DesignStep = (typeof DESIGN_STEPS)[number];
/** What one call cost; `costLowerBound`: it was cut before it said so. `model`, `effort`: what it worked with; absent in older records. */
export interface DesignCall { step: DesignStep; cost: number; ms: number; costLowerBound: boolean; model?: string; effort?: string }
/** The name of the file's version kept before version `v` is drawn, for whoever has to put the file back. */
export const keptVersionName = (v: string): string => `Before v${v}`;
export const figmaUrl = (fileKey: string): string => `https://www.figma.com/design/${fileKey}`;

/** "cart/stale": a screen's state, light and dark together. */
export const stateKey = (screen: string, state: DesignState): string => `${screen}/${state}`;

/** Places in one picture's frame: how many, and the first few of them as Figma node ids. */
export interface DesignSpot { key: string; count: number; nodes: string[] }
/** Two colours next to each other that are too close: `on` is what lies behind the text, button or field. */
export interface DesignContrast { kind: "text" | "control"; colours: string[]; on: string; ratio: number; needs: number; places: DesignSpot[] }
/**
 * What the engine itself read in Figma after the drawing: notes on the design, never a reason to drop its pictures.
 * "Not certain" is neither passed nor failed. `controls`: the buttons and fields it recognised by their component's name;
 * 0 means their contrast was not looked at.
 */
export type DesignCheck =
  | { done: false; why: string }
  | { done: true; loose: DesignSpot[]; unsure: DesignSpot[]; contrast: DesignContrast[]; contrastUnsure: DesignSpot[]; controls: number };
/** WCAG 2.2: 1.4.3 for text (its lower bar for large text is not used), 1.4.11 for the edge of a button or a field. */
export const CONTRAST_NEEDS = { text: 4.5, control: 3 } as const;
/** The contrast of two "#rrggbb" colours, 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const light = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [light(a), light(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
