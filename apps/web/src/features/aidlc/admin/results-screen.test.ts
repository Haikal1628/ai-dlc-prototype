import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import type { AdminResultsDto } from "@starterkit/shared/contracts/aidlc-admin";
import { both } from "../components/render.test-util";
import { AdminResultsScreen, BY_PROJECT_HEADS } from "./results-screen";

const total: AdminResultsDto["total"] = {
  runs: 12, settled: 10, delivered: 10, cost: 200, costLowerBound: false, cvd: 20, approved: { asIs: 6, oneRound: 7 },
  pass3: { tasks: 0, passed: 0, triesPassed: 0 }, falsePass: { missed: 0, labelled: 3 }, waitMinutes: 12,
};
const data: AdminResultsDto = {
  range: "30d", from: "2026-11-28T00:00:00.000Z", capped: false, cap: 2000, projects: [{ id: "p1", name: "Tasks app" }], total,
  byProject: [{ ...total, projectId: "p1", name: "Tasks app", waitLongest: null }], livePilot: { runs: 12, settled: 10, delivered: 10 },
};
vi.mock("next/navigation", () => ({ usePathname: () => "/aidlc/admin/metrics", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("./use-admin-insights", () => ({ useAdminResults: () => ({ data, error: null, isFetching: false, isPlaceholderData: false, refetch: vi.fn() }) }));

// P11: the goals decided on 19 Dec 2026 stand under the numbers they are about.
describe("Results shows the goals of the trial", () => {
  const { en, id } = both(h(AdminResultsScreen));
  const line = (out: string, key: string) => out.match(new RegExp(`<li data-slot="goal-${key}".*?</li>`, "s"))?.[0] ?? "";
  it("each goal has its line: what it is, a word for where it stands, the number wanted and the range's own", () => {
    expect(en).toContain("Goals of the trial");
    expect(line(en, "asIs")).toMatch(/Approved as it is.*text-healthy-ink.*Reached.*At least 6 of 10.*In this range: 6 of 10\./s);
    expect(line(en, "cost")).toMatch(/text-degraded-ink.*Not reached.*\$13 at most.*\$20\.00/s);
    expect(line(en, "missed")).toMatch(/text-fg-3.*Too early to tell/s);
    expect(line(en, "wait")).toContain("Goal not set yet");
  });
  it("no card says a goal that was set isn't", () => {
    expect(en.match(/Goal not set yet/g)).toHaveLength(1);
  });
  it("and in Indonesian", () => {
    expect(line(id, "asIs")).toMatch(/Disetujui apa adanya.*Tercapai.*Minimal 6 dari 10/s);
    expect(line(id, "cost")).toContain("Belum tercapai");
  });
});

// U5 (PRD l.759) on Insights / Results' By project table: fixed columns, numbers right-aligned.
describe("Results' By project table (U5)", () => {
  it("every column but the project has a fixed width; made, cost and wait are right-aligned", () => {
    expect(BY_PROJECT_HEADS.filter((c) => !/(?<![\w-])w-\d+\b/.test(c.className)).map((c) => c.key)).toEqual(["project"]);
    expect(BY_PROJECT_HEADS.filter((c) => /\btext-right\b/.test(c.className)).map((c) => c.key)).toEqual(["made", "cost", "wait", "view"]);
  });
});
