// @vitest-environment happy-dom
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { act, createElement as h, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@starterkit/ui/ui/dialog";
import { inApp } from "./components/render.test-util";
import { NewRequestDialog } from "./new-request-dialog";
import { useGiveBack } from "./use-give-back";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined }) }));
vi.mock("@/lib/client/auth-context", () => ({ useAuth: () => ({ user: { id: "u1", roles: [] } }) }));
vi.mock("./use-aidlc", () => ({ useAidlcMemberFaces: () => ({ data: { items: [] } }), useAidlcPartMatch: () => ({ data: undefined }), useAidlcProject: () => ({ data: {} }) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
afterEach(async () => { await act(async () => root?.unmount()); document.body.innerHTML = ""; });

const escape = async () => {
  await act(async () => { document.querySelector('[role="dialog"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); // Radix gives focus back a tick after the dialog is gone
};

function Small({ onClose }: { onClose: () => void }) {
  return h(Dialog, { open: true, onOpenChange: onClose }, h(DialogContent, { onCloseAutoFocus: useGiveBack() }, h(DialogTitle, null, "Small"), h(DialogDescription, null, "One")));
}
function Page({ dialog }: { dialog: (close: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(false), [menu, setMenu] = useState(true);
  return h("main", null, h("h1", null, "Page"),
    h("button", { id: "plain", onClick: () => setOpen(true) }, "Open"),
    h("button", { id: "menu-button" }, "Menu"),
    menu && h("div", { role: "menu", "aria-labelledby": "menu-button" }, h("button", { id: "item", role: "menuitem", onClick: () => { setOpen(true); setTimeout(() => act(() => setMenu(false))); } }, "Item")),
    open && dialog(() => setOpen(false)));
}
async function openFrom(id: string, dialog: (close: () => void) => React.ReactNode) {
  const el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
  await act(async () => root!.render(inApp(h(Page, { dialog }))));
  const b = document.getElementById(id)!;
  await act(async () => { b.focus(); b.click(); });
  expect(document.querySelector('[role="dialog"]')).not.toBeNull();
}

describe("where the keyboard is after a dialog closes", () => {
  it("is the button that opened it", async () => {
    await openFrom("plain", (onClose) => h(Small, { onClose }));
    await escape();
    expect(document.activeElement?.id).toBe("plain");
  });

  it("is the menu's button when a menu item opened it, since the item is gone by then", async () => {
    await openFrom("item", (onClose) => h(Small, { onClose }));
    await escape();
    expect(document.activeElement?.id).toBe("menu-button");
  });

  it("is the page's heading when the button is gone, never the body", async () => {
    await openFrom("plain", (onClose) => h(Small, { onClose }));
    document.getElementById("plain")!.remove();
    await escape();
    expect(document.activeElement?.tagName).toBe("H1");
  });

  it("is the button again after New request closes", async () => {
    await openFrom("plain", (onClose) => h(NewRequestDialog, { projects: [{ id: "p1", spaceId: "s1", name: "Tasks app", decidesOwn: true }], initial: "p1", onClose }));
    await escape();
    expect(document.activeElement?.id).toBe("plain");
  });
});

/** The opening tags of `DialogContent` that say nothing about focus. */
const silent = (src: string) => [...src.matchAll(/<DialogContent\b(?:=>|[^>])*>/g)].map((m) => m[0]).filter((tag) => !tag.includes("onCloseAutoFocus"));

describe("every AI-DLC dialog says where focus goes when it closes", () => {
  it("in every file", () => {
    const files = readdirSync(import.meta.dirname, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx"));
    expect(files.length).toBeGreaterThan(50);
    expect(files.flatMap((f) => silent(readFileSync(path.join(import.meta.dirname, f), "utf8")).map((tag) => `${f}: ${tag.slice(0, 80)}`))).toEqual([]);
  });

  it("the check sees a dialog that does not", () => {
    expect(silent('<DialogContent closeLabel={t("x")}>')).toHaveLength(1);
    expect(silent('<DialogContent closeLabel={t("x")} onCloseAutoFocus={(e) => back(e)}>')).toEqual([]);
    expect(silent('<DialogContent\n  className="a"\n  onOpenAutoFocus={() => go()}>')).toHaveLength(1);
  });
});
