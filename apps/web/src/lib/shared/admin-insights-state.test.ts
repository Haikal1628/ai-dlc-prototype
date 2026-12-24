import { describe, expect, it } from "vitest";
import { insightsState } from "./admin-insights-state";

describe("Insights URL state (Q9, Q10)", () => {
  it("has no kind (decision 34: no Practice; the API counts live and recorded runs); a kind in the URL changes nothing", () => {
    expect(insightsState(new URLSearchParams("kind=practice"))).toEqual(insightsState(new URLSearchParams()));
    expect(insightsState(new URLSearchParams())).not.toHaveProperty("kind");
  });
  it("an unknown range or project is the default", () => {
    expect(insightsState(new URLSearchParams("range=1y&project=x"))).toEqual({ projectId: null, range: "30d" });
    expect(insightsState(new URLSearchParams("range=7d")).range).toBe("7d");
  });
});
