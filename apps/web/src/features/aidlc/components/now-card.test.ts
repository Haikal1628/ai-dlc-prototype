import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import { both } from "./render.test-util";

const T0 = Date.parse("2026-12-23T14:00:00.000Z");
const live = vi.hoisted(() => ({ blocks: [] as { seq: number; at: string; actor: string; block: string }[], error: null as Error | null, retry: () => {} }));
vi.mock("../use-live-activity", () => ({ useLiveActivity: () => live }));
const { default: NowCard } = await import("./now-card");
const card = (now: number) => both(h(NowCard, { space: "s", id: "r", actor: "Designer", startedAt: T0, now, onSeeWork: () => {} }));
const at = (s: number) => new Date(T0 + s * 1000).toISOString();

describe("Working now on the request page", () => {
  it("says who, what and which file in plain words, with the lines being typed, in both languages", () => {
    live.blocks = [{ seq: 1, at: at(1), actor: "Designer", block: "Writing docs/design.md\n+ # <b>Bali</b>" }];
    const { en, id } = card(T0 + 5000);
    expect(en).toContain("UI/UX Designer is writing design.md");
    expect(en).toContain('title="docs/design.md"');
    expect(en).toContain("&lt;b&gt;Bali");
    expect(id).toContain("sedang menulis design.md");
  });
  it("before the first block it says the agent is getting started; a long quiet says so", () => {
    live.blocks = [];
    expect(card(T0 + 5000).en).toContain("is getting started");
    live.blocks = [{ seq: 1, at: at(1), actor: "Designer", block: "Thinking" }];
    expect(card(T0 + 200_000).en).toContain("Nothing new for 3 min. The agent is still on this step.");
  });
  it("a failed read says so and offers to try again", () => {
    live.error = new Error("x");
    expect(card(T0 + 5000).en).toContain("Try again");
    live.error = null;
  });
});
