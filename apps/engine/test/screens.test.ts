import { describe, expect, test } from "bun:test";
import { SCREENS_MAX, screensOf } from "../src/screens";

const read = (x: unknown) => screensOf(typeof x === "string" ? x : JSON.stringify(x));
const one = { name: "Two items", page: "#/cart", steps: [{ fill: "Name", with: "Coffee" }, { choose: "Size", with: "Large" }, { click: "Add" }, { press: "Enter" }], see: ["Coffee", "Rp 20.000"] };

describe("screens.json, the states of a page QA has to see", () => {
  test("a whole one is taken as written", () => {
    expect(read({ screens: [one] })).toEqual({ screens: [one], problems: [] });
  });

  test("small liberties an agent takes are read as meant: a bare list, a number, a path that starts with a slash, no page, no steps, no name or text", () => {
    const r = read([{ name: "  Total\n due ", page: "/shop/index.html#/pay", steps: [{ fill: "Price", with: 20000 }] , see: " Rp 20.000 " }, { name: "Empty", see: ["No item yet"] }, { steps: [{ click: "Add" }] }]);
    expect(r.problems).toEqual([]);
    expect(r.screens).toEqual([
      { name: "Total due", page: "shop/index.html#/pay", steps: [{ fill: "Price", with: "20000" }], see: ["Rp 20.000"] },
      { name: "Empty", steps: [], see: ["No item yet"] },
      { name: "Screen 3", steps: [{ click: "Add" }], see: [] },
    ]);
  });

  test("a screen that cannot be played is left out with its reason, and the others stay", () => {
    const bad = (x: object) => read({ screens: [{ ...one, ...x }, one] });
    const why = (x: object) => { const r = bad(x); expect(r.screens).toEqual([one]); return r.problems; };
    expect(why({ steps: [{ click: "Add" }, { wait: 3 }] })).toEqual(['Screen 1 "Two items" was left out: step 2 is none of fill, choose, click and press.']);
    expect(why({ steps: [{ fill: "Name" }] })).toEqual(['Screen 1 "Two items" was left out: step 1 does not say what to put in "Name" ("with").']);
    expect(why({ steps: [{ click: "Add", fill: "Name", with: "x" }] })).toEqual(['Screen 1 "Two items" was left out: step 1 says more than one thing to do.']);
    expect(why({ steps: [{ press: "F5" }] })[0]).toContain('step 1 presses "F5"');
    expect(bad({ page: "toko/café.html#/挨拶" }).problems).toEqual([]);
    expect(why({ page: "https://example.com/" })[0]).toContain("its page is not one of the project");
    expect(why({ page: "../other/index.html" })[0]).toContain("its page is not one of the project");
    expect(why({ steps: "click Add" })[0]).toContain("its steps are not a list");
    expect(why({ steps: Array.from({ length: SCREENS_MAX.steps + 1 }, () => ({ click: "Add" })) })[0]).toContain(`more than ${SCREENS_MAX.steps} steps`);
  });

  test("only the first screens up to the limit, said out loud", () => {
    const r = read({ screens: Array.from({ length: SCREENS_MAX.screens + 2 }, (_, n) => ({ ...one, name: `S${n}` })) });
    expect(r.screens.length).toBe(SCREENS_MAX.screens);
    expect(r.problems).toEqual([`Only the first ${SCREENS_MAX.screens} of ${SCREENS_MAX.screens + 2} screens were tried.`]);
  });

  test("a file that is no list of screens says so instead of failing the run", () => {
    expect(read("{ not json")).toEqual({ screens: [], problems: ["screens.json could not be read as JSON, so no screen was tried."] });
    expect(read({ pages: [] })).toEqual({ screens: [], problems: ['screens.json has no "screens" list, so no screen was tried.'] });
    expect(read({ screens: [null, 3] }).problems.length).toBe(2);
    expect(read({ screens: [] })).toEqual({ screens: [], problems: [] });
  });
});
