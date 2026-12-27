// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MatchPartDto } from "@starterkit/shared/contracts/aidlc";
import { messagesOf } from "./i18n";
import { LangProvider } from "./i18n/lang";
import { RequestPart, RequestWhen, whenOf } from "./request-part";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const choices = [{ id: "shop", name: "Shop pages" }, { id: "orders", name: "Orders and payments" }];
const m = (o: Partial<MatchPartDto> = {}): MatchPartDto => ({ id: "orders", name: "Orders and payments", word: "checkout", parts: 2, choices, ahead: null, aiStopped: false, ...o });
const html = (el: ReturnType<typeof h>) => renderToStaticMarkup(h(LangProvider, { value: "en", messages: messagesOf("en"), children: el })).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("the check step's part and when it starts (PRD 1.10, mockup paralel.html frames 2 and 3)", () => {
  it("a free part starts now, a busy one waits for that request", () => {
    expect(html(h(RequestWhen, { match: m() }))).toBe("Starts now. Nobody else is working in Orders and payments. Other parts carry on side by side.");
    expect(html(h(RequestWhen, { match: m({ ahead: { run: 12, whole: false } }) }))).toBe("Waits for #12 in Orders and payments. One request works in a part at a time. Yours starts on its own when #12 is done, nothing to do.");
  });
  it("behind a whole-app request, as a whole-app request, in a project without parts, and with the AI stopped", () => {
    expect(html(h(RequestWhen, { match: m({ ahead: { run: 16, whole: true } }) }))).toMatch(/^Waits for #16, which changes the whole app\./);
    expect(whenOf(m({ id: "app", name: null, ahead: { run: 12, whole: false } }))).toBe("whole");
    expect(html(h(RequestWhen, { match: m({ id: "app", name: null, parts: 0, choices: [] }) }))).toBe("Starts now. Nothing else is running in this project.");
    expect(html(h(RequestWhen, { match: m({ aiStopped: true }) }))).not.toContain("Starts now");
  });
  it("one short row: the part and Change part; why it was read, or that the person chose it, is behind its i (U16)", async () => {
    for (const [chosen, why] of [[false, "Read from “checkout”."], [true, "Chosen by you."]] as const) {
      const el = document.createElement("div");
      document.body.append(el);
      const root = createRoot(el);
      await act(async () => root.render(h(LangProvider, { value: "en", messages: messagesOf("en"), children: h(RequestPart, { match: m(), chosen, disabled: false, onChoose: () => {} }) })));
      expect(el.textContent).toBe("Orders and paymentsChange part");
      await act(async () => el.querySelector<HTMLButtonElement>('button[aria-label="About Part of the app"]')!.click());
      for (let i = 0; i < 50 && !document.querySelector("[role=dialog]"); i++) await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
      expect(document.querySelector("[role=dialog]")!.textContent).toContain(why);
      await act(async () => root.unmount());
    }
  });
});
