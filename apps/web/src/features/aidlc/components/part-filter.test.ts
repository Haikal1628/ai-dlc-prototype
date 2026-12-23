import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import { PartFilter } from "./part-filter";
import { both } from "./render.test-util";

const PARTS = [{ id: "p1", name: "People create tasks" }, { id: "p2", name: "Managers reports finished" }];
const none = () => {};

describe("Home's part filter (design, after id mapping): a DS menu button, not the browser's select", () => {
  it("a 36 px secondary button names the filter and the part chosen, in the viewer's language", () => {
    const { en, id } = both(h(PartFilter, { parts: PARTS, value: null, onChange: none }));
    expect(en).not.toContain("<select");
    expect(en).toMatch(/<button[^>]*data-slot="home-part"/);
    expect(en).toContain('aria-label="Part of the app: All parts"');
    expect(en).toContain("h-9");
    expect(id).toContain('aria-label="Bagian aplikasi: Semua bagian"');
    expect(both(h(PartFilter, { parts: PARTS, value: "p2", onChange: none })).en).toContain(">Managers reports finished<");
  });
});
