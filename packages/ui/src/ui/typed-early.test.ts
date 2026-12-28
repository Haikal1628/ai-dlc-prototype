// @vitest-environment happy-dom
import { act, createElement as h, useState, type ChangeEvent } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FilterLayout } from "../ds/filter-layout";
import { FILTER_SEARCH_DEBOUNCE } from "../lib/filter-selection";
import { Input } from "./input";
import { PasswordInput } from "./password-input";
import { Textarea } from "./textarea";

/** On a slow connection the page shows its fields before it can hear them: what was typed by then must count. */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
afterEach(async () => { await act(async () => root?.unmount()); root = null; document.body.innerHTML = ""; vi.useRealTimers(); });

type Field = HTMLInputElement | HTMLTextAreaElement;
let rerender = () => {};
/** The server's page, then `before` (the person types), then the browser takes the page over. */
async function open(node: () => ReturnType<typeof h>, before: (el: Field) => void) {
  function Page() { const [, set] = useState(0); rerender = () => set((n) => n + 1); return node(); }
  document.body.innerHTML = `<div id="root">${renderToString(h(Page))}</div>`;
  const el = document.querySelector<Field>("input, textarea")!;
  before(el);
  const wrong: unknown[] = [];
  await act(async () => { root = hydrateRoot(document.getElementById("root")!, h(Page), { onRecoverableError: (e) => wrong.push(e) }); });
  expect(wrong).toEqual([]);
  expect(document.querySelector("input, textarea")).toBe(el);
  return el;
}
const typed = (text: string) => (el: Field) => { el.value = text; };

describe("text typed before the page is ready", () => {
  for (const [name, field] of [["Input", Input], ["PasswordInput", PasswordInput], ["Textarea", Textarea]] as const) {
    it(`${name}: reaches the form once and stays in the field`, async () => {
      const heard = vi.fn();
      function Form() {
        const [v, setV] = useState("");
        return h(field as typeof Input, { value: v, onChange: (e: ChangeEvent<HTMLInputElement>) => { heard(e.target.value); setV(e.target.value); } });
      }
      const el = await open(() => h(Form), typed("citra"));
      expect(heard.mock.calls).toEqual([["citra"]]);
      await act(async () => rerender());
      expect(el.value).toBe("citra");
    });
  }
  it("a field that keeps its own text tells its form too", async () => {
    const heard = vi.fn();
    const el = await open(() => h(Input, { defaultValue: "", onChange: (e: ChangeEvent<HTMLInputElement>) => heard(e.target.value) }), typed("kasir"));
    expect(heard.mock.calls).toEqual([["kasir"]]);
    expect(el.value).toBe("kasir");
  });
  it("says nothing when nothing was typed, for any kind of field", async () => {
    for (const props of [{ value: "Rina" }, { value: "" }, { value: " two\nlines " }, { defaultValue: "x" }, { type: "color" }, { type: "date", value: "not a date" }, { type: "number", value: "7" }]) {
      const heard = vi.fn();
      await open(() => h(Input, { ...props, onChange: heard }), () => {});
      expect(heard, JSON.stringify(props)).not.toHaveBeenCalled();
      await act(async () => root?.unmount());
    }
  });
  it("keeps the caret where it was, and still gives the field to the caller's ref", async () => {
    const ref = { current: null as HTMLInputElement | null }, called = vi.fn();
    const el = await open(() => h(Input, { defaultValue: "", ref, onChange: () => {} }), (x) => { x.value = "citra"; x.focus(); x.setSelectionRange(2, 2); });
    expect(ref.current).toBe(el);
    expect([el.selectionStart, el.selectionEnd]).toEqual([2, 2]);
    await act(async () => root?.unmount());
    await open(() => h(Input, { defaultValue: "", ref: called, onChange: () => {} }), () => {});
    expect(called.mock.calls[0]![0]).toBeInstanceOf(HTMLInputElement);
  });
  it("a list's search field searches for it", async () => {
    vi.useFakeTimers();
    const apply = vi.fn(), values = { q: "" };
    const el = await open(() => h(FilterLayout<typeof values>, {
      values, defaults: values, fields: [{ key: "q", label: "Search" }], onApply: apply, search: { key: "q", label: "Search", placeholder: "Search" }, filters: () => null, children: () => h("p", null, "Results"),
    }), typed("citra"));
    await act(async () => vi.advanceTimersByTime(FILTER_SEARCH_DEBOUNCE));
    expect(apply.mock.calls).toEqual([[{ q: "citra" }, { history: "replace" }]]);
    expect(el.value).toBe("citra");
  });
});
