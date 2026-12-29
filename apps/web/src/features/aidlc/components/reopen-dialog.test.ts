// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/client/api";
import { inApp } from "./render.test-util";

/** Opening a closed request again (PRD 1.38): what happens is said before the press, and nothing is sent twice or lost on a failure. */
const calls = vi.hoisted(() => ({ api: vi.fn(), toast: vi.fn() }));
vi.mock("@starterkit/ui/ui/toast", () => ({ toast: Object.assign(calls.toast, { success: calls.toast, error: vi.fn() }) }));
vi.mock("@/lib/client/api", async (own) => ({ ...(await own<object>()), api: calls.api }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { default: ReopenDialog } = await import("./reopen-dialog");

const S = "0190a0b0-0000-7000-8000-000000000001", R = "0190a0b0-0000-7000-8000-000000000002";
let root: Root | undefined;
beforeEach(() => { calls.api.mockReset(); calls.toast.mockReset(); });
afterEach(async () => { await act(async () => root?.unmount()); document.body.innerHTML = ""; });
async function open(lang: "en" | "id" = "en") {
  const onClose = vi.fn(), el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
  await act(async () => root!.render(inApp(h(ReopenDialog, { space: S, id: R, onClose }), lang)));
  return onClose;
}
const dialog = () => document.querySelector('[role="dialog"]')!;
const button = (text: string) => [...dialog().querySelectorAll("button")].find((b) => b.textContent === text)!;
async function write(text: string) {
  const field = dialog().querySelector("textarea")!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, text); field.dispatchEvent(new Event("input", { bubbles: true })); });
}

describe("Reopen this request", () => {
  it("says before the press that it is paused again, that the work is kept and what comes after", async () => {
    await open();
    for (const s of ["Reopen this request?", "The request is paused again where it was closed. No AI starts yet.", "The work done before it was closed is kept, so nothing starts over.", "The checks and the approvals stay the same."]) expect(dialog().textContent).toContain(s);
    await act(async () => root!.unmount());
    await open("id");
    expect(dialog().textContent).toContain("Buka lagi request ini?");
  });

  it("sends the reason once, says so, and closes", async () => {
    let done = (_: unknown) => {};
    calls.api.mockImplementation((_: string, init?: { method?: string }) => (init?.method === "POST" ? new Promise((r) => { done = r; }) : new Promise(() => {})));
    const onClose = await open();
    await write("  Needed after all.  ");
    await act(async () => button("Reopen this request").click());
    // While it is on its way the button says so, and a second press or Cancel does nothing.
    expect(button("Reopening").getAttribute("aria-disabled")).toBe("true");
    await act(async () => { button("Reopening").click(); });
    expect(button("Cancel").disabled).toBe(true);
    expect(calls.api.mock.calls.filter(([, i]) => i?.method === "POST")).toEqual([[`/api/spaces/${S}/aidlc/runs/${R}/reopen`, { method: "POST", body: JSON.stringify({ reason: "Needed after all." }) }]]);
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => done({ id: R }));
    expect(calls.toast).toHaveBeenCalledWith("Request reopened. Choose how it goes on.");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("gives focus back to the button that opened it, and to the ⋯ menu once that button is gone", async () => {
    const opener = document.createElement("button"), header = document.createElement("div");
    header.dataset.slot = "page-header";
    header.innerHTML = "<button data-more-actions></button>";
    document.body.append(opener, header);
    const closed = async () => {
      await act(async () => root!.unmount());
      await new Promise((r) => setTimeout(r, 10));
      return document.activeElement;
    };
    opener.focus();
    await open();
    expect(dialog().contains(document.activeElement)).toBe(true);
    expect(await closed()).toBe(opener);
    await open();
    opener.remove();
    expect(await closed()).toBe(header.querySelector("button"));
  });

  it("a refusal stays in the dialog, with the reason still typed", async () => {
    calls.api.mockImplementation(async (_: string, init?: { method?: string }) => { if (init?.method === "POST") throw new ApiError(409, "invalid_state", "This request is not closed, so there is nothing to reopen."); return new Promise(() => {}); });
    const onClose = await open();
    await write("Needed after all.");
    await act(async () => button("Reopen this request").click());
    expect(dialog().querySelector('[role="alert"]')!.textContent).toBe("This request is not closed, so there is nothing to reopen.");
    expect(dialog().querySelector("textarea")!.value).toBe("Needed after all.");
    expect([onClose.mock.calls.length, calls.toast.mock.calls.length, button("Reopen this request").getAttribute("aria-disabled")]).toEqual([0, 0, null]);
  });
});
