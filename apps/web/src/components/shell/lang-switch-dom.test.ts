// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_PREFS } from "@/lib/shared/prefs";
import { PrefsProvider } from "@/lib/client/prefs-context";
import { LangSwitch } from "./lang-switch";

const seen: string[] = [];
const refresh = vi.fn(() => { seen.push(decodeURIComponent(document.cookie)); });
vi.mock("next/navigation", () => ({ usePathname: () => "/aidlc/requests", useRouter: () => ({ refresh }) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("switching the language (FR-UI-34)", () => {
  it("writes the choice to the prefs cookie, then asks the server for the page again, once; the URL stays", async () => {
    const box = document.body.appendChild(document.createElement("div"));
    const before = location.href;
    await act(async () => { createRoot(box).render(h(PrefsProvider, { initial: DEFAULT_PREFS, secure: false, children: h(LangSwitch) })); });
    await act(async () => { box.querySelectorAll<HTMLButtonElement>("[role=radio]")[1]!.click(); });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(seen[0]).toContain("lang=id");
    expect(location.href).toBe(before);
    expect(box.querySelector("[role=radiogroup]")!.getAttribute("aria-label")).toBe("Bahasa: Indonesia");
  });
  it("pressing the active language does nothing", async () => {
    refresh.mockClear();
    const box = document.body.appendChild(document.createElement("div"));
    await act(async () => { createRoot(box).render(h(PrefsProvider, { initial: DEFAULT_PREFS, secure: false, children: h(LangSwitch) })); });
    await act(async () => { box.querySelectorAll<HTMLButtonElement>("[role=radio]")[0]!.click(); });
    expect(refresh).not.toHaveBeenCalled();
  });
});
