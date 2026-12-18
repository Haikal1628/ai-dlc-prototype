import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import { HelpBody } from "./help-panel";
import { html as render } from "./render.test-util";

const html = (props: Partial<Parameters<typeof HelpBody>[0]>, lang: "en" | "id" = "en") =>
  render(h(HelpBody, { page: "decision", role: "Member", ...props }), lang);

describe("HelpBody (Help v2)", () => {
  it("one search, three tabs with Questions first, the open page's questions then Often asked", () => {
    const en = html({});
    expect(en).toContain("What do you need help with?");
    for (const w of ["Questions", "How it works", "Words", "On this page: a decision", "What am I deciding here?", "Often asked", "Who can decide what?"]) expect(en).toContain(w);
    expect(en.indexOf("What am I deciding here?")).toBeLessThan(en.indexOf("Often asked"));
    expect(html({}, "id")).toContain("Butuh bantuan soal apa?");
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
