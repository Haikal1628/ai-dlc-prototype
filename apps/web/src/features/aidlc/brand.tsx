import { BRAND } from "@starterkit/shared/brand";

/**
 * The product name as text: the product has no logo yet, so the sidebar shows its name in the kit's brand font and the
 * rail shows its initials. A placeholder until a real logo exists (an SVG in components/brand, like the kit's own).
 */
const initials = BRAND.name.split(" ").map((w) => w[0]).join("");

export const NameMark = () => (
  <span role="img" aria-label={BRAND.name} className="grid size-8 place-items-center rounded-sm bg-action font-brand text-label font-semibold text-action-fg">{initials}</span>
);
export const NameWordmark = () => (
  <span className="font-brand text-title-3 font-semibold whitespace-nowrap text-fg">{BRAND.name}</span>
);
