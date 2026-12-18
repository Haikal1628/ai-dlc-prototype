import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BRAND } from "@starterkit/shared/brand";
import { NewOrderMark, NewOrderWordmark } from ".";

/**
 * The New Order mark v2 (PRD 0.71, decision 33 item 7; mockup logo-v2, option B mono): a solid rounded tile in
 * --brand-ink with a bold N and the decision dot in its top right corner cut out, so the background shows through.
 * Monochrome: no accent colour. One image named BRAND.name; a mask id unique per drawing, since a page holds several.
 */
const TILE = '<rect data-brand-tile="" x="3" y="3" width="42" height="42" rx="13" fill="var(--brand-ink)"';
describe("New Order mark", () => {
  const out = renderToStaticMarkup(h(NewOrderMark, { className: "size-7" }));
  it("is one image named by BRAND, sized by className, on a 48 by 48 grid", () => {
    expect(out).toMatch(new RegExp(`^<svg [^>]*role="img"[^>]*aria-label="${BRAND.name}"`));
    expect(out).toContain('viewBox="0 0 48 48"');
    expect(out).toContain('class="size-7"');
  });
  it("is a tile in --brand-ink with the N and the decision dot cut out of it through a mask; no accent, no hex colour, no text", () => {
    expect(out).toContain(TILE);
    const id = /<mask id="([^"]+)"/.exec(out)?.[1];
    expect(id).toBeTruthy();
    expect(out).toContain(`mask="url(#${id})"`);
    expect(out).toMatch(/<mask [^>]*><rect width="48" height="48" fill="white"><\/rect><path d="M15 34 V14 L31 32" fill="none" stroke="black" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"><\/path><circle data-brand-hole="" cx="33" cy="15.5" r="4.6" fill="black"><\/circle><\/mask>/);
    expect(out).not.toMatch(/brand-accent|#[0-9a-f]{3,6}\b|<text/i);
  });
  it("two drawings on one page never share a mask id", () => {
    const two = renderToStaticMarkup(h("div", null, h(NewOrderMark), h(NewOrderMark)));
    const ids = [...two.matchAll(/<mask id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(2);
  });
  it("the small variant (16 and 20 px) cuts a thicker N and a bigger dot, so neither closes up", () => {
    const small = renderToStaticMarkup(h(NewOrderMark, { small: true }));
    expect(small).toContain('stroke-width="7"');
    expect(small).toContain('r="5.4"');
  });
});

describe("New Order wordmark", () => {
  const out = renderToStaticMarkup(h(NewOrderWordmark, { className: "h-6" }));
  it("is one image named by BRAND: the mark, then the name as outlined letters in --brand-ink, never text", () => {
    expect(out).toMatch(new RegExp(`^<svg [^>]*role="img"[^>]*aria-label="${BRAND.name}"`));
    expect(out).toContain('viewBox="0 0 200 48"');
    expect(out).toContain(TILE);
    expect(out).toMatch(/<path fill="var\(--brand-ink\)" d="M60/);
    expect(out).not.toMatch(/brand-accent|#[0-9a-f]{3,6}\b|<text/i);
  });
});
