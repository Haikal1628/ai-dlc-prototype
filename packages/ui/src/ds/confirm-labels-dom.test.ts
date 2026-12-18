// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { ConfirmActionDialog } from "./confirm-action-dialog";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
afterEach(async () => { await act(async () => root?.unmount()); root = null; document.body.innerHTML = ""; });
async function open(props: Record<string, unknown>) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(h(ConfirmActionDialog, {
    open: true, onOpenChange: () => {}, title: "Stop AI?", description: "It stops.", impact: ["3 runs stop."], reasons: [], actionLabel: "Stop AI",
    auditFields: false, onConfirm: async () => {}, ...props,
  } as never)));
  return document.body;
}

/** A screen in another language names the dialog's own words (the AI-DLC Indonesian catalog, id mapping); English by default. */
describe("ConfirmActionDialog: its own words can come from the screen", () => {
  it("English by default: Impact, Cancel, Close", async () => {
    const b = await open({});
    expect(b.textContent).toContain("Impact");
    expect(b.textContent).toContain("Cancel");
    expect(b.querySelector('[data-slot="dialog-close"]')?.textContent).toBe("Close");
  });
  it("impactLabel, cancelLabel and closeLabel replace them", async () => {
    const b = await open({ impactLabel: "Dampak", cancelLabel: "Batal", closeLabel: "Tutup" });
    expect(b.textContent).toContain("Dampak");
    expect(b.textContent).not.toContain("Impact");
    expect(b.textContent).toContain("Batal");
    expect(b.querySelector('[data-slot="dialog-close"]')?.textContent).toBe("Tutup");
  });
});
