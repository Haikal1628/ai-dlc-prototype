// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { html, inApp } from "./render.test-util";
import { Translated } from "./translated";

/** Principle 11: a line worded from an English source offers that source, on request, marked as English. */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
afterEach(() => act(() => root?.unmount()));

describe("Translated", () => {
  it("a line with no original is only its text, no toggle", () => {
    const out = html(h(Translated, { words: { text: "CI failed (1/2)" } }), "id");
    expect(out).toContain("CI failed (1/2)");
    expect(out).not.toContain("<button");
  });
  it("a translated line offers its original, hidden until asked, then marked as English; asked again it hides", async () => {
    document.body.innerHTML = '<div id="root"></div>';
    root = createRoot(document.getElementById("root")!);
    await act(async () => root.render(inApp(h(Translated, { words: { text: "CI gagal (1/2)", original: "CI failed (1/2)" } }), "id")));
    const button = document.querySelector("button")!;
    expect(document.body.textContent).toContain("CI gagal (1/2)");
    expect(document.body.textContent).not.toContain("CI failed (1/2)");
    expect(button.textContent).toBe("Lihat teks asli");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    await act(async () => button.click());
    const original = document.querySelector('[lang="en"]')!;
    expect(original.textContent).toBe("CI failed (1/2)");
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(button.getAttribute("aria-controls")).toBe(original.id);
    expect(button.textContent).toBe("Sembunyikan teks asli");
    await act(async () => button.click());
    expect(document.querySelector('[lang="en"]')).toBeNull();
  });
  it("may start open (the parts preview shows both states)", () => {
    const out = html(h(Translated, { words: { text: "CI hijau", original: "CI green" }, defaultOpen: true }), "id");
    expect(out).toMatch(/aria-expanded="true"/);
    expect(out).toMatch(/<span[^>]*lang="en"[^>]*>CI green<\/span>/);
  });
});
