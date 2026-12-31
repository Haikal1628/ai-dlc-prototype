import { describe, expect, it, setDefaultTimeout } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { git, head } from "../src/git";
import { DOC_CAP, DOC_CUT, PATCH_CAP, PATCH_CUT, PATCH_FILES, patchesOf } from "../src/patch";
import { freshProject } from "./helpers";

// Starting a program takes a tenth of a second or more on Windows, and some tests here start many: bun's own 5 s is too short.
setDefaultTimeout(60_000);

// PRD 0.59 (See the work): an edit event carries the file's real change, redacted and capped; stub-only, no agent runs.
const cfg = { lockedPaths: ["tests/acceptance"] };
async function changed(files: Record<string, string | Buffer>) {
  const dir = await freshProject("patch");
  const base = await head(dir);
  for (const [f, body] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    writeFileSync(path.join(dir, f), body);
  }
  await git(dir, "add", "-A");
  return { dir, base, list: Object.keys(files) };
}

// PRD 0.61: the document roles' own documents carry their full text (`doc`), the one exception to "no .aidlc/".
describe("the doc on an analyst role's edit event (PRD 0.61)", () => {
  it("is the role's own document in its own run folder, full text after the gate, redacted", async () => {
    const { dir, base, list } = await changed({ ".aidlc/runs/4/goal-baseline.md": "# Goal Baseline\n\n**Outcome:** export.\n\nsecret=JBSWY3DPEHPK3PXP\n" });
    const [p] = await patchesOf(dir, base, list, cfg, { runId: 4, actor: "Planner" });
    expect(p!.doc).toContain("**Outcome:** export.");
    expect(p!.doc).toContain("secret=[redacted]");
    expect(p!.doc).not.toContain("JBSWY3DPEHPK3PXP");
    expect(p!.patch).toBeUndefined();
  });
  it("is cut at 8,000 characters with the line that says where the rest is", async () => {
    const { dir, base, list } = await changed({ ".aidlc/runs/4/requirements.md": Array.from({ length: 900 }, (_, i) => `- need ${i}`).join("\n") });
    const [p] = await patchesOf(dir, base, list, cfg, { runId: 4, actor: "BusinessAnalyst" });
    expect(DOC_CAP).toBe(8000);
    expect(p!.doc!.endsWith(`\n${DOC_CUT}`)).toBe(true);
    expect(p!.doc!.length).toBeLessThanOrEqual(DOC_CAP + DOC_CUT.length + 1);
  });
  it("is never on another .aidlc file, another run's or another role's document, or code", async () => {
    const { dir, base, list } = await changed({
      ".aidlc/runs/4/tasks.md": "- [ ] A\n", ".aidlc/runs/4/notes.md": "x\n", ".aidlc/project.json": "{}\n",
      ".aidlc/runs/5/plan.md": "# Plan\n", ".aidlc/runs/4/design.md": "# Design\n", "src/date.js": "export const a = 1;\n",
    });
    const out = await patchesOf(dir, base, list, cfg, { runId: 4, actor: "Planner" });
    expect(out.every((x) => x.doc === undefined)).toBe(true);
    expect(out.find((x) => x.file === "src/date.js")!.patch).toContain("+export const a = 1;");
  });
  it("the Designer's sketch.svg is whole when it passes its check, else not shown; never cut (pesanan C4 a)", async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="none" stroke="#000"/></svg>';
    const ok = await changed({ ".aidlc/runs/4/sketch.svg": `${svg}\n`, ".aidlc/runs/4/design.md": "# Design\n" });
    const shown = await patchesOf(ok.dir, ok.base, ok.list, cfg, { runId: 4, actor: "Designer" });
    expect(shown.find((x) => x.file.endsWith("sketch.svg"))!.doc).toBe(svg);
    expect(shown.find((x) => x.file.endsWith("design.md"))!.doc).toBe("# Design\n");
    const bad = await changed({ ".aidlc/runs/4/sketch.svg": svg.replace("</svg>", "<script>x()</script></svg>") });
    const [hidden] = await patchesOf(bad.dir, bad.base, bad.list, cfg, { runId: 4, actor: "Designer" });
    expect([hidden!.doc, hidden!.patch]).toEqual([undefined, undefined]);
    const other = await patchesOf(ok.dir, ok.base, ok.list, cfg, { runId: 4, actor: "Planner" });
    expect(other.find((x) => x.file.endsWith("sketch.svg"))!.doc).toBeUndefined();
  });
});

describe("the patch on a Builder's edit event (PRD 0.59)", () => {
  it("is the file's unified diff against the base, redacted the way the log is", async () => {
    const { dir, base, list } = await changed({ "src/date.js": "export const fmt = 'DD MMM';\n// secret=JBSWY3DPEHPK3PXP\n" });
    const [p] = await patchesOf(dir, base, list, cfg);
    expect(p!.file).toBe("src/date.js");
    expect(p!.patch).toContain("+export const fmt = 'DD MMM';");
    expect(p!.patch).toContain("@@");
    expect(p!.patch).not.toContain("JBSWY3DPEHPK3PXP");
    expect(p!.patch).toContain("secret=[redacted]");
  });

  it("is cut at 4,000 characters with the line that says where the rest is", async () => {
    const { dir, base, list } = await changed({ "src/big.js": Array.from({ length: 400 }, (_, i) => `export const line${i} = ${i};`).join("\n") });
    const [p] = await patchesOf(dir, base, list, cfg);
    expect(PATCH_CAP).toBe(4000);
    expect(p!.patch!.endsWith(`\n${PATCH_CUT}`)).toBe(true);
    expect(p!.patch!.length).toBeLessThanOrEqual(PATCH_CAP + PATCH_CUT.length + 1);
    expect(PATCH_CUT).toBe("cut at 4,000 characters, the full change is in the branch");
  });

  it("has none for a binary file, a locked test, a run file or a secret-looking file: the name only", async () => {
    const { dir, base, list } = await changed({
      "src/logo.png": Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 1, 2, 3, 0, 255]),
      "tests/acceptance/date.test.js": "test('x', () => {});\n",
      ".aidlc/runs/1/notes.md": "x\n",
      ".env.local": "API_KEY=abc123\n",
      "config/server.pem": "-----BEGIN-----\n",
      "deploy/id_rsa": "x\n",
      "src/aws-credentials.json": "{}\n",
      "src/app-secret.ts": "export const k = 1;\n",
      "certs/a.key": "x\n",
      "certs/b.p12": "x\n",
      "certs/c.pfx": "x\n",
    });
    const out = await patchesOf(dir, base, list, cfg);
    expect(out.map((x) => x.file).sort()).toEqual([...list].sort());
    expect(out.every((x) => x.patch === undefined)).toBe(true);
  });

  it("goes on at most 20 files per gate step, in the gate's order; the rest keep their name only", async () => {
    const files = Object.fromEntries(Array.from({ length: 23 }, (_, i) => [`src/f${String(i).padStart(2, "0")}.js`, `export const v = ${i};\n`]));
    const { dir, base, list } = await changed(files);
    const out = await patchesOf(dir, base, list, cfg);
    expect(PATCH_FILES).toBe(20);
    expect(out.map((x) => x.file)).toEqual(list);
    expect(out.slice(0, 20).every((x) => typeof x.patch === "string")).toBe(true);
    expect(out.slice(20).every((x) => x.patch === undefined)).toBe(true);
  });
});
