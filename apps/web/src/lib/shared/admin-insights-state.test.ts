import { describe, expect, it } from "vitest";
import { insightsState } from "./admin-insights-state";

describe("Insights URL state (Q9, Q10)", () => {
  it("reads live runs only (decision 34: no Practice); a kind in the URL changes nothing", () => {
    expect(insightsState(new URLSearchParams()).kind).toBe("live");
    expect(insightsState(new URLSearchParams("kind=practice")).kind).toBe("live");
  });
  it("an unknown range or project is the default", () => {
    expect(insightsState(new URLSearchParams("range=1y&project=x"))).toEqual({ projectId: null, range: "30d", kind: "live" });
    expect(insightsState(new URLSearchParams("range=7d")).range).toBe("7d");
  });
});
