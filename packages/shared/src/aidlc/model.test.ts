import { describe, expect, it } from "vitest";
import { AGENT_MODEL, modelName } from "./model";

describe("the agents' model (PRD 0.89, §10 point 3)", () => {
  it("is Opus 5.5 by its full id, so the model is pinned and an alias can't move it", () => {
    expect(AGENT_MODEL).toBe("claude-opus-5-5");
  });

  it("reads as the family and version a person knows; an id it can't read stays as it is", () => {
    expect(modelName(AGENT_MODEL)).toBe("Opus 5.5");
    expect(modelName("claude-sonnet-5-6")).toBe("Sonnet 5.6");
    expect(modelName("claude-haiku-5-5")).toBe("Haiku 5.5");
    expect(modelName("claude-opus-5-5-20261201")).toBe("claude-opus-5-5-20261201");
    expect(modelName("gpt-x")).toBe("gpt-x");
  });
});
