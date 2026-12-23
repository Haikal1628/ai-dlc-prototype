import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import { Deciders } from "./deciders";
import { both, html } from "./render.test-util";

// Alvien, 23 Dec 2026: a decision the viewer can take named someone else ("why does Citra Lestari have to approve?").
// When the viewer is one of the people who can decide, the cell says You first; the others are only who else can.
describe("who decides", () => {
  it("the viewer can decide alone: You", () => {
    const out = html(h(Deciders, { you: true, others: [] }));
    expect(out).toContain(">You<");
    expect(out).not.toContain("Citra");
  });
  it("the viewer and others can: You and the count, the others named only as who else can", () => {
    const { en, id } = both(h(Deciders, { you: true, others: ["Citra Lestari", "Budi Santoso"] }));
    expect(en).toContain(">You and 2 more<");
    expect(en).toContain('title="Also: Citra Lestari, Budi Santoso"');
    expect(en).not.toMatch(/>Citra Lestari</);
    expect(id).toContain(">Anda dan 2 lainnya<");
  });
  it("the viewer can't: the people who can, as avatars", () => {
    const out = html(h(Deciders, { you: false, others: ["Citra Lestari"] }));
    expect(out).not.toContain(">You");
    expect(out).toContain("Citra Lestari");
  });
  it("nobody: nothing", () => {
    expect(html(h(Deciders, { you: false, others: [] }))).toBe("");
  });
});
