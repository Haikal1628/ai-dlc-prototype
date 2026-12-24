import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChartFrame, ChartViewToggle } from "./chart-frame";

// The Chart / Table toggle may sit in the card head (design's check of Spending per day at 1440): a frame whose view
// the page holds draws no toggle row of its own, and shows the table when the page says so.
const table = { columns: ["Day", "Spent"], rows: [["1 Dec", "$1.00"]] };
const frame = (props: object) => renderToStaticMarkup(h(ChartFrame, { label: "Spent per day", table, ...props, children: h("svg") }));

describe("ChartFrame with the view held by the page", () => {
  it("keeps its own toggle when the page holds nothing", () => {
    expect(frame({})).toContain('role="radiogroup"');
  });
  it("draws no toggle row of its own; the page's view decides chart or table", () => {
    expect(frame({ view: "chart", onViewChange: () => undefined })).not.toContain('role="radiogroup"');
    expect(frame({ view: "table", onViewChange: () => undefined })).toContain("<table");
  });
  it("ChartViewToggle is the same two choices, for a card head", () => {
    const out = renderToStaticMarkup(h(ChartViewToggle, { label: "Spent per day", value: "chart", onChange: () => undefined }));
    expect(out).toContain('role="radiogroup"');
    expect(out).toMatch(/Chart[\s\S]*Table/);
  });
});
