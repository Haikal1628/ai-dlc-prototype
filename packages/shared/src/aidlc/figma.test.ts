import { describe, expect, it } from "vitest";
import { designKeys, screenIdOk } from "./figma";

describe("the pictures a design needs", () => {
  it("is the design system in light and dark, and every screen in five states, light and dark", () => {
    const keys = designKeys([{ id: "cart", name: "Cart" }, { id: "pay", name: "Payment" }]);
    expect(keys).toHaveLength(2 + 2 * 5 * 2);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toEqual(expect.arrayContaining(["design-system/light", "design-system/dark", "cart/data-light", "cart/stale-dark", "pay/loading-light"]));
  });
  it("takes no screen id that leaves its folder or takes the design system's name", () => {
    expect(["cart", "new-order", "s1"].every(screenIdOk)).toBe(true);
    expect(["", "../x", "a/b", "Cart", "design-system", "-a", "a.b", "a".repeat(41)].filter(screenIdOk)).toEqual([]);
  });
});
