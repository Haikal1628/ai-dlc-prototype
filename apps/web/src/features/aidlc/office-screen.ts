/**
 * How the 3D office takes the screen (PRD 0.90, §12.12.7, Alvien 19 Dec 2026: "View in 3D" goes straight to full screen).
 * The click asks for full screen on the office's container; a browser that refuses, or has none, gets a layer over the
 * whole window instead. One way out: "Back to 2D", or Esc (the browser's own in full screen, the page's in the layer).
 */
export type ScreenMode = "full" | "layer";

/** Ask for full screen synchronously, inside the click (the user gesture), and say where the office opened. */
export function enterScreen(el: { requestFullscreen?: () => Promise<void> }, doc: { fullscreenEnabled: boolean }): Promise<ScreenMode> {
  if (!doc.fullscreenEnabled || typeof el.requestFullscreen !== "function") return Promise.resolve("layer");
  return el.requestFullscreen().then((): ScreenMode => "full", (): ScreenMode => "layer");
}

/** A `fullscreenchange` that took the office out of full screen: close it. */
export const leftScreen = (mode: ScreenMode | null, doc: { fullscreenElement: Element | null }, el: Element) =>
  mode === "full" && doc.fullscreenElement !== el;

/** The page closes on Esc only in the layer: in full screen the browser's Esc leaves it, and `leftScreen` closes. */
export const closesOnEsc = (mode: ScreenMode | null, key: string) => mode === "layer" && key === "Escape";

/** The sidebar's View in 3D row (PRD 0.93) is for everyone who may view runs: the bar lists only those projects. */
export const officeRowShown = (projects: readonly { id: string }[]) => projects.length > 0;
