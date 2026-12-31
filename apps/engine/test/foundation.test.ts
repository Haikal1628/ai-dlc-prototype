import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { slopRules, SLOP_FILES } from "../src/antislop";
import { bringFonts, FONT_FILES } from "../src/foundation";
import { git } from "../src/git";
import { SYSTEM } from "../src/prompts";
import { PRODUCT_SYSTEM } from "../src/product-prompts";
import { Engine } from "../src/engine";
import { stubAgents } from "../src/stub";
import { freshProject, stopServers } from "./helpers";

/** The design foundation (PRD 19.2): what lies there, that it reaches the two roles, and that a font gets into a project with its license. */
setDefaultTimeout(300_000);
const HOME = path.resolve(import.meta.dir, "../vendor/foundation"), temps: string[] = [];
afterAll(async () => { for (const t of temps) rmSync(t, { recursive: true, force: true }); await stopServers(); }, 120_000);
/** Taken from the packages README.md names, each checked against npm's sha512 first. */
const PINNED: Record<string, string> = {
  "fonts/bricolage-grotesque.woff2": "d76a8e27a4f094d9323282fab39d9a7bd73f9e25cca8ea96e7aa06a142318c73",
  "fonts/bricolage-grotesque-OFL.txt": "4b5a7d8f37f5602621c8a8d7358a6a2e71317e6c231c661e15aef0275d3e07ba",
  "fonts/figtree.woff2": "85d7f36bea5381fb9d47b8bf214dcac04a358c7f8676cb186cf0ecbc4ca3968f",
  "fonts/figtree-OFL.txt": "140d37233e7f3ce7313798befa9600893bcceaf41a55fa0fa5ad52f7f657a268",
  "fonts/instrument-sans.woff2": "b9cbb9d1f8cd2a9e55ce9e6972a0841102f9a748b9954410583501402cb3758c",
  "fonts/instrument-sans-OFL.txt": "9e27a72ed30eb49a08678f6a5d6ed98ec7ba5368f541637ee0683ec9134ef966",
  "fonts/jetbrains-mono.woff2": "71994b58182d2fc513ba3b7b540a23e4c9b27f75012c14c330229ee7ad0f228a",
  "fonts/jetbrains-mono-OFL.txt": "b2fe5e8987594e9ffd1d2ca52a2f5d73eb8335243893c5d6254b5ad69269591d",
  "fonts/manrope.woff2": "8f0d4877beac82c6ff9ebc3ea7192e5e711aec7dd6dce36fb82f1461544c4a46",
  "fonts/manrope-OFL.txt": "58172e0c0fac2cda8a37b348164bb55e44b0e69051e557e92b1d3f6910141f7b",
  "fonts/newsreader.woff2": "d04b5b6a934494e5edf6cc6a4fcf32bb2bdd62d7fe9d0c798e09c0184fcb8f29",
  "fonts/newsreader-OFL.txt": "806bdd7d159dc2965b41a80078851b8a549b97103f0b64519849aa662b371297",
  "fonts/plus-jakarta-sans.woff2": "68fbdd53880175c21f9e0d84a294b7a95f7ef0c748237b067ab7f98db24fcd2c",
  "fonts/plus-jakarta-sans-OFL.txt": "995c7199cab65954f545996326755daee7b63cc6b42b06c13da1f9502ab08a99",
  "fonts/sora.woff2": "6a50c8635dbe67a957d38225be1afee51d46a366e0e9eb2fcf4e77499bc6c3ef",
  "fonts/sora-OFL.txt": "ba0b9729c9428ba79a0459ab8ec575791b51509dbec213e383d0316d37fec299",
  "icons/icons.txt": "b4bedecb6ed13c6f43aabeef4a54a5743def891a95b66c453d76a5a133dd235d",
  "icons/LICENSE": "b495047bd93a9b06913511076f504daba17d5bbeb3e0650f3bb53a4220329c57",
};
const temp = () => { const d = mkdtempSync(path.join(tmpdir(), "aidlc-foundation-")); temps.push(d); return d; };
const put = (dir: string, f: string, text: string) => { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); };
const css = (f: string) => `@font-face { font-family: "Heading"; src: url("${f}") format("woff2"); }`;

