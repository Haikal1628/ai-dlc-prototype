import { describe, expect, it } from "vitest";
import { added, removed, renamed, splitStep } from "./parts-model";

const A = { id: "shop", name: "Shop", sentence: "What customers see.", paths: ["src/shop/"], runsThisWeek: 4, usual: ["Budi"] };
const B = { id: "orders", name: "Orders", sentence: "Checkout and payment.", paths: ["src/api/", "src/jobs/"], runsThisWeek: 6, usual: [] };

describe("parts model (PRD 0.85 Parts tab)", () => {
  it("rename, remove and add give the whole list the API saves, ids kept", () => {
    expect(renamed([A, B], "orders", "  Orders and payments ")).toEqual([
      { id: "shop", name: "Shop", sentence: "What customers see.", paths: ["src/shop/"] },
      { id: "orders", name: "Orders and payments", sentence: "Checkout and payment.", paths: ["src/api/", "src/jobs/"] },
    ]);
    expect(removed([A, B], "shop")).toEqual([{ id: "orders", name: "Orders", sentence: "Checkout and payment.", paths: ["src/api/", "src/jobs/"] }]);
    expect(added([A], { id: "promos", name: "Promos", sentence: "Discount codes.", paths: ["src/promos/"] }).map((p) => p.id)).toEqual(["shop", "promos"]);
  });

  it("the split's step: the PO describes (1), sees a suggestion (2), or tells what it should have after Not quite (again)", () => {
    expect(splitStep({ suggestion: null, notQuite: false })).toBe("describe");
    expect(splitStep({ suggestion: [], notQuite: false })).toBe("suggestion");
    expect(splitStep({ suggestion: [], notQuite: true })).toBe("again");
  });
});
