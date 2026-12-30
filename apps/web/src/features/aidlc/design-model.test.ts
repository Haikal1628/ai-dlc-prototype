import { describe, expect, it } from "vitest";
import type { AidlcDesignDto } from "@starterkit/shared/contracts/aidlc";
import { failedWords, moveSpot, notInApp, pictureNotes, pictureOf, spotFrom } from "./design-model";
import { spotName, spotParam, SYSTEM_SPOT } from "./design-notes";
import { getT } from "./i18n";

const t = getT("en");
const d = {
  screens: [{ id: "cart", name: "Cart" }, { id: "pay", name: "Payment" }], notInCode: ["cart/stale"], basis: "app",
  pictures: [{ id: "1", key: "design-system/light", width: 1, height: 1 }, { id: "2", key: "cart/loading-dark", width: 1, height: 1 }],
  check: { done: true, loose: [{ key: "cart/data-light", count: 2 }], unsure: [], contrastUnsure: [], controls: 0, contrast: [
    { kind: "text", colours: ["#aaaaaa"], on: "#ffffff", ratio: 2.3, needs: 4.5, places: [{ key: "cart/data-light", count: 3 }, { key: "pay/data-light", count: 9 }] },
    { kind: "text", colours: ["#bbbbbb"], on: "#ffffff", ratio: 1.9, needs: 4.5, places: [{ key: "cart/data-light", count: 1 }] },
  ] },
} as unknown as AidlcDesignDto;

describe("a design's places", () => {
  it("each opens from its own address; one the design does not have opens the board, none is closed", () => {
    for (const x of [SYSTEM_SPOT, { screen: "cart", state: "loading" } as const]) expect(spotFrom(spotParam(x), d)).toEqual(x);
    expect([spotFrom("board", d), spotFrom("gone.data", d), spotFrom("cart.nope", d), spotFrom("cart", d), spotFrom(null, d)]).toEqual([null, null, null, null, undefined]);
  });
  it("finds the picture of a screen's state and of the design system, and names both", () => {
    expect(pictureOf(d, { screen: "cart", state: "loading" }, "dark")?.id).toBe("2");
    expect(pictureOf(d, { screen: "cart", state: "loading" }, "light")).toBeNull();
    expect(pictureOf(d, SYSTEM_SPOT, "light")?.id).toBe("1");
    expect([spotName(t, d, { screen: "cart", state: "stale" }), spotName(t, d, SYSTEM_SPOT)]).toEqual(["Cart, old data", "Design system"]);
    expect([notInApp(d, { screen: "cart", state: "stale" }), notInApp(d, { screen: "pay", state: "stale" }), notInApp(d, SYSTEM_SPOT)]).toEqual([true, false, false]);
  });
  it("arrow keys: states sideways, screens up and down, nothing past the ends", () => {
    expect(moveSpot(d, { screen: "cart", state: "data" }, "ArrowRight")).toEqual({ screen: "cart", state: "loading" });
    expect(moveSpot(d, { screen: "cart", state: "stale" }, "ArrowDown")).toEqual({ screen: "pay", state: "data" });
    expect(moveSpot(d, { screen: "cart", state: "error" }, "ArrowUp")).toEqual(SYSTEM_SPOT);
    expect([moveSpot(d, { screen: "cart", state: "data" }, "ArrowLeft"), moveSpot(d, { screen: "pay", state: "stale" }, "ArrowRight"), moveSpot(d, { screen: "pay", state: "data" }, "ArrowDown"), moveSpot(d, SYSTEM_SPOT, "ArrowRight"), moveSpot(d, SYSTEM_SPOT, "ArrowUp"), moveSpot(d, SYSTEM_SPOT, "Enter")]).toEqual([null, null, null, null, null, null]);
  });
});

describe("what the check noticed", () => {
  it("counts one picture's places, and says whether it is about the app or the design", () => {
    expect(pictureNotes(t, d, "cart/data-light")).toEqual(["Text that is hard to read in the app itself, low contrast: 4", "Colours and texts drawn without the design system: 2"]);
    expect(pictureNotes(t, { ...d, basis: "design" }, "pay/data-light")).toEqual(["Text that is hard to read in the design, low contrast: 9"]);
    expect([pictureNotes(t, d, "pay/data-dark"), pictureNotes(t, { ...d, check: { done: false } }, "cart/data-light"), pictureNotes(t, { ...d, check: null }, "cart/data-light")]).toEqual([[], [], []]);
  });
});

describe("a failed design in words", () => {
  const f = (reason: string, begun: boolean, keptVersion: string | null = null) => failedWords(t, { reason, begun, keptVersion });
  it("only the pictures missing: the design itself is safe", () => {
    expect(f("pictures", true, "Before v1.0.1")).toEqual({ title: "The pictures couldn't be fetched from Figma", text: "The design is safe in Figma. Fetch it again to see it here." });
  });
  it("a drawing that had begun may have left a page, and names the kept version; one that had not says nothing of it", () => {
    expect(f("stopped", true, "Before v1.0.1").text).toBe('The AI was stopped while it worked. A page that is not finished may be left in the Figma file. The version "Before v1.0.1" in Figma is the file as it was before.');
    expect(f("interrupted", true).text).toBe("The server stopped while the design was being drawn. A page that is not finished may be left in the Figma file.");
    expect(f("noPlan", false).text).not.toContain("page");
  });
  it("an unknown code, an object's own name included, gets the plain sentence", () => {
    for (const x of ["script", "constructor", "toString"]) expect(f(x, false).text).toBe("The work ended before the design was complete.");
  });
});