describe("what lies there", () => {
  test("every font and icon is the pinned one, each with a license and a line in README.md; nothing else", () => {
    for (const [f, sum] of Object.entries(PINNED)) {
      const b = readFileSync(path.join(HOME, f));
      expect(createHash("sha256").update(f.endsWith(".woff2") ? b : b.toString("utf8").replace(/\r\n/g, "\n")).digest("hex"), f).toBe(sum);
    }
    const all = readdirSync(HOME, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(HOME, path.join(e.parentPath, e.name)).replaceAll("\\", "/"));
    expect(all.sort()).toEqual([...Object.keys(PINNED), "README.md", "components/components.css", "components/components.html"].sort());
    const readme = readFileSync(path.join(HOME, "README.md"), "utf8"), guide = slopRules("foundation.md");
    for (const f of FONT_FILES) {
      expect(readFileSync(path.join(HOME, "fonts", f.replace(".woff2", "-OFL.txt")), "utf8"), f).toContain("SIL Open Font License, Version 1.1");
      expect(readme).toContain(`fonts/${f.replace(".woff2", "")}\``);
      expect(guide).toContain(`| ${f} |`);
    }
    expect([...guide.matchAll(/^\| ([\w-]+\.woff2) \|/gm)].map((m) => m[1]).sort()).toEqual([...FONT_FILES].sort());
  });
  test("each icon is one line that draws, and only draws", () => {
    const [head, ...icons] = slopRules("foundation-icons.txt").trim().split("\n");
    expect(head).toContain('<svg viewBox="0 0 24 24"');
    expect(icons.length).toBe(243);
    for (const l of icons) expect(l).toMatch(/^[a-z0-9-]+ \| [^|]* \| (?:<(?:path|circle|rect|line|polyline|polygon|ellipse)(?: [a-z0-9-]+="[^"<>]*")+\/>)+$/);
  });
  test("the parts keep text readable in light and dark, and use nothing from another site", () => {
    const sheet = slopRules("foundation-parts.css"), html = slopRules("foundation-parts.html");
    const t = Object.fromEntries([...sheet.matchAll(/--([a-z-]+): light-dark\((#\w{6}), (#\w{6})\)/g)].map((m) => [m[1]!, [m[2]!, m[3]!]]));
    const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
    const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };
    for (const [a, b, min] of [["ink", "page", 4.5], ["ink", "surface", 4.5], ["ink", "tint", 4.5], ["ink-soft", "page", 4.5], ["ink-soft", "surface", 4.5], ["ink-soft", "sunken", 4.5], ["edge", "surface", 3], ["edge", "page", 3], ["on-brand", "brand", 4.5],
      ["on-brand", "brand-strong", 4.5], ["brand-strong", "brand-soft", 4.5], ["brand", "page", 4.5], ["bad", "surface", 4.5], ["bad", "bad-soft", 4.5], ["on-bad", "bad", 4.5], ["warn", "warn-soft", 4.5]] as const)
      for (const i of [0, 1]) expect(ratio(t[a]![i]!, t[b]![i]!), `${a} on ${b}, ${i ? "dark" : "light"}`).toBeGreaterThanOrEqual(min);
    expect(sheet + html).not.toMatch(/https?:\/\//);
    for (const part of ["Button", "Field", "List", "Table", "Navigation", "Dialog", "Empty, failed, waiting"]) expect(sheet).toContain(`/* ${part}`);
  });
});

describe("who gets it", () => {
  test("whoever designs or builds a screen, in a run and before the first request; nobody else", () => {
    for (const role of ["designer", "builder"] as const) {
      expect(SLOP_FILES[role]).toEqual(expect.arrayContaining(["foundation.md", "foundation-icons.txt", "foundation-parts.html", "foundation-parts.css"]));
      expect(SYSTEM[role]).toContain("What the project has comes first, then this");
    }
    for (const role of ["planner", "architect", "qa", "security", "planCheck"] as const) expect(SLOP_FILES[role].filter((f) => f.startsWith("foundation"))).toEqual([]);
    expect(PRODUCT_SYSTEM.design).toContain('url("fonts/<file>")');
  });
});

describe("a font the code names", () => {
  const all = () => true;
  test("lands beside it with its license, once; one that is there stays as it is", () => {
    const d = temp();
    put(d, "src/style.css", css("./fonts/sora.woff2") + css("fonts/manrope.woff2?v=1") + css("fonts/unknown.woff2"));
    put(d, "src/fonts/manrope.woff2", "theirs");
    put(d, "src/app/layout.tsx", 'const f = localFont({ src: "./fonts/figtree.woff2" });');
    expect(bringFonts(d, ["src/style.css", "src/app/layout.tsx", "gone.css"], all).sort()).toEqual(["src/app/fonts/figtree-OFL.txt", "src/app/fonts/figtree.woff2", "src/fonts/sora-OFL.txt", "src/fonts/sora.woff2"]);
    expect(readFileSync(path.join(d, "src/fonts/sora.woff2")).equals(readFileSync(path.join(HOME, "fonts/sora.woff2")))).toBe(true);
    expect(readFileSync(path.join(d, "src/fonts/manrope.woff2"), "utf8")).toBe("theirs");
    expect(bringFonts(d, ["src/style.css"], all)).toEqual([]);
  });
  test("from the site's root it lies in the public folder, or beside the first page", () => {
    const d = temp();
    mkdirSync(path.join(d, "web/public"), { recursive: true });
    put(d, "web/src/a.css", css("/fonts/sora.woff2")); put(d, "site/index.html", ""); put(d, "site/css/a.css", css("/fonts/sora.woff2")); put(d, "a.css", css("/fonts/sora.woff2"));
    expect(bringFonts(d, ["web/src/a.css", "site/css/a.css", "a.css"], all).filter((f) => f.endsWith("woff2"))).toEqual(["web/public/fonts/sora.woff2", "site/fonts/sora.woff2"]);
  });
  test("never outside the project, where the agent may not write, or through a link", () => {
    const d = temp(), away = temp();
    put(d, "src/a.css", css("../../../x/sora.woff2") + css("../docs/sora.woff2") + css("away/sora.woff2") + css("fonts/figtree.woff2"));
    symlinkSync(away, path.join(d, "src/away"), "junction");
    expect(bringFonts(d, ["src/a.css"], (f) => f.startsWith("src/")).filter((f) => f.endsWith("woff2"))).toEqual(["src/fonts/figtree.woff2"]);
    expect(readdirSync(away)).toEqual([]);
    expect(existsSync(path.join(d, "docs"))).toBe(false);
  });
  test("in a run the Software Engineer names it, and the change holds the real file", async () => {
    const dir = await freshProject("found-run"), stub = stubAgents(), home = `${dir}-home`;
    const engine = new Engine({ dir, home, agents: { ...stub, builder: async (i) => { const out = await stub.builder(i); put(i.dir, "src/style.css", css("fonts/figtree.woff2")); return out; } } });
    const RINA = { person: "Rina", role: "Owner" } as const;
    let r = await engine.advance((await engine.submit(RINA, "Fix typo in the greeting label", "The greeting label has a typo that users notice.")).id);
    if (r.stage === "g1") { await engine.decideG1(r.id, RINA, "approve", ""); r = await engine.advance(r.id); }
    expect(r.stage).toBe("verified");
    const files = (await git(dir, "ls-tree", "-r", "--name-only", r.reviewSha!)).out;
    expect(files).toContain("src/fonts/figtree.woff2");
    expect(files).toContain("src/fonts/figtree-OFL.txt");
    expect(files).not.toContain("foundation");
    expect((await engine.since(r.id, { seq: 0 })).events.filter((e) => e.title.startsWith("Edited src/fonts"))).toEqual([]);
  });
});
