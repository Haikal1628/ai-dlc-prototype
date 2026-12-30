import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const CSS = readFileSync(path.resolve(import.meta.dirname, "./tokens.css"), "utf8").replace(/\r\n/g, "\n");

describe("task text and opt-in density", () => {
  const base = readFileSync(path.resolve(import.meta.dirname, "./base.css"), "utf8").replace(/\r\n/g, "\n");
  it("caption and section labels have a 12/16 floor; body remains 14/20", () => {
    expect(base).toMatch(/--text-caption: 12px;\s*--text-caption--line-height: 16px/);
    expect(base).toMatch(/@utility eyebrow \{[^}]*font-size: var\(--text-caption\); line-height: var\(--text-caption--line-height\)/);
    expect(base).toMatch(/--text-body: 14px;\s*--text-body--line-height: 20px/);
  });
  it.each(["ds/field", "ds/filter-input", "ds/password-checks", "ds/blocked-button", "ui/textarea", "ui/password-input"])("%s uses the shared caption for hints and counters", file => {
    const source = readFileSync(path.resolve(import.meta.dirname, `../${file}.tsx`), "utf8");
    expect(source).toContain("text-caption");
    expect(source).not.toMatch(/text-\[|fontSize|font-size/);
  });
  function smallType(source: string): boolean {
    for (const [, property, value] of source.matchAll(/\b(font-size|fontSize|font)\s*[:=]\s*([^;}\n]+)/g)) {
      // In a shorthand the first dimension is the font size, not the weight or line height.
      const size = value!.match(/(?:^|[\s"'{])(\d*\.?\d+)(px|rem|em)(?=[\s/"'},;]|$)/)
        ?? (property !== "font" ? value!.match(/^[\s"'{]*(\d*\.?\d+)(?=[\s"'},;]|$)/) : null);
      if (!size) continue;
      // rem uses the 16 px root. An em shrink can go below the 12 px caption parent: use a role instead.
      const floor = size[2] === "rem" ? 0.75 : size[2] === "em" ? 1 : 12;
      if (Number(size[1]) < floor) return true;
    }
    return false;
  }
  it("11 px remains only on redundant plot annotations outside the vendored examples", () => {
    const roots = [path.resolve(import.meta.dirname, ".."), path.resolve(import.meta.dirname, "../../../../apps/web/src")];
    const small = roots.flatMap(root => readdirSync(root, { recursive: true }).map(file => String(file).replaceAll(path.sep, "/"))
      .filter(file => /\.(tsx?|css)$/.test(file) && !file.includes(".test.") && !file.startsWith("affect/"))
      .filter(file => smallType(readFileSync(path.join(root, file), "utf8"))));
    expect(small.map(file => file.replaceAll(path.sep, "/")).sort()).toEqual(["charts/chart-theme.ts", "charts/time-series-chart.tsx"]);
  });
  it("small-type checker catches px, rem, em and font shorthand without mistaking weight or line height", () => {
    for (const sample of ['fontSize: 11', 'fontSize="10"', 'font-size: 11.5px;', 'font-size: .6875rem;', 'fontSize: ".6875em"', 'font-size: .85em;', 'font: italic 500 11px/16px sans-serif;', 'font: 500 .6875rem/1rem sans-serif;', 'font: "italic .6875em / 1.5 sans-serif"']) expect(smallType(sample), sample).toBe(true);
    for (const sample of ['font-size: 12px;', 'fontSize: ".75rem"', 'font-size: 1em;', 'font: 500 12px/11px sans-serif;', 'font: ".75rem/1rem sans-serif"']) expect(smallType(sample), sample).toBe(false);
  });
  it("comfortable keeps 44/52 rows and 6 px padding; compact fits 36/44 with 3 px padding", () => {
    expect([decls(":root")["row-h"], decls(":root")["row-h-identity"], decls(":root")["table-cell-py"]]).toEqual(["44px", "52px", "6px"]);
    expect(CSS).toContain(':root[data-density="compact"] { --row-h: 36px; --row-h-identity: 44px; --table-cell-py: 3px; }');
    expect(CSS).toContain('@media (pointer: coarse) { :root[data-density="compact"] { --row-h: var(--touch-min); } }');
    expect(readFileSync(path.resolve(import.meta.dirname, "../ui/table.tsx"), "utf8")).toContain("py-(--table-cell-py)");
  });
});

/** `--name: value` pairs of the first `selector { ... }` block. */
function decls(selector: string): Record<string, string> {
  const start = CSS.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`block ${selector} missing`);
  const body = CSS.slice(start, CSS.indexOf("\n}", start)).replace(/\/\*[\s\S]*?\*\//g, "");
  return Object.fromEntries([...body.matchAll(/--([a-z0-9-]+):\s*([^;]+);/gi)].map((m) => [m[1]!, m[2]!.trim()]));
}

/** Theme = :root, overridden by .dark for the dark theme; `var(--x)` aliases resolve to their hex. */
function theme(dark: boolean): Record<string, string> {
  const raw = { ...decls(":root"), ...(dark ? decls(".dark") : {}) };
  const resolve = (v: string, depth = 0): string => {
    const m = /^var\(--([a-z0-9-]+)\)$/.exec(v);
    if (!m || depth > 5) return v.toLowerCase();
    return resolve(raw[m[1]!] ?? v, depth + 1);
  };
  return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, resolve(v)]));
}

function lum(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
export function contrast(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** HSL hue (degrees) and saturation of a hex colour. */
function hueSat(hex: string): [number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (!d) return [0, 0];
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d / (1 - Math.abs(max + min - 1))];
}

// canvas: decision 33 content area; status and category text sit on it as on card and the tray (table head)
const SURFACES = ["bg", "sheet", "canvas", "tray", "card", "inset", "raised", "row-selected", "primary-soft"];
// create-ink / edit-ink: the action intents by verb (owner 24 Nov: Create green, Edit blue, Remove red)
const INKS = ["fg", "fg-2", "fg-3", "primary", "primary-ink", "healthy-ink", "degraded-ink", "down-ink", "stopped-ink", "unknown-ink", "progress-ink", "create-ink", "edit-ink"];
const STATES = ["healthy", "degraded", "down", "stopped", "unknown", "progress"];
const TEXT: [string, string][] = [
  ...INKS.flatMap((ink) => SURFACES.map((s) => [ink, s] as [string, string])),
  ...STATES.map((s) => [`${s}-ink`, `${s}-soft`] as [string, string]),
  // SqlEditor's syntax colours on the field (card) and a disabled field (inset)
  ...["keyword", "string", "number", "comment", "param"].flatMap((k) => [[`code-${k}`, "card"], [`code-${k}`, "inset"]] as [string, string][]),
  ...STATES.map((s) => ["fg", `${s}-soft`] as [string, string]),
  ["primary-foreground", "primary"], ["primary-foreground", "primary-hover"], ["action-fg", "action"], ["action-fg", "action-hover"], ["on-crit", "down-ink"],
  // Primary button label on both stops of its gradient, at rest and on hover; Danger button label on its hover fill.
  ["action-fg", "action-top"], ["action-fg", "action-bottom"], ["action-fg", "action-hover-top"], ["action-fg", "action-hover-bottom"], ["down-ink", "down-soft-hover"],
  // Active segment / tab thumb: only fg (label) and fg-2 (count pill) sit on it — fg-3 is 4.28:1 in dark, so
  // ds/segmented.tsx never uses fg-3 inside the active segment.
  ["fg", "seg-active"], ["fg-2", "seg-active"],
  ["tip-fg", "tip"], ["tip-2", "tip"],
  // the Create, Edit and Remove intent buttons: ink on their soft fill at rest and on hover
  ["create-ink", "create-soft"], ["create-ink", "create-soft-hover"], ["create-solid-fg", "create-solid"], ["create-solid-fg", "create-solid-hover"], ["edit-ink", "edit-soft"], ["edit-ink", "edit-soft-hover"],
  ["down-ink", "down-soft"], ["down-ink", "down-soft-hover"],
  // See the work's diff lines (PRD 0.59): the code text and the +/- mark on an added or removed line
  ["fg", "diff-add"], ["fg", "diff-del"], ["diff-add-ink", "diff-add"], ["diff-del-ink", "diff-del"], ["fg-3", "diff-add"], ["fg-3", "diff-del"],
];
const MARKS: [string, string][] = [
  ...["healthy-mark", "degraded-mark", "down-mark", "progress-mark"].flatMap((m) => [[m, "card"], [m, "sheet"]] as [string, string][]),
  ...[1, 2, 3, 4, 5, 6].map((i) => [`chart-${i}`, "card"] as [string, string]),
  ["primary", "card"],
  // Focus ring (2 px outline) against the surfaces it sits on.
  ["ring", "bg"], ["ring", "sheet"], ["ring", "card"],
  // StatusChip draws Stopped and Unknown shapes in stopped-mark (unknown-mark is decorative only, < 3:1).
  ["stopped-mark", "card"], ["stopped-mark", "sheet"],
  // decision 33: a status is its shape + ink text with no fill, so the shape sits on the canvas too
  ...["healthy-mark", "degraded-mark", "down-mark", "stopped-mark", "progress-mark"].map((m) => [m, "canvas"] as [string, string]),
  // a Panel header (status legend, icons) sits on the tray
  ...["healthy-mark", "degraded-mark", "down-mark", "stopped-mark", "progress-mark"].map((m) => [m, "tray"] as [string, string]),
  // StatusGlyph: the icon in its status's mark on that status's soft square (unknown draws stopped-mark)
  ...["healthy", "degraded", "down", "stopped", "progress"].map((s) => [`${s}-mark`, `${s}-soft`] as [string, string]), ["stopped-mark", "unknown-soft"],
];

/** Spec §3.3: slot order is fixed (hue follows the entity, never the rank). */
const PALETTE = {
  light: ["#1a7cf0", "#e8690c", "#0f9e86", "#8a3ff0", "#b88700", "#d6428e"],
  dark: ["#3a8ff5", "#d9692a", "#1a9c86", "#9b6bf0", "#b8890f", "#d65592"],
};
const SEQ = {
  light: ["#ebf4ff", "#cfe3fd", "#a6cbfa", "#74adf5", "#3f8cef", "#1a7cf0", "#0f5fc2", "#0a4590"],
  dark: ["#162236", "#1b3254", "#214577", "#2a5c9e", "#3a78cc", "#5aa6ff", "#8cc1ff", "#bfdcff"],
};

describe.each([["light", false], ["dark", true]] as const)("tokens (%s)", (name, dark) => {
  const t = theme(dark);
  it.each(TEXT)("text %s on %s ≥ 4.5:1", (a, b) => {
    expect(t[a], a).toMatch(/^#[0-9a-f]{6}$/); expect(t[b], b).toMatch(/^#[0-9a-f]{6}$/);
    expect(contrast(t[a]!, t[b]!)).toBeGreaterThanOrEqual(4.5);
  });
  it.each(MARKS)("mark %s on %s ≥ 3:1", (a, b) => {
    expect(contrast(t[a]!, t[b]!)).toBeGreaterThanOrEqual(3);
  });
  // Separation (owner, 22 Nov: "separasinya terlalu mute, jadi nyaru semua"): hairlines and surface steps must read.
  it("separation: a line on card and sheet ≥ 1.3:1, a strong line ≥ 1.5:1, the page behind a card ≥ 1.1:1", () => {
    for (const s of ["card", "sheet"]) {
      expect(contrast(t.line!, t[s]!), `line on ${s}`).toBeGreaterThanOrEqual(1.3);
      expect(contrast(t["line-strong"]!, t[s]!), `line-strong on ${s}`).toBeGreaterThanOrEqual(1.5);
    }
    expect(contrast(t.bg!, t.card!), "bg behind card").toBeGreaterThanOrEqual(1.1);
  });
  it("categorical palette: six slots in the fixed order", () => {
    expect([1, 2, 3, 4, 5, 6].map((i) => t[`chart-${i}`])).toEqual(PALETTE[name]);
  });
  it("sequential ramp: eight steps, slot-1 blue, light → dark", () => {
    const seq = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => t[`chart-seq-${i}`]);
    expect(seq).toEqual(SEQ[name]);
    const l = seq.map((h) => lum(h!));
    // Magnitude reads as contrast against the card: monotonic in the theme's direction.
    for (let i = 1; i < l.length; i++) expect(dark ? l[i]! > l[i - 1]! : l[i]! < l[i - 1]!).toBe(true);
  });
  it("brand (New Order): near-black (light) / near-white (dark) ink, indigo accent; the accent nowhere else; primary stays navy in light", () => {
    expect(t["brand-ink"]).toBe(dark ? "#f4f5f7" : "#16181d");
    expect(t["brand-accent"]).toBe(dark ? "#8b80ff" : "#5b4cf0");
    expect(t["brand-sun"]).toBeUndefined();
    // The sign-in story panel is dark in both themes, so its accent is the dark-surface accent in both (story-accent).
    expect(Object.keys(t).filter((k) => t[k] === t["brand-accent"])).toEqual(dark ? ["brand-accent", "story-accent"] : ["brand-accent"]);
    if (!dark) expect([t.primary, t["primary-ink"], t["primary-soft"]]).toEqual(["#0d1530", "#0d1530", "#eff2fa"]);
  });
  it("logo: the artwork's own colours in both themes; only the lettering turns white in dark", () => {
    expect(["yellow", "orange", "flame", "silver", "grey"].map((k) => t[`logo-${k}`])).toEqual(["#ffca08", "#fa9d1c", "#f37022", "#9e9fa3", "#636466"]);
    expect(t["logo-ink"]).toBe(dark ? "#ffffff" : "#636466");
  });
  it("headings: Poppins (owner's ruling 2026-12-17); body, brand and eyebrow Plus Jakarta Sans (decision 32); no Inter left", () => {
    const base = readFileSync(path.resolve(import.meta.dirname, "./base.css"), "utf8").replace(/\r\n/g, "\n");
    expect(base).toMatch(/--font-heading: var\(--font-poppins\), var\(--font-jakarta\),/);
    expect(base).toMatch(/--font-sans: var\(--font-jakarta\),/);
    expect(base).toMatch(/--font-brand: var\(--font-jakarta\),/);
    expect(base).not.toMatch(/\binter\b/i);
  });
  it("sign-in story panel (PRD 12.4 Halaman masuk): a dark flat panel in both themes; its text 4.5:1, its stage outlines and track 3:1 to the panel", () => {
    expect(t.story).toBe(dark ? "#1a1b24" : "#12131a");
    for (const k of ["story-fg", "story-fg-2", "story-accent"]) expect(contrast(t[k]!, t.story!), k).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t["story-mute"]!, t.story!)).toBeGreaterThanOrEqual(3);
    expect(t["story-accent"]).toBe("#8b80ff");
  });
  it("See the work code panel (PRD 0.68): one dark panel in both themes, the dark theme's card grey (PRD 1.40); its text and inks 4.5:1 on the panel and on the diff bands", () => {
    expect(t["code-panel"]).toBe("#1f1f23");
    if (dark) expect(t["code-panel"]).toBe(t.card);
    const inks = ["code-ink", "code-mute", "code-pink", "code-mint", "code-cyan", "code-red", "code-gold", "code-orange", "code-del-ink"];
    for (const s of ["code-panel", "code-surface"]) for (const k of inks) expect(contrast(t[k]!, t[s]!), `${k} on ${s}`).toBeGreaterThanOrEqual(4.5);
    // An added line keeps its syntax colours on the green band; a removed line is plain del-ink with the red − mark.
    for (const k of ["code-ink", "code-mute", "code-pink", "code-mint", "code-cyan", "code-gold", "code-orange"]) expect(contrast(t[k]!, t["code-add"]!), `${k} on code-add`).toBeGreaterThanOrEqual(4.5);
    for (const k of ["code-del-ink", "code-red", "code-mute"]) expect(contrast(t[k]!, t["code-del"]!), `${k} on code-del`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t["code-sep"]!, t["code-panel"]!), "hairline on the panel").toBeGreaterThanOrEqual(1.2);
  });
  it("role fills (PRD 0.66, design review of afea9b3): eight hues, the same in both themes, a white icon 3:1 on each; QA reads apart from Security", () => {
    const roles = ["role-ba", "role-sa", "role-arch", "role-ux", "role-ta", "role-se", "role-sec", "role-qa"];
    expect([t["role-ba"], t["role-arch"], t["role-qa"], t["role-on"]]).toEqual(["#c27a0e", "#2f6fd6", "#c4521a", "#ffffff"]);
    for (const k of roles) expect(contrast(t["role-on"]!, t[k]!), `icon on ${k}`).toBeGreaterThanOrEqual(3);
    expect(new Set(roles.map((k) => t[k])).size).toBe(8);
    for (const k of [...roles, "role-on"]) expect(decls(".dark")[k], `${k} is not redefined in dark`).toBeUndefined();
    const [qa] = hueSat(t["role-qa"]!), [sec] = hueSat(t["role-sec"]!);
    expect(Math.abs(qa - sec), "QA orange vs Security brown, hue apart").toBeGreaterThanOrEqual(5);
  });
  it("the page's colour reads on a disc that gets lighter in the dark: letters 4.5:1 on cat-slate, an icon 3:1 on a decision's mark and the system's grey", () => {
    expect(contrast(t["bg"]!, t["cat-slate"]!), "letters on cat-slate").toBeGreaterThanOrEqual(4.5);
    for (const k of ["healthy-mark", "degraded-mark", "stopped-mark", "fg-3"]) expect(contrast(t["bg"]!, t[k]!), `icon on ${k}`).toBeGreaterThanOrEqual(3);
  });
  it("the accent is the brand's own: no status token of its hue within 1.3:1 of --brand-accent, but the known neighbour progress", () => {
    // Hue-scoped: luminance contrast alone ignores hue, and status inks of another hue at the accent's lightness are no clash.
    // Known neighbour: progress (the edit blue) sits near the indigo accent in light. That holds because the brand accent
    // never carries a status meaning and never sits inside a status chip (design-system.md, brand tokens): it marks the
    // logo, counts (nav badge, bell), the Simulation/Live mode dot, Home's "since your last visit" line and the sign-in
    // headline, none of them a status. Any other status token that drifts this close still fails.
    const KNOWN_NEIGHBOURS = new Set(["progress-mark", "progress-ink"]);
    const [sunHue] = hueSat(t["brand-accent"]!);
    const near = Object.keys(t).filter((k) => /^(healthy|degraded|down|stopped|unknown|progress)-(mark|ink|soft)$/.test(k)).filter((k) => {
      const [h, sat] = hueSat(t[k]!);
      return !KNOWN_NEIGHBOURS.has(k) && sat > 0.3 && Math.abs(h - sunHue) <= 30 && contrast(t[k]!, t["brand-accent"]!) < 1.3;
    });
    expect(near).toEqual([]);
  });
  it("category hues (review 24 Nov): six, none a status hue; the dot 3:1 on card, text 4.5:1 on its 10 % tint", () => {
    const CATS = ["indigo", "violet", "pink", "teal", "brown", "slate"].map((c) => `cat-${c}`);
    const mix = (a: string, b: string, share: number) => `#${[1, 3, 5].map((i) =>
      Math.round(parseInt(a.slice(i, i + 2), 16) * share + parseInt(b.slice(i, i + 2), 16) * (1 - share)).toString(16).padStart(2, "0")).join("")}`;
    const gap = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
    for (const c of CATS) {
      expect(t[c], c).toMatch(/^#[0-9a-f]{6}$/);
      expect(contrast(t[c]!, t.card!), `${c} on card`).toBeGreaterThanOrEqual(3);
      expect(contrast(t.fg!, mix(t[c]!, t.card!, 0.1)), `fg on ${c} tint`).toBeGreaterThanOrEqual(4.5);
      const [h, sat] = hueSat(t[c]!);
      // a saturated hue stays clear of the status marks (green, amber, red, the in-progress blue) by 20°
      if (sat > 0.25) for (const st of ["healthy", "degraded", "down", "progress"]) expect(gap(h, hueSat(t[`${st}-mark`]!)[0]), `${c} vs ${st}`).toBeGreaterThanOrEqual(20);
    }
    expect(new Set(CATS.map((c) => t[c])).size).toBe(CATS.length);
  });
  it("action intents by verb (owner 24 Nov): create ink green, edit ink blue, remove (down) ink red; In progress is the Edit blue", () => {
    const hue = (k: string) => hueSat(t[k]!)[0];
    expect(hue("create-ink")).toBeGreaterThan(90); expect(hue("create-ink")).toBeLessThan(170);
    expect(hue("edit-ink")).toBeGreaterThan(200); expect(hue("edit-ink")).toBeLessThan(240);
    expect(hue("down-ink") > 340 || hue("down-ink") < 15).toBe(true);
    expect([t["progress-ink"], t["progress-soft"]]).toEqual([t["edit-ink"], t["edit-soft"]]);
  });
  it("surfaces step: bg ≠ sheet ≠ tray, card distinct from tray", () => {
    expect(new Set([t.bg, t.sheet, t.tray]).size).toBe(3);
    expect(t.card).not.toBe(t.tray);
  });
  // Decision 33: the shell (sidebar, top bar) on the sheet, the content on a soft blue-grey canvas, cards on it.
  it("canvas (decision 33): the content area under the cards, soft blue-grey in light; a card reads on it ≥ 1.1:1 and it reads against the shell's sheet", () => {
    if (!dark) expect(t.canvas).toBe("#eef1f8");
    expect(contrast(t.canvas!, t.card!), "card on canvas").toBeGreaterThanOrEqual(1.1);
    expect(contrast(t.canvas!, t.sheet!), "canvas against the sheet").toBeGreaterThanOrEqual(1.05);
  });
});

describe("invalid field fill (base.css: --invalid-wash of Down over the card)", () => {
  /** sRGB mix, the way `color-mix(in srgb, a p%, b)` computes it. */
  const mix = (a: string, b: string, share: number) => `#${[1, 3, 5].map((i) =>
    Math.round(parseInt(a.slice(i, i + 2), 16) * share + parseInt(b.slice(i, i + 2), 16) * (1 - share)).toString(16).padStart(2, "0")).join("")}`;
  for (const dark of [false, true]) {
    it(`${dark ? "dark" : "light"}: a tint, on which text and placeholder stay at 4.5:1`, () => {
      const t = theme(dark);
      const share = Number(t["invalid-wash"]!.replace("%", "")) / 100;
      expect(share).toBeGreaterThan(0);
      const fill = mix(t["down-mark"]!, t.card!, share);
      expect(fill).not.toBe(t.card);
      expect(contrast(t.fg!, fill)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t["fg-3"]!, fill)).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe("token aliases", () => {
  it("shadcn names used by vendored ui/ map onto v3 tokens", () => {
    const r = decls(":root");
    expect(r).toMatchObject({
      muted: "var(--tray)", accent: "var(--tray)", popover: "var(--raised)",
    });
  });
  it("affectUI names map onto app tokens, and each mapped name is one a vendored item reads", () => {
    const dir = path.resolve(import.meta.dirname, "../affect");
    const vendored = readdirSync(dir).filter((f) => f.endsWith(".tsx")).map((f) => readFileSync(path.join(dir, f), "utf8")).join("\n");
    const aui = Object.entries(decls(":root")).filter(([name]) => name.startsWith("aui-"));
    expect(aui.length).toBeGreaterThan(0);
    for (const [name, value] of aui) {
      expect(value, name).toMatch(/^var\(--[a-z0-9-]+\)$/);
      expect(vendored, name).toContain(`var(--${name},`);
    }
  });
  it("dark overrides only raw values, never the aliases", () => {
    const d = decls(".dark");
    expect(Object.values(d).filter((v) => v.startsWith("var("))).toEqual([]);
  });
});

describe("scroll-quiet (inner scroll areas)", () => {
  const BASE = readFileSync(path.resolve(import.meta.dirname, "./base.css"), "utf8").replace(/\r\n/g, "\n");
  const rule = BASE.slice(BASE.indexOf("@utility scroll-quiet"), BASE.indexOf("@utility scroll-none"));
  it("a 6 px thumb without arrow buttons, hidden until the area is hovered or focused", () => {
    expect(rule).toMatch(/::-webkit-scrollbar \{ width: 6px; height: 6px; \}/);
    expect(rule).toMatch(/::-webkit-scrollbar-button \{ display: none;/);
    expect(rule).toMatch(/::-webkit-scrollbar-thumb \{ border-radius: 9999px; background-color: transparent; \}/);
    expect(rule).toMatch(/&:hover::-webkit-scrollbar-thumb, &:focus-within::-webkit-scrollbar-thumb \{ background-color: var\(--line-strong\); \}/);
  });
  it("nothing outside it sets scrollbar-color (inherited, it would switch Chromium's ::-webkit-scrollbar off)", () => {
    expect(BASE.replace(rule, "").replace(/\/\*[\s\S]*?\*\//g, "")).not.toMatch(/scrollbar-color/);
  });
});

describe("affectUI look on the shared components (design-system.md §3.7)", () => {
  const BASE = readFileSync(path.resolve(import.meta.dirname, "./base.css"), "utf8").replace(/\r\n/g, "\n");
  it("radius scale: md 10, lg 16, xl 20; xs, sm, tick, ctl, full unchanged; xl − tray padding = lg", () => {
    const px = (name: string) => Number(new RegExp(`--radius-${name}: (\\d+)px;`).exec(BASE)?.[1]);
    expect(["xs", "sm", "md", "tick", "ctl", "lg", "xl", "full"].map(px)).toEqual([4, 6, 10, 2, 10, 16, 20, 9999]);
    // decision 33: the canvas's rounded top-left corner, where it meets the sidebar and the top bar
    expect(px("canvas")).toBe(28);
    expect(px("xl") - Number(/--spacing-tray: (\d+)px;/.exec(BASE)?.[1])).toBe(px("lg"));
  });
  it("spacing scale (audit 2 A1-A5, golden rhythm 2026-11-28): card 16, panels 21 apart, list items 13, expanded row 12 / 16 / 16, dialog end 16; base.css spacing = tokens.css gap", () => {
    const gap = decls(":root");
    expect(["card", "section", "list", "expand-top", "expand", "dialog-end"].map((k) => gap[`gap-${k}`])).toEqual(["16px", "21px", "13px", "12px", "16px", "16px"]);
    for (const k of ["card", "section", "list", "expand-top", "expand", "dialog-end", "zone", "grid", "dense"]) {
      // The card's is its default: a roomy card sets --card-pad over it.
      expect(new RegExp(`--spacing-${k === "grid" ? "gutter" : k}: (?:var\\(--card-pad, )?(\\d+px)\\)?;`).exec(BASE)?.[1], k).toBe(gap[`gap-${k}`]);
    }
  });
  it("the page rhythm steps by the golden ratio (Fibonacci 8 · 13 · 21 · 34): dense → list and gutter → section → zone", () => {
    const gap = decls(":root");
    const n = (k: string) => Number.parseInt(gap[`gap-${k}`]!, 10);
    expect(["dense", "list", "grid", "section", "zone"].map(n)).toEqual([8, 13, 13, 21, 34]);
    for (const [a, b] of [["dense", "list"], ["list", "section"], ["section", "zone"]] as const) expect(Math.round(n(a) * 1.618), `${a} × φ`).toBe(n(b));
  });
  it("press scale 0.97", () => { expect(decls(":root")["press-scale"]).toBe("0.97"); });
  it("the primary button's gradient, edge and ring are tokens, keyed on the class and variant (a trigger's data-slot replaces the Button's)", () => {
    const at = BASE.indexOf('.bg-action[data-variant="default"] {');
    expect(at).toBeGreaterThan(0);
    const body = BASE.slice(at, BASE.indexOf("}", at));
    expect(body).toContain("linear-gradient(var(--button-top), var(--button-bottom)), linear-gradient(var(--action-ring), var(--action-ring))");
    expect(body).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(/i);
    expect(BASE).toContain('.bg-action[data-variant="default"]:hover { --button-top: var(--action-hover-top); --button-bottom: var(--action-hover-bottom); }');
  });
  it("the primary button draws nothing outside its box: the ring is its 1 px border, the lit edge inset shadows (a 32 px control draws 32 px, §5.2)", () => {
    const at = BASE.indexOf('.bg-action[data-variant="default"] {');
    const shadows = /box-shadow: ([^;]+);/.exec(BASE.slice(at, BASE.indexOf("}", at)))![1]!.split(", ");
    expect(shadows).toEqual(["inset 0 1px 0 var(--action-edge-top)", "inset 0 -1px 0 var(--action-edge-bottom)", "inset 0 0 0 1px var(--action-edge-mid)"]);
    expect(CSS).not.toContain("--shadow-action");
    expect(Object.keys(decls(".dark"))).toContain("action-ring");
  });
  it("no gradient on the primary button (decision 27): every stop and the lit edge are its flat colour, light and dark", () => {
    for (const dark of [false, true]) {
      const t = theme(dark);
      for (const k of ["action-top", "action-bottom", "action-edge-top", "action-edge-mid", "action-edge-bottom"]) expect(t[k], `${dark ? "dark" : "light"} ${k}`).toBe(t.action);
      for (const k of ["action-hover-top", "action-hover-bottom"]) expect(t[k], `${dark ? "dark" : "light"} ${k}`).toBe(t["action-hover"]);
    }
  });
  it("a palette other than Current rings its primary button in its own --action (the stops are flat everywhere)", () => {
    const rule = /:root\[data-palette\]:not\(\[data-palette="current"\]\) \{([^}]+)\}/.exec(CSS)?.[1] ?? "";
    expect(rule.trim()).toBe("--action-ring: var(--action);");
  });
  it("a disabled Danger button keeps a boundary: at 0.4 its soft fill alone is 1.05:1 on the card", () => {
    expect(BASE).toContain('.bg-down-soft[data-variant="destructive"]:disabled { border-color: var(--down-mark); }');
  });
  it("fields rest on --shadow-xs at zero specificity; the input inside an affix or number field has none", () => {
    expect(BASE).toContain(':where([data-slot="input"], [data-slot="select"], [data-slot="textarea"], [data-slot="input-affix"], [data-slot="number-input"]) { box-shadow: var(--shadow-xs); }');
    expect(BASE).toContain(':where([data-slot="input-affix"], [data-slot="number-input"]) > :where([data-slot="input"]) { box-shadow: none; }');
  });
  it("a button nested in a field sits one radius step under it", () => {
    expect(BASE).toContain('[data-slot="number-input"] > [data-slot="button"], [data-slot="input"] + [data-slot="button"][aria-pressed], [data-slot="date-picker"] > [data-slot="popover-trigger"] { border-radius: var(--radius-sm); }');
  });
  it("the segmented / default-tabs track keeps its 1 px box but draws no line", () => {
    expect(BASE).toContain(".rounded-ctl.bg-tray { border-color: transparent; }");
  });
});

const PALETTES_CSS = readFileSync(path.resolve(import.meta.dirname, "./palettes.css"), "utf8").replace(/\r\n/g, "\n");
describe("Figma palettes", () => {
  for (const match of PALETTES_CSS.matchAll(/(:root[^\{]+)\{([^}]+)\}/g)) {
    const selector = match[1]!, dark = selector.includes(".dark") && !selector.includes(":not");
    const overrides = Object.fromEntries([...match[2]!.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
    const t = { ...theme(dark), ...overrides };
    it(`${selector} keeps body text, action labels and field boundaries accessible`, () => {
      for (const ink of ["fg", "fg-2", "fg-3", "down-ink", "degraded-ink", "healthy-ink"]) for (const surface of ["card", "sheet", "tray"])
        expect(contrast(t[ink]!, t[surface]!), `${ink} on ${surface}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t["action-fg"]!, t.action!)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t["control-border"]!, t.card!)).toBeGreaterThanOrEqual(3);
    });
  }
});
