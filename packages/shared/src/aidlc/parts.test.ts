import { describe, expect, it } from "vitest";
import { matchPart, partId, partsProblem, stubSuggest, takenFrom, type Part } from "./parts";

const shop: Part = { id: "shop", name: "Shop pages and cart", sentence: "What customers see: product pages, search, the cart.", paths: ["src/web/", "public/"] };
const orders: Part = { id: "orders", name: "Orders and payments", sentence: "Checkout, payment, receipts and the jobs behind them.", paths: ["src/api/", "src/jobs/"] };
const staff: Part = { id: "staff", name: "Staff dashboard", sentence: "The back office where staff manage orders and stock.", paths: ["src/admin/"] };
const PARTS = [shop, orders, staff];

describe("parts (PRD 0.85; engine contract 0.79 §3.1)", () => {
  it("an id is lower-case letters, digits and dashes, made from the name", () => {
    expect(partId("Shop pages & cart")).toBe("shop-pages-cart");
    expect(partId("  Ürün Kataloğu 2 ")).toBe("urun-katalogu-2");
    expect(partId("!!!")).toBe("part");
  });

  it("§3.1 refusals: outside builderPaths, a shared path, a bad or duplicate id, a shared entry inside a part", () => {
    const at = { builderPaths: ["src/", "public/"], sharedPaths: ["src/lib/"] };
    expect(partsProblem(PARTS, at)).toBeNull();
    expect(partsProblem([{ ...shop, paths: ["docs/"] }], at)).toBe("The part Shop pages and cart has a folder outside the app's code: docs/");
    expect(partsProblem([shop, { ...orders, paths: ["src/web/"] }], at)).toBe("Two parts share a folder: src/web/");
    expect(partsProblem([shop, { ...orders, paths: ["src/web/checkout/"] }], at)).toBe("Two parts share a folder: src/web/checkout/");
    expect(partsProblem([{ ...shop, id: "Shop" }], at)).toBe("A part id may hold lower-case letters, digits and dashes only: Shop");
    expect(partsProblem([shop, { ...orders, id: "shop" }], at)).toBe("Two parts have the same id: shop");
    expect(partsProblem([shop], { builderPaths: ["src/", "public/"], sharedPaths: ["src/web/lib/"] })).toBe("A shared folder sits inside the part Shop pages and cart: src/web/lib/");
    expect(partsProblem([{ ...shop, paths: [] }], at)).toBe("The part Shop pages and cart has no folder.");
  });

  it("stub suggestion: one part per sentence after the first (the overview), named from its words, placed on a matching top folder", () => {
    const s = stubSuggest({ description: "An online shop. Customers browse products and pay at checkout. Our staff use the admin dashboard to handle orders and stock.", folders: ["src/admin/", "src/shop/", "src/lib/"] });
    expect(s.map((p) => p.name)).toEqual(["Customers browse products", "Staff admin dashboard"]);
    expect(s.map((p) => p.sentence)).toEqual(["Customers browse products and pay at checkout.", "Our staff use the admin dashboard to handle orders and stock."]);
    expect(s[1]!.paths).toEqual(["src/admin/"]);
    // No folder matches: a folder named after the part, under src/.
    expect(s[0]!.paths).toEqual(["src/customers-browse-products/"]);
    // Under the Builder's first folder when the repository names one (a part outside builderPaths is refused, §3.1).
    expect(stubSuggest({ description: "A tasks app.", folders: [], base: "app/" })[0]!.paths).toEqual(["app/tasks/"]);
    // A single sentence is one part; never more than six.
    expect(stubSuggest({ description: "A tasks app.", folders: [] })).toHaveLength(1);
    expect(stubSuggest({ description: Array.from({ length: 10 }, (_, i) => `Part number ${i} does thing ${i}.`).join(" "), folders: [] })).toHaveLength(6);
  });

  it("a request's part: the one part whose words it uses, with the word it was read from; none or several is the whole app", () => {
    expect(matchPart("Add a discount code to checkout. One code per order, shown on the receipt.", PARTS)).toEqual({ id: "orders", word: "checkout" });
    expect(matchPart("Fix the typo on the cart page", PARTS)).toEqual({ id: "shop", word: "cart" });
    expect(matchPart("Make the app faster", PARTS)).toEqual({ id: "app", word: null });
    // "stock" (staff) and "checkout" (orders) score one each: a tie, so the whole app. The most words win otherwise.
    expect(matchPart("Show stock at checkout", PARTS)).toEqual({ id: "app", word: null });
    expect(matchPart("anything", [])).toEqual({ id: "app", word: null });
  });

  it("a new part says which part it takes code from, by the words it shares", () => {
    expect(takenFrom("Promos and vouchers: discount codes, vouchers and their receipts", PARTS)).toBe("orders");
    expect(takenFrom("A help centre for customers", [orders, staff])).toBeNull();
  });
});
