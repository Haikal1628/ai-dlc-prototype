import type { ReactElement } from "react";
import { expect, it, vi } from "vitest";

const at = vi.hoisted(() => ({ path: "/", lang: "id", starter: false }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-pathname": at.path }),
  cookies: async () => ({ get: (name: string) => (name === "sk_prefs" ? { value: `lang=${at.lang}` } : undefined) }),
}));
vi.mock("@/lib/server/config", () => ({ config: () => ({ STARTER_MODULES: at.starter, COOKIE_SECURE: false }) }));
vi.mock("./fonts", () => ({ fontVariables: "" }));
vi.mock("./globals.css", () => ({}));
const { default: RootLayout } = await import("./layout");

it.each([
  ["/aidlc/requests?view=all", "id", false, "id"], ["/users", "id", false, "id"], ["/aidlc", "en", false, "en"],
  // Pages that are in English whatever the viewer picked.
  ["/me", "id", false, "en"], ["/users", "id", true, "en"],
] as const)("the document at %s says its language, so a screen reader pronounces it right (viewer: %s)", async (path, lang, starter, said) => {
  Object.assign(at, { path, lang, starter });
  const html = await RootLayout({ children: null }) as ReactElement<{ lang: string }>;
  expect(html.props.lang).toBe(said);
});
