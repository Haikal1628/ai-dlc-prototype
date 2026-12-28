import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { en } from "./en";
import { id } from "./id";
import { GLOSSARY, KEPT, termPattern } from "./glossary";

/**
 * The Indonesian glossary (DEC-066 "Copy-guide mendapat bagian glosarium Indonesia"; PRD §12 "glosarium (G1, G2, Verified
 * PR, hasil QA, diparkir)"): one form per term, held by both catalogs.
 */
describe("Indonesian glossary", () => {
  it("holds the PRD's five help terms, in its order, and the terms Indonesian keeps in English", () => {
    expect(GLOSSARY.slice(0, 5).map((g) => g.en)).toEqual(["G1", "G2", "Verified PR", "QA's result", "paused"]);
    expect([...KEPT]).toEqual(["Triage", "Kill switch", "Request", "Project", "Agent", "Product Owner", "Admin"]);
  });
  it("the id catalog never uses a form the glossary avoids", () => {
    const bad = GLOSSARY.flatMap((g) => g.avoid.flatMap((a) =>
      Object.entries(id).filter(([, v]) => termPattern(a).test(v.replace(/\{\w+\}/g, ""))).map(([k, v]) => `${k}: "${a}" in "${v}" (use "${g.id}")`)));
    expect(bad).toEqual([]);
  });
  it("every term is used in both catalogs in its glossary form; the technical names of the PRD's list are said in plain words (U16, W7, plain-gates.test.ts)", () => {
    for (const g of GLOSSARY.filter((x) => !/^(G[12]|Verified PR|verdict)$/.test(x.en))) {
      expect(Object.values(en).some((v) => termPattern(g.en).test(v)), `en ${g.en}`).toBe(true);
      expect(Object.values(id).some((v) => termPattern(g.id).test(v)), `id ${g.id}`).toBe(true);
    }
  });
  it("a term matches as a word, case aside: putusan is not keputusan", () => {
    expect(termPattern("putusan").test("Putusan QA: PASS")).toBe(true);
    expect(termPattern("putusan").test("Keputusan atas run ini")).toBe(false);
    expect(termPattern("G1").test("G12")).toBe(false);
  });
});

/** The copy guide's section for /aidlc mirrors this file (DEC-066); a difference either way fails here. */
describe("the copy guide's Indonesian glossary", () => {
  const GUIDE = fileURLToPath(new URL("../../../../../../docs/standards/copy-guide.md", import.meta.url));
  const HEADING = "### Indonesian glossary (/aidlc)";
  const section = () => {
    const lines = readFileSync(GUIDE, "utf8").split(/\r?\n/);
    const at = lines.indexOf(HEADING);
    expect(at, `${HEADING} in docs/standards/copy-guide.md`).toBeGreaterThan(-1);
    const rest = lines.slice(at + 1);
    const end = rest.findIndex((l) => /^#{1,3} /.test(l));
    return end < 0 ? rest : rest.slice(0, end);
  };
  const cells = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim().replace(/^`|`$/g, ""));
  it("names glossary.ts as its source", () => {
    expect(section().join("\n")).toContain("apps/web/src/features/aidlc/i18n/glossary.ts");
  });
  it("its table holds the same terms, Indonesian forms, avoided forms and kept marks, in the same order", () => {
    const rows = section().filter((l) => l.trim().startsWith("|"));
    expect(cells(rows[0]!)).toEqual(["English", "Indonesian", "Avoid in Indonesian", "Kept in English"]);
    const table = rows.slice(2).map(cells).map(([en, id, avoid, kept]) => ({
      en, id, avoid: avoid ? avoid.split(/,\s*/) : [], ...(kept === "yes" ? { kept: true } : {}),
    }));
    expect(table).toEqual(GLOSSARY.map((g) => ({ en: g.en, id: g.id, avoid: [...g.avoid], ...(g.kept ? { kept: true } : {}) })));
  });
  it("has no long dash", () => {
    expect(section().join("\n")).not.toMatch(/\u2014|\u2013/);
  });
});
