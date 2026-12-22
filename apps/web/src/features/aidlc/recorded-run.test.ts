import { describe, expect, it } from "vitest";
import { buildReady, ciResult, decideG1, designReady, effectApplied, intakeDone, newRun, planReady, qaResult, reviewReady, triaged, type Viewer } from "@starterkit/shared/aidlc/run";
import { toEvents } from "@starterkit/shared/aidlc/events";
import { flowRows, kpis } from "./detail-model";
import { filesOf } from "./files-model";

const M = { cost: 0.01, ms: 1000 };
const PO: Viewer = { person: "rina", role: "Owner" };
const planning = () => triaged(intakeDone(newRun({ id: 7, title: "Add a date filter", text: "New filter", requester: "rina", at: 0 }), 1), 2);
const g1 = () => reviewReady(planReady(planning(), 3, M), 4, M);
const building = () => designReady(effectApplied(decideG1(g1(), PO, "approve", "", 5)!, { kind: "lock", sha: "a".repeat(40) }, 6), 7, M);
const ci = () => buildReady(building(), 8, M);

describe("the check's result is the run's own, whatever part of its events is here", () => {
  it("the newest page is missing: the tile, the checks row and the Files tab say passed, as the run does", () => {
    const failed = ciResult(ci(), false, 9, 100), run = qaResult(ciResult(buildReady(failed, 10, M), true, 11, 100), "FAIL", 12, M), again = qaResult(ciResult(buildReady(run, 13, M), true, 14, 100), "PASS", 15, M);
    const part = toEvents(again).slice(0, failed.log.length);
    expect(part.at(-1)!.title).not.toBe("CI green");
    expect(kpis(again, part, 99).checks.code).toBe("passed");
    const row = (k: string) => flowRows(again, part, () => undefined, 99).find((r) => r.key === k)!;
    expect(row("checks").outcome).toMatchObject({ passed: true });
    expect(row("qa").outcome).toMatchObject({ verdict: "PASS" });
    expect(filesOf(again, part).items.checks.mark).toBe("passed");
    expect(filesOf(again, part).items.review.mark).toBe("passed");
  });
});
