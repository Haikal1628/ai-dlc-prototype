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

  it("an Indonesian request goes by its own words too, not by \"untuk\", \"dengan\" or \"halaman\"", () => {
    const kasir: Part = { id: "kasir", name: "Kasir", sentence: "Mencatat penjualan dan mencetak struk.", paths: ["src/kasir/"] };
    const laporan: Part = { id: "laporan", name: "Laporan", sentence: "Halaman ringkasan untuk pemilik, dengan grafik yang mudah dibaca.", paths: ["src/laporan/"] };
    const toko = [kasir, laporan];
    expect(matchPart("Tambahkan tombol cetak ulang untuk kasir, dengan struk yang lebih kecil", toko)).toEqual({ id: "kasir", word: "kasir" });
    expect(matchPart("Buat halaman baru untuk kasir", toko)).toEqual({ id: "kasir", word: "kasir" });
    // One word of each part: it could be either, so the whole app, and the sender picks.
    expect(matchPart("Buat halaman ringkasan untuk kasir", toko)).toEqual({ id: "app", word: null });
    expect(matchPart("Grafiknya salah warna", toko)).toEqual({ id: "laporan", word: "grafiknya" });
    expect(matchPart("Buat halaman yang lebih bagus untuk semua", toko)).toEqual({ id: "app", word: null });
    expect(takenFrom("Promo: potongan harga untuk pelanggan dengan struk", toko)).toBe("kasir");
  });

  it("a part suggested from an Indonesian description is named from its words, not from \"di\", \"untuk\" or \"dan\"", () => {
    const s = stubSuggest({ description: "Toko kopi online. Untuk pelanggan: melihat menu dan memesan. Di belakang, karyawan mengelola stok untuk semua cabang.", folders: ["src/stok/"] });
    expect(s.map((p) => p.name)).toEqual(["Pelanggan melihat menu", "Belakang karyawan mengelola"]);
    expect(s[1]!.paths).toEqual(["src/stok/"]);
  });

  it("words every request says count for no part in English either", () => {
    expect(matchPart("Add a page for staff", PARTS)).toEqual({ id: "staff", word: "staff" });
  });

  it("a new part says which part it takes code from, by the words it shares", () => {
    expect(takenFrom("Promos and vouchers: discount codes, vouchers and their receipts", PARTS)).toBe("orders");
    expect(takenFrom("A help centre for customers", [orders, staff])).toBeNull();
  });
});
