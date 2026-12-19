import { describe, expect, it } from "vitest";
import { AGENT_MODEL } from "./model";

describe("the agents' model (PRD 0.89, §10 point 3)", () => {
  it("is Opus 5.5 by its full id, so the model is pinned and an alias can't move it", () => {
    expect(AGENT_MODEL).toBe("claude-opus-5-5");
  });
});
