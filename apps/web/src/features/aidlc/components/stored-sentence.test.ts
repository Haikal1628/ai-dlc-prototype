// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getT } from "../i18n";

// Only the language: the app frame would load the whole kit again for each fresh module graph below.
vi.mock("../i18n/lang", () => ({ useT: () => getT("id") }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const TEXT = "QA failed after 2 reworks and 1 replan. A person decides what happens next.";
/** What the component loaded is kept per page, so each test starts from a fresh one. */
beforeEach(() => vi.resetModules());
afterEach(() => { vi.doUnmock("../stored-text"); document.body.innerHTML = ""; });

async function page() {
  const { StoredSentence } = await import("./stored-sentence");
  return async () => {
    const el = document.createElement("div");
    document.body.append(el);
    await act(async () => createRoot(el).render(h("p", null, h(StoredSentence, { text: TEXT }))));
    return el;
  };
}
const settled = async (el: HTMLElement) => {
  for (let i = 0; i < 200 && el.querySelector(".invisible"); i++) await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  return el.querySelector("p")!;
};

describe("StoredSentence", () => {
  it("says the recorded sentence in the viewer's words once they are loaded, then at once for the next one", async () => {
    const show = await page();
    const p = await settled(await show());
    expect(p.innerHTML).toBe("QA masih menemukan masalah setelah 2 kirim balik dan 1 rencana ulang. Orang yang menentukan langkah berikutnya.");
    expect((await show()).querySelector(".invisible")).toBeNull();
  });
  it("shows the recorded sentence when the words cannot be loaded", async () => {
    vi.doMock("../stored-text", () => { throw new Error("chunk gone"); });
    const show = await page();
    expect((await settled(await show())).innerHTML).toBe(TEXT);
  });
});
