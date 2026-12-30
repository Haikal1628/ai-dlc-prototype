/**
 * The UI/UX Designer's rough sketch of the screens (PRD 12.11, Alvien 17 Dec 2026; pesanan C4 a): a black and white
 * wireframe the agent writes as `sketch.svg` in the run folder, shown in See the work as a picture (an `<img>`, where an
 * SVG never runs a script or loads anything). Checked here as well, for the engine and the web alike: plain shapes and
 * text only, nothing that points elsewhere, at most SKETCH_MAX characters.
 */
export const SKETCH_MAX = 24_000;

const OPEN = /^(?:<\?xml[^>]*\?>\s*)?<svg[\s>]/i;
/** Anything that could run, load or reach outside the picture: refused, the whole sketch with it. */
const REFUSED = [
  /<\s*\/?\s*(script|foreignObject|image|iframe|object|embed|use|a|style|link|meta|feImage|animate\w*|set)\b/i,
  /\son[a-z]+\s*=/i, /\b(href|src)\s*=/i, /url\s*\(/i, /<!(DOCTYPE|ENTITY)/i, /javascript:/i, /@import/i,
];

/** The sketch when it passes, trimmed; else null (See the work then shows no sketch). */
export function safeSketch(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (s.length === 0 || s.length > SKETCH_MAX || !OPEN.test(s) || !/<\/svg>$/i.test(s)) return null;
  // As a picture of its own an SVG draws only with its namespace on the root: without it, a broken image (review C4 a).
  if (!/^(?:<\?xml[^>]*\?>\s*)?<svg\b[^>]*\sxmlns\s*=\s*["']http:\/\/www\.w3\.org\/2000\/svg["']/i.test(s)) return null;
  return REFUSED.some((r) => r.test(s)) ? null : s;
}
