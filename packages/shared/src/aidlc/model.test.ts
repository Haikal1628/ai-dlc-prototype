import { describe, expect, it } from "vitest";
import { AGENT_MODEL, DEFAULT_SETTING, EFFORTS, effortOfStep, effortOnTry, MODEL_IDS, modelName, PRESETS, readAgentSettings } from "./model";
import { TEAM } from "./org-policy";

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

describe("each agent's model and effort (PRD 19.7)", () => {
  it("a retry climbs one level and stops at xhigh; what a person set to max stays max (M-4)", () => {
    expect(EFFORTS.map((e) => effortOnTry(e, 1))).toEqual([...EFFORTS]);
    expect(EFFORTS.map((e) => effortOnTry(e, 2))).toEqual(["medium", "high", "xhigh", "xhigh", "max"]);
    expect(effortOnTry("medium", 5)).toBe("high");
  });
  it("a step's own effort moves with the setting: medium leaves it, a small low step stays low, only max reaches max", () => {
    for (const own of EFFORTS.slice(0, 3)) expect(effortOfStep(own, "medium")).toBe(own);
    expect(EFFORTS.map((e) => effortOfStep("high", e))).toEqual(["medium", "high", "xhigh", "xhigh", "max"]);
    expect(EFFORTS.map((e) => effortOfStep("low", e))).toEqual(Array(5).fill("low"));
    expect(effortOfStep("medium", "low")).toBe("low");
  });
  it("every preset sets all six agents to a model of the list; Balanced is as before any setting, and no preset weakens QA or Security", () => {
    for (const p of Object.values(PRESETS)) {
      expect(Object.keys(p).sort()).toEqual([...TEAM].sort());
      for (const s of Object.values(p)) expect([MODEL_IDS.includes(s.model), EFFORTS.includes(s.effort)]).toEqual([true, true]);
      for (const a of ["QA", "Security"] as const) expect([p[a].model, EFFORTS.indexOf(p[a].effort) >= EFFORTS.indexOf("medium")]).toEqual([AGENT_MODEL, true]);
    }
    expect(Object.values(PRESETS.balanced)).toEqual(Array(6).fill(DEFAULT_SETTING));
  });
  it("reads what was stored, and nothing at all when any of it is wrong", () => {
    const ok = { Builder: { model: "claude-sonnet-5-6", effort: "high" }, QA: { model: "claude-opus-5-5", effort: "max" } };
    expect(readAgentSettings(ok)).toEqual(ok as never);
    expect(readAgentSettings({})).toEqual({});
    const full = { model: "claude-opus-5-5", effort: "high" };
    for (const bad of [null, [], "x", { Owner: full }, { Builder: null }, { Builder: {} }, { Builder: { effort: "high" } }, { Builder: { ...full, model: "opus" } }, { Builder: { ...full, effort: "ultra" } }, { Builder: { ...full, usd: 1 } }]) expect(readAgentSettings(bad)).toBeNull();
  });
});
