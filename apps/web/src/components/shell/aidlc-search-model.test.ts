import { describe, expect, it } from "vitest";
import type { AidlcSearchDto } from "@starterkit/shared/contracts/aidlc";
import { searchRows, searchable } from "./aidlc-search-model";
import { SEARCH_WORDS_EN } from "./aidlc-search-words";

const R = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b", P = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c", U = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5d";
const dto: AidlcSearchDto = {
  runs: [{ id: R, number: 12, title: "Show the due date", projectId: P, projectName: "Tasks app" }],
  projects: [{ id: P, name: "Tasks app" }],
  people: [{ id: U, name: "Owen", role: "Owner", projectId: P, projectName: "Tasks app", more: 2 }, { id: R, name: "Rina", role: "Requester", projectId: P, projectName: "Tasks app", more: 0 }],
};

describe("AI-DLC search rows (Q8, PRD bar rules)", () => {
  it("a run: its title over its project, no number printed; it opens the run page", () => {
    expect(searchRows(dto).runs).toEqual([{ key: `run:${R}`, title: "Show the due date", line: "Tasks app", href: `/aidlc/requests/${R}` }]);
  });
  it("a person: the name over '<role> in <project>', '+N more' when in several; it opens that project's members", () => {
    const [owen, rina] = searchRows(dto).people;
    expect(owen).toEqual({ key: `person:${U}`, title: "Owen", line: "Product Owner in Tasks app, +2 more", href: `/aidlc/projects/${P}?tab=members` });
    expect(rina!.line).toBe("Requester in Tasks app");
  });
  it("no row line holds a · chain or a #number", () => {
    const all = Object.values(searchRows(dto)).flat();
    for (const r of all) expect(`${r.title} ${r.line}`).not.toMatch(/·|#\d/);
  });
  it("asks the server only from 2 characters, trimmed, at most 80", () => {
    expect([searchable(" a "), searchable("ab"), searchable(` ${"x".repeat(90)} `)]).toEqual([null, "ab", "x".repeat(80)]);
  });
});

describe("AI-DLC search rows in the viewer's language (Q18b)", () => {
  it("a person's line takes the words the layout passed", () => {
    const words = { ...SEARCH_WORDS_EN, personIn: "{role} di {project}", more: ", +{n} lainnya", roles: { ...SEARCH_WORDS_EN.roles, Owner: "Pemilik Produk" } };
    expect(searchRows(dto, words).people[0]!.line).toBe("Pemilik Produk di Tasks app, +2 lainnya");
  });
});
