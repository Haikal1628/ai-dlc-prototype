import { describe, expect, it } from "vitest";
import { en } from "./en";
import { id } from "./id";
import { GLOSSARY, KEPT, termPattern } from "./glossary";

/**
 * The Indonesian glossary (DEC-066 "Copy-guide mendapat bagian glosarium Indonesia"; PRD §12 "glosarium (G1, G2, Verified
 * PR, verdict, diparkir)"): one form per term, held by both catalogs.
 */
describe("Indonesian glossary", () => {
  it("holds the PRD's five help terms, in its order, and the terms Indonesian keeps in English", () => {
    expect(GLOSSARY.slice(0, 5).map((g) => g.en)).toEqual(["G1", "G2", "Verified PR", "verdict", "parked"]);
    expect([...KEPT]).toEqual(["Triage", "Kill switch"]);
  });
  it("the id catalog never uses a form the glossary avoids", () => {
    const bad = GLOSSARY.flatMap((g) => g.avoid.flatMap((a) =>
      Object.entries(id).filter(([, v]) => termPattern(a).test(v)).map(([k, v]) => `${k}: "${a}" in "${v}" (use "${g.id}")`)));
    expect(bad).toEqual([]);
  });
  it("every term is used in both catalogs in its glossary form", () => {
    for (const g of GLOSSARY) {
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
