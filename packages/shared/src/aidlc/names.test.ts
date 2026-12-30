import { describe, expect, it } from "vitest";
import { actorName, ACTOR_NAMES, withArticle } from "./names";
import { ACTORS, steps, newRun } from "./run";

/** Decision 19 (PRD §4.2): real-world job names for display; ids in code, events and data stay as they are. */
describe("display names", () => {
  it("every Actor id has a display name in English and Indonesian", () => {
    for (const a of ACTORS) {
      expect(ACTOR_NAMES[a].en.trim()).not.toBe("");
      expect(ACTOR_NAMES[a].id.trim()).not.toBe("");
    }
    expect(Object.keys(ACTOR_NAMES).sort()).toEqual([...ACTORS].sort());
  });
  it("uses the PRD's table", () => {
    expect(actorName("Planner")).toBe("System Analyst");
    expect(actorName("Planner", "id")).toBe("Analis Sistem");
    expect(actorName("Builder")).toBe("Software Engineer");
    expect(actorName("QA")).toBe("QA Engineer");
    expect(actorName("Owner")).toBe("Product Owner");
    expect(actorName("Approver")).toBe("Admin"); // decision 31 revised: the final approval seat is the Admin's
    expect(actorName("Admin")).toBe("Admin");
    expect(withArticle(actorName("Approver"))).toBe("an Admin");
    expect(withArticle(actorName("Owner"))).toBe("a Product Owner");
    expect(actorName("Orchestrator")).toBe("Orchestrator (system)");
    expect(actorName("Orchestrator", "id")).toBe("Orchestrator (sistem)");
  });
  it("the step list shows job names", () => {
    const labels = steps(newRun({ id: 1, title: "x", text: "y", requester: "Rina", at: 0 })).map((s) => s.label);
    expect(labels).toEqual(expect.arrayContaining(["System Analyst", "Software Engineer", "QA Engineer"]));
    expect(labels).not.toContain("Planner");
  });
});
