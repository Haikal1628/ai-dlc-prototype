import { describe, expect, it } from "vitest";
import { KEPT_PROBLEMS, keptOf, keptText, type KeptProblem } from "./kept-problems";

describe("why a project's folder or its parts failed, kept as a sentence", () => {
  it("each sentence reads back to its own key and values", () => {
    const vars = { name: "tasks-app", app: "New Order", detail: "repository 'https://github.com/a/b.git' not found" };
    for (const key of Object.keys(KEPT_PROBLEMS) as KeptProblem[]) {
      const holes = [...KEPT_PROBLEMS[key].matchAll(/\{(\w+)\}/g)].map((m) => m[1] as keyof typeof vars);
      expect(keptOf(keptText(key, vars)), key).toEqual({ key, vars: Object.fromEntries(holes.map((v) => [v, vars[v]])) });
    }
  });
  it("any other text is nobody's", () => {
    expect(keptOf("Something git said")).toBeNull();
  });
});
