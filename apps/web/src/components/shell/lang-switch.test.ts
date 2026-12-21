import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_PREFS, type Prefs } from "@/lib/shared/prefs";
import { PrefsProvider } from "@/lib/client/prefs-context";
import { LangSwitch } from "./lang-switch";

let path = "/aidlc";
vi.mock("next/navigation", () => ({ usePathname: () => path, useRouter: () => ({ refresh: vi.fn() }) }));
const render = (lang: Prefs["lang"]) => renderToStaticMarkup(h(PrefsProvider, { initial: { ...DEFAULT_PREFS, lang }, secure: false, children: h(LangSwitch) }));

describe("language switch (PRD 1.11 §12.1, FR-UI-34)", () => {
  it("shows the active language: English by default, named for a screen reader in its own words", () => {
    const out = render("en");
    expect(out).toContain('role="radiogroup" aria-label="Language: English"');
    expect(out).toMatch(/aria-checked="true"[^>]*>EN</);
    expect(out).toMatch(/aria-checked="false"[^>]*>ID</);
  });
  it("Indonesian when the prefs say so", () => {
    const out = render("id");
    expect(out).toContain('aria-label="Bahasa: Indonesia"');
    expect(out).toMatch(/aria-checked="true"[^>]*>ID</);
  });
  it("only on /aidlc: no other page is in two languages", () => {
    path = "/users";
    expect(render("en")).toBe("");
    path = "/aidlc";
  });
});

describe("where the language control is (PRD 1.11 §12.1, design 21 Dec)", () => {
  it("/aidlc with the sidebar open: the footer row; collapsed: the account menu; elsewhere: nowhere", async () => {
    const { langPlace } = await import("./lang-switch");
    expect([langPlace("/aidlc/requests", false), langPlace("/aidlc", true), langPlace("/users", false), langPlace("/users", true)]).toEqual(["footer", "menu", null, null]);
  });
});
