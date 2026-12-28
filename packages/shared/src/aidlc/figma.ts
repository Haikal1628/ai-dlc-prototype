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
