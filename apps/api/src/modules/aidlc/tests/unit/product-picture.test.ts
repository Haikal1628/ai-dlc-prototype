import { expect, it } from "bun:test";
import { pictureFile } from "../../product";

const plan = { pictures: ["stock-desktop-light.png"], restyle: { asked: "a new look", identity: [], decide: [], before: ["stock-phone-dark.png"], unseen: [] } };

it("a plan's picture is found by the name it gives, with or without its ending, now and as it was", () => {
  expect(pictureFile(plan, "stock-desktop-light", "pictures")).toBe("product/pictures/stock-desktop-light.png");
  expect(pictureFile(plan, "stock-desktop-light.png", "pictures")).toBe("product/pictures/stock-desktop-light.png");
  expect(pictureFile(plan, "stock-phone-dark", "before")).toBe("product/before/stock-phone-dark.png");
});
it("no other name reads anything, also not one of the other kind or of a plan without a new look", () => {
  for (const name of ["stock-phone-dark", "../before/stock-phone-dark", "../../product.json", "", "stock.html"]) expect(pictureFile(plan, name, "pictures"), name).toBeNull();
  expect(pictureFile(plan, "stock-desktop-light", "before")).toBeNull();
  expect(pictureFile({ pictures: plan.pictures }, "stock-desktop-light", "before")).toBeNull();
  expect(pictureFile(null, "stock-desktop-light", "pictures")).toBeNull();
});
