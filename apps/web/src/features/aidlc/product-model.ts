import type { ProductProposal } from "@starterkit/shared/aidlc/product";

export type PictureTheme = "light" | "dark";
export type PictureDevice = "desktop" | "phone";
/** The name a drawn screen's picture has in the project ("stock-desktop-light.png"). */
export const pictureName = (screen: string, device: PictureDevice, theme: PictureTheme) => `${screen}-${device}-${theme}.png`;
/** Without its ".png": the app's way to the API (`v1Path`) lets no dot through, and the API takes the bare name. */
export const productPictureUrl = (space: string, run: string, name: string) =>
  `/api/spaces/${encodeURIComponent(space)}/aidlc/runs/${encodeURIComponent(run)}/product/pictures/${encodeURIComponent(name.replace(/\.png$/, ""))}`;
/** The requests by the wave they may be built in, the first wave first. */
export function waves<R extends { wave: number }>(requests: readonly R[]): { wave: number; requests: R[] }[] {
  return [...new Set(requests.map((r) => r.wave))].sort((a, b) => a - b).map((wave) => ({ wave, requests: requests.filter((r) => r.wave === wave) }));
}
/** A reference's address when it is one of the web: anything else an agent wrote there is shown as words, never as a link. */
export function webAddress(url: string): URL | null {
  const u = URL.parse(url);
  return u && (u.protocol === "https:" || u.protocol === "http:") ? u : null;
}
/** The screens whose pictures the plan holds. */
export const drawnScreens = (p: ProductProposal) => p.screens.filter((s) => s.drawn && p.pictures.some((f) => f.startsWith(`${s.id}-`)));
/** Those of the approved list to send next: not sent yet, with what they need already in the app; else simply the first left. */
export function nextUp<R extends { sent: unknown; waitsFor: readonly string[] }>(requests: readonly R[]): R[] {
  const left = requests.filter((r) => !r.sent), ready = left.filter((r) => !r.waitsFor.length);
  return ready.length ? ready : left;
}
