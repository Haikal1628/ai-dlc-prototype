// @vitest-environment happy-dom
import type { MouseEvent } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { openRow } from "./audit-table";

vi.mock("@/components/saved-views-menu", () => ({ SavedViewsMenu: () => null }));
vi.mock("@/components/shell/page-header", () => ({ PageHeader: () => null }));

const opened: string[] = [];
beforeEach(() => {
  opened.length = 0;
  document.body.innerHTML = `<table><thead><tr><th id="head">When</th></tr></thead><tbody>
    <tr data-key="a"><td id="a-cell"><span id="a-text">admin</span></td><td><a id="a-link" href="#">Open</a></td><td><button data-entry-open id="a-btn">View entry</button></td></tr>
    <tr data-key="b"><td id="b-cell">rina</td><td><button data-entry-open id="b-btn">View entry</button></td></tr>
  </tbody></table>`;
  for (const k of ["a", "b"]) document.getElementById(`${k}-btn`)!.addEventListener("click", () => opened.push(k));
});
const press = (id: string) => openRow({ target: document.getElementById(id) } as unknown as MouseEvent<HTMLElement>);

describe("a press on an audit row (Q38)", () => {
  it("opens that row's entry, from a cell or the text in it", () => {
    press("b-cell");
    press("a-text");
    expect(opened).toEqual(["b", "a"]);
  });
  it("leaves a link, the row's own button and the header alone", () => {
    press("a-link");
    press("a-btn"); // the button's own click already opened it: once, not twice
    press("head");
    expect(opened).toEqual([]);
  });
  it("opens nothing when the press ended a text selection", () => {
    const range = document.createRange();
    range.selectNodeContents(document.getElementById("a-text")!);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    press("a-cell");
    window.getSelection()!.removeAllRanges();
    expect(opened).toEqual([]);
  });
});
