import { createElement as h, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PREFS, prefsCookie } from "@/lib/shared/prefs";
import { ForgotForm } from "@/features/auth/forgot-form";
import { ResetForm } from "@/features/auth/reset-form";
import { TwoFactorForm } from "@/features/auth/two-factor-form";
import { TooltipProvider } from "@starterkit/ui/ui/tooltip";

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined) }) }));
vi.mock("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); }, useRouter: () => ({ replace: () => undefined, refresh: () => undefined }) }));
vi.mock("@/lib/server/session", () => ({ authContext: async () => null, getSession: async () => ({}), pendingChallenge: () => null }));
vi.mock("@/lib/server/oauth", () => ({ oauthProviders: async () => ({ google: true, apple: false }) }));
vi.mock("@/lib/server/device", () => ({ trustedAccounts: async () => [] }));

import AuthLayout from "./layout";
import LoginPage, { generateMetadata } from "./login/page";

/** The cookie as the signed-in app's language switch writes it (prefs-context.tsx). */
const choose = (lang: "en" | "id") => jar.set("sk_prefs", decodeURIComponent(prefsCookie({ ...DEFAULT_PREFS, lang }, false).split(";")[0]!.slice("sk_prefs=".length)));
/** The server's HTML: what the first paint shows. */
const page = async (children: ReactNode) => renderToStaticMarkup(h(TooltipProvider, null, await AuthLayout({ children })));
const login = async (error?: string) => page(await LoginPage({ searchParams: Promise.resolve({ error }) }));

beforeEach(() => jar.clear());

describe("the sign-in pages follow the language last chosen in this browser (PRD 12.1)", () => {
  it("Indonesian from the first HTML: the form, the story panel, the page title and a failed sign-in", async () => {
    choose("id");
    const html = await login("inactive");
    expect(html).toContain('<main lang="id"');
    for (const s of ["Kata sandi", "Lupa kata sandi?", "Lanjut dengan Google", "Anda yang memutuskan.", "Anda putuskan", "Akun ini tidak aktif.", 'aria-label="Tampilkan kata sandi"']) expect(html).toContain(s);
    for (const s of ["Password", "Sign in", "You decide", "administrator<"]) expect(html).not.toContain(s);
    expect(await generateMetadata()).toEqual({ title: "Masuk" });
    expect(await login("oauth")).toContain("Proses masuk dengan Google atau Apple tidak selesai.");
  });
  it("English when nothing was chosen, or the cookie is unreadable", async () => {
    for (const raw of [null, "en", "lang=fr", "%%%"]) {
      jar.clear();
      if (raw === "en") choose("en"); else if (raw) jar.set("sk_prefs", raw);
      const html = await login();
      expect(html).toContain('<main lang="en"');
      expect(html).toContain("Use your email, username or NIP and password.");
    }
    expect(await generateMetadata()).toEqual({ title: "Sign in" });
  });
  it("no switch of its own; the code, forgot and reset pages follow the same language", async () => {
    choose("id");
    expect(await login()).not.toContain('data-slot="lang-switch"');
    expect(await page(h(TwoFactorForm, { next: "/", offerTrust: true }))).toContain("Percayai perangkat ini");
    expect(await page(h(ForgotForm))).toContain("Atur ulang kata sandi Anda");
    const reset = await page(h(ResetForm, { token: "t" }));
    expect(reset).toContain("Paling sedikit 12 karakter");
    expect(reset).toContain(", belum");
  });
});
