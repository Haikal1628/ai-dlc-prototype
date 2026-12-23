import { describe, expect, it } from "vitest";
import { nowOf, stepStartedAt } from "./now-model";

const T0 = Date.parse("2026-12-23T14:00:00.000Z");
const b = (seq: number, block: string, s = seq, actor = "Designer") => ({ seq, at: new Date(T0 + s * 1000).toISOString(), actor, block });

describe("what the agent does this moment", () => {
  it("a file typed over several blocks is one thing: since its first block, with its newest lines", () => {
    const now = nowOf([b(1, "Reading a.md"), b(2, "  ⎿ Read 3 lines"), b(3, "Thinking"), b(4, "Writing docs/design.md\n+ one\n+ two"), b(9, "Writing docs/design.md (from line 3)\n+ three\n+ \n+ four\n+ five\n+ six")], "Designer", T0);
    expect(now).toEqual({ doing: "writing", file: "docs/design.md", since: T0 + 4000, lines: ["+ two", "+ three", "+ four", "+ five", "+ six"] });
  });
  it("a tool's answer keeps what it answers; a read shows no lines", () => {
    expect(nowOf([b(1, "Reading a.md"), b(2, "  ⎿ Read 3 lines")], "Designer", T0)).toEqual({ doing: "reading", file: "a.md", since: T0 + 1000, lines: [] });
  });
  it("nothing of this step yet is null: another agent's blocks and an earlier attempt's never count", () => {
    expect(nowOf([], "Designer", T0)).toBeNull();
    expect(nowOf([b(1, "Reading a.md", 1, "Planner")], "Designer", T0)).toBeNull();
    expect(nowOf([b(1, "Handing in the answer")], "Designer", T0 + 5000)).toBeNull();
  });
  it("the step began at the log's last Step started", () => {
    expect(stepStartedAt([{ title: "Step started", at: 1 }, { title: "Gate refused", at: 2 }, { title: "Step started", at: 3 }, { title: "Edited a", at: 4 }])).toBe(3);
    expect(stepStartedAt([])).toBe(0);
  });
});
