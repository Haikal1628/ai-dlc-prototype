import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import { HelpBody } from "./help-body";
import { html as render } from "./render.test-util";

const html = (props: Partial<Parameters<typeof HelpBody>[0]>, lang: "en" | "id" = "en") =>
  render(h(HelpBody, { page: "decision", role: "Member", ...props }), lang);

describe("HelpBody (Help v2)", () => {
  it("one search, three tabs with Questions first, the open page's questions then Often asked", () => {
    const en = html({});
    expect(en).toContain("What do you need help with?");
    for (const w of ["Questions", "Guides", "Words", "On this page: a decision", "What am I deciding here?", "Often asked", "Who can decide what?"]) expect(en).toContain(w);
    expect(en.indexOf("What am I deciding here?")).toBeLessThan(en.indexOf("Often asked"));
    expect(html({}, "id")).toContain("Butuh bantuan soal apa?");
  });
  it("names a button in bold, so the reader knows what to look for", () => {
    const out = html({ page: "security" }, "id");
    expect(out).toContain('<b class="font-semibold text-fg">Perbaiki yang dipilih</b>');
  });
  it("its foot names the ? key and the Admin", () => {
    const en = html({});
    expect(en).toContain("Press ? on any page to open Help");
    expect(en).toContain("Still stuck? Ask your Admin");
  });
  it("a page Help has no questions for starts at Often asked", () => {
    expect(html({ page: null })).not.toContain("On this page");
  });
});
