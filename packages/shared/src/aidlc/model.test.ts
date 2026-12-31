import { describe, expect, it } from "vitest";
import { AGENT_MODEL, AGENT_MODELS, effortAt, EFFORTS, modelName, readAgentSettings } from "./model";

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

describe("model and effort per agent (PRD 19.7)", () => {
  it("the model in use is one of the list, and each has a name a person reads", () => {
    expect(AGENT_MODELS).toContain(AGENT_MODEL);
    expect(AGENT_MODELS.map(modelName)).toEqual(["Fable 5.2", "Opus 5.6", "Opus 5.5", "Sonnet 5.6", "Haiku 5.5"]);
  });
  it("a retry goes one step higher, to xhigh at most; xhigh and max stay", () => {
    expect(EFFORTS.map((e) => effortAt(e, 1))).toEqual([...EFFORTS]);
    expect(EFFORTS.map((e) => effortAt(e, 2))).toEqual(["medium", "high", "xhigh", "xhigh", "max"]);
    expect(effortAt("medium", 5)).toBe("high");
  });
  it("reads what was stored, and nothing at all when any of it is wrong", () => {
    const ok = { Builder: { model: "claude-sonnet-5-6", effort: "high" }, QA: { effort: "max" }, Planner: {} };
    expect(readAgentSettings(ok)).toEqual(ok);
    expect(readAgentSettings({})).toEqual({});
    for (const bad of [null, [], "x", { Owner: {} }, { Builder: null }, { Builder: { model: "opus" } }, { Builder: { effort: "ultra" } }, { Builder: { effort: "high", usd: 1 } }]) expect(readAgentSettings(bad)).toBeNull();
  });
});
