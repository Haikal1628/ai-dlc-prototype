import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BRAND } from "@starterkit/shared/brand";
import { NewOrderMark, NewOrderWordmark } from ".";

/**
 * The New Order mark: an open hexagon (agents keep the work in order) with one side left open for the person's decision,
 * the accent dot. One image named BRAND.name, coloured only by the brand tokens.
 */
describe("New Order mark", () => {
  const out = renderToStaticMarkup(h(NewOrderMark, { className: "size-7" }));
  it("is one image named by BRAND, sized by className, on a 48 by 48 grid", () => {
    expect(out).toMatch(new RegExp(`^<svg [^>]*role="img"[^>]*aria-label="${BRAND.name}"`));
    expect(out).toContain('viewBox="0 0 48 48"');
    expect(out).toContain('class="size-7"');
  });
  it("the hexagon is one open stroke in --brand-ink, the dot a disc in --brand-accent; no hex colour, no text", () => {
    expect(out.match(/<path /g)).toHaveLength(1);
    expect(out).toContain('d="M38.72,19.24 L38.72,32.5 L24,41 L9.28,32.5 L9.28,15.5 L19.88,9.38"');
    expect(out).toMatch(/<path [^>]*fill="none"[^>]*stroke="var\(--brand-ink\)"[^>]*stroke-width="4.5"/);
    expect(out).toMatch(/stroke-linecap="round"[^>]*stroke-linejoin="round"/);
    expect(out).toMatch(/<circle [^>]*data-brand-accent=""[^>]*cx="31.36" cy="11.25" r="4.5" fill="var\(--brand-accent\)"/);
    expect(out).not.toMatch(/#[0-9a-f]{3,6}\b|<text/i);
  });
  it("the small variant (16 and 20 px) draws thicker, with a bigger dot, so the dot doesn't vanish", () => {
    const small = renderToStaticMarkup(h(NewOrderMark, { small: true }));
    expect(small).toContain('stroke-width="5.5"');
    expect(small).toContain('r="5.2"');
  });
});

describe("New Order wordmark", () => {
  const out = renderToStaticMarkup(h(NewOrderWordmark, { className: "h-6" }));
  it("is one image named by BRAND: the mark, then the name as outlined letters in --brand-ink, never text", () => {
    expect(out).toMatch(new RegExp(`^<svg [^>]*role="img"[^>]*aria-label="${BRAND.name}"`));
    expect(out).toContain('viewBox="0 0 200 48"');
    expect(out.match(/<path /g)).toHaveLength(2);
    expect(out).toMatch(/<path fill="var\(--brand-ink\)" d="M/);
    expect(out).toMatch(/<circle [^>]*data-brand-accent=""[^>]*fill="var\(--brand-accent\)"/);
    expect(out).not.toMatch(/#[0-9a-f]{3,6}\b|<text/i);
  });
});
