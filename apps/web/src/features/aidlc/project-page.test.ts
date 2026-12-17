import { describe, expect, it } from "vitest";
import { STAGES } from "@starterkit/shared/aidlc/run";
import { BOARD, projectTab, projectView } from "./project-page";

describe("the project page (PRD 12.4 Project)", () => {
  it("the board's seven columns follow the pipeline, and a run still under way sits in exactly one of them", () => {
    expect(BOARD.map((c) => c.id)).toEqual(["triage", "planner", "g1", "build", "qa", "g2", "parked"]);
    const ended = ["merged", "rejected", "killed"];
    for (const s of STAGES.filter((x) => !ended.includes(x))) expect(BOARD.filter((c) => (c.stages as readonly string[]).includes(s)).map((c) => c.id)).toHaveLength(1);
    for (const s of ended) expect(BOARD.some((c) => (c.stages as readonly string[]).includes(s))).toBe(false);
    expect(BOARD.find((c) => c.id === "build")!.stages).toEqual(["building", "ci"]);
  });
  it("the tab and the Table or Board choice come from the URL; anything else is the default", () => {
    expect(projectTab(null)).toBe("runs");
    expect(projectTab("members")).toBe("members");
    expect(projectTab("settings")).toBe("settings");
    expect(projectTab("nonsense")).toBe("runs");
    expect(projectTab("settings", false)).toBe("runs");
    expect(projectView(null)).toBe("table");
    expect(projectView("board")).toBe("board");
    expect(projectView("x")).toBe("table");
  });
});
