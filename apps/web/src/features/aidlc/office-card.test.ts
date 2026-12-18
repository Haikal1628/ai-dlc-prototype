import { describe, expect, it } from "vitest";
import { getT } from "./i18n";
import { officeCard } from "./office-card";
import type { OfficeScene } from "./office-model";

const scene = {
  chair: "owner",
  who: { owner: { place: "table", doing: "wait" }, builder: { place: "desk", doing: "work" }, qa: { place: "desk", doing: "idle" } },
} as unknown as OfficeScene;

describe("the 3D office's hover card and panel words (PRD 12.12.7)", () => {
  const t = getT("en");
  it("names the role, its status from the desk (with its counter), and the run it is on", () => {
    expect(officeCard(t, scene, "builder", { status: "Working · Task 2 of 5", run: "#3 Add a due date" }))
      .toEqual({ title: "Software Engineer", lines: ["Working · Task 2 of 5", "#3 Add a due date"] });
  });
  it("without a desk status, says where they are and what they do; a free agent is on no run", () => {
    expect(officeCard(t, scene, "qa", { run: "#3 Add a due date" })).toEqual({ title: "QA Engineer", lines: ["At their desk · free"] });
  });
  it("a person whose turn it is: the decision waits on them", () => {
    expect(officeCard(t, scene, "owner", { run: "#3 Add a due date" }).lines).toEqual(["At the round table · waiting", "#3 Add a due date", "Waiting on their decision"]);
    // Their desk in the 2D network may say "Done" (they sent the request): on their turn the office's own words win.
    expect(officeCard(t, scene, "owner", { status: "Done", run: "#3" }).lines[0]).toBe("At the round table · waiting");
  });
  it("the same words in Indonesian", () => {
    const id = officeCard(getT("id"), scene, "owner", { run: "#3" });
    expect(id.lines).toEqual(["Di meja bundar · menunggu", "#3", "Menunggu keputusannya"]);
  });
});
