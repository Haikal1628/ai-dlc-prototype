import { describe, expect, it } from "vitest";
import { isSidebarShortcut } from "./sidebar-shortcut";

const k = (o: Partial<{ key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean; tag: string; editable: boolean }>) => ({
  key: "b", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...o,
  target: { tagName: o.tag ?? "BODY", isContentEditable: o.editable ?? false },
});

// Alvien, 18 Dec 2026 (via design): the sidebar toggle's tooltip says "Hide sidebar (Ctrl+B)", and Ctrl+B does it.
describe("isSidebarShortcut", () => {
  it("Ctrl+B or Cmd+B toggles the sidebar", () => {
    expect(isSidebarShortcut(k({ ctrlKey: true }))).toBe(true);
    expect(isSidebarShortcut(k({ metaKey: true, key: "B" }))).toBe(true);
  });
  it("never while typing (bold in a text field stays the field's own), and not with Alt or Shift", () => {
    for (const tag of ["INPUT", "TEXTAREA", "SELECT"]) expect(isSidebarShortcut(k({ ctrlKey: true, tag }))).toBe(false);
    expect(isSidebarShortcut(k({ ctrlKey: true, editable: true }))).toBe(false);
    expect(isSidebarShortcut(k({ ctrlKey: true, altKey: true }))).toBe(false);
    expect(isSidebarShortcut(k({ ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(isSidebarShortcut(k({}))).toBe(false);
    expect(isSidebarShortcut(k({ ctrlKey: true, key: "k" }))).toBe(false);
  });
});
