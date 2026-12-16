import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ApprovalProgress } from "./approval-progress";

/** "1 of 2": who decided (names passed in, no lookup inside) and the open places left. */
describe("ApprovalProgress", () => {
  it("lists who decided with their note, then one open place per approval still needed", () => {
    const out = renderToStaticMarkup(h(ApprovalProgress, { needed: 2, text: "1 of 2 approvals", openLabel: "Waiting for an Approver",
      decided: [{ name: "Dimas Prakoso", seed: "dimas.prakoso", note: "Approved at 10:42" }] }));
    expect(out).toMatch(/<ul aria-label="1 of 2 approvals"/);
    expect(out).toContain(">1 of 2 approvals</p>");
    expect(out).toContain("Dimas Prakoso");
    expect(out).toContain("Approved at 10:42");
    expect(out.match(/data-slot="approval-open"/g)).toHaveLength(1);
    expect(out).toContain("Waiting for an Approver");
  });

  it("no open place once enough people decided; extra deciders are still listed", () => {
    const out = renderToStaticMarkup(h(ApprovalProgress, { needed: 1, text: "2 of 1", openLabel: "x",
      decided: [{ name: "Ana Kusuma" }, { name: "Eko Wibowo" }] }));
    expect(out).not.toContain('data-slot="approval-open"');
    expect(out.match(/data-slot="approval-decided"/g)).toHaveLength(2);
  });
});
