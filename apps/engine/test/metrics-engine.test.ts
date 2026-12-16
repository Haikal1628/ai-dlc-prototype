import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { computeMetrics, METRICS_LABEL } from "@starterkit/shared/aidlc/metrics";
import type { Viewer } from "@starterkit/shared/aidlc/run";
import { Engine } from "../src/engine";
import { stubAgents } from "../src/stub";
import { freshProject } from "./helpers";

/** E5.4: the PRD 11.1 metrics from the engine's own event logs, per project and in total. */
setDefaultTimeout(120_000);
const RINA: Viewer = { person: "Rina", role: "Owner" };
const DIMAS: Viewer = { person: "Dimas", role: "Approver" };
const EKO: Viewer = { person: "Eko", role: "Approver" };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };

describe("engine: metrics from its event logs (E5.4)", () => {
  test("a merged run and a parked run: VDR, CVD, a blind review label, labelled as exploration", async () => {
    const dir = await freshProject("metrics");
    let clock = 1_800_000_000_000;
    const ok = new Engine({ dir, home: `${dir}-home`, agents: stubAgents({ qa: [{ verdict: "PASS" }] }), now: () => clock });
    const a = (await ok.submit(RINA, LIGHT.title, LIGHT.text)).id;
    expect((await ok.advance(a)).stage).toBe("verified");
    clock += 5 * 60_000;
    expect((await ok.decideG2(a, DIMAS, "approve", "Evidence read")).stage).toBe("merged");
    const reviewed = await ok.humanReview(a, EKO, { label: "qaMissed", blind: true, note: "The label is still wrong on the second screen." });
    await expect(ok.humanReview(a, RINA, { label: "confirmed", blind: true, note: "" })).rejects.toThrow(/Approver/);
    const evs = (await ok.logs("a"))[0]!.events;
    const judged = evs.find((e) => e.seq === evs.at(-1)!.review?.verdictSeq);
    expect(judged?.title).toBe("QA verdict: PASS");
    expect(reviewed.log.at(-1)?.title).toBe("Human review");
    await expect(ok.humanReview(a, EKO, { label: "confirmed", blind: true, note: "", verdictSeq: 1 })).rejects.toThrow(/not a QA verdict/);
    const again = await ok.humanReview(a, EKO, { label: "confirmed", blind: true, note: "", verdictSeq: judged!.seq });
    expect(again.log.at(-1)?.title).toBe("Human review");

    const dir2 = await freshProject("metrics-b");
    const bad = new Engine({ dir: dir2, home: `${dir2}-home`, agents: stubAgents({ qa: [{ verdict: "INCONCLUSIVE" }] }) });
    const b = (await bad.submit(RINA, LIGHT.title, LIGHT.text)).id;
    expect((await bad.advance(b)).stage).toBe("parked");

    const { total, byProject } = computeMetrics([...(await ok.logs("a")), ...(await bad.logs("b"))]);
    expect(total).toMatchObject({ label: METRICS_LABEL, runs: 2, settled: 2, delivered: 1, vdr: 0.5, costLowerBound: false });
    // Eko reviewed the same verdict twice: one review per (verdict, reviewer) counts, the latest (design ruling on 282ced2).
    expect(total.qa).toMatchObject({ passDefect: 0, passClean: 1, labelled: 1, falsePassRate: 0 });
    expect(total.humanWaitMinutesPerDelivery).toBeGreaterThanOrEqual(5);
    expect(byProject.b).toMatchObject({ delivered: 0, cvd: null });
    expect((await ok.logs("a"))[0]).toMatchObject({ project: "a", run: a, task: LIGHT.title });
  });
});
