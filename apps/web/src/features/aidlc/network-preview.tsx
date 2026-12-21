"use client";
import type { Limit, Step, StepKey, StepState } from "@starterkit/shared/aidlc/run";
import { Panel } from "@starterkit/ui/ds";
import { networkOf, type Network } from "./network";
import { useT } from "./i18n/lang";
import { NetworkView } from "./components/network-view";
import { RunFlow } from "./components/run-flow";

/**
 * The network view's states for /aidlc/parts (PRD §12.10): today's flow building, at a CI retry, waiting on G2, on the
 * light path and parked, plus the decision 13 example with field desks, drawn by hand (the engine reports one Software
 * Engineer today, so no live run shows them). Fictional data; the Now sentences are the L1 line's words.
 */
const KEYS: StepKey[] = ["request", "triage", "planning", "g1", "building", "ci", "qa", "verified", "g2", "merge"];
const ACTOR: Partial<Record<StepKey, Step["actor"]>> = { request: "Owner", triage: "Orchestrator", planning: "Planner", g1: "Owner", building: "Builder", ci: "CI", qa: "QA", verified: "Orchestrator", g2: "Approver", merge: "Orchestrator" };
const flow = (at: StepKey, o: { stopped?: boolean; light?: boolean } = {}): Step[] => KEYS.map((key, i) => {
  const n = KEYS.indexOf(at);
  let state: StepState = i < n ? "done" : i === n ? (o.stopped ? "stopped" : "current") : "todo";
  if (o.light && (key === "planning" || key === "g1")) state = "skipped";
  return { key, label: key, actor: ACTOR[key]!, state };
});
const L = (ci: number, rework: number, replan: number, light = false): { ci: Limit; rework: Limit; replan: Limit } =>
  ({ ci: { used: ci, max: 2 }, rework: { used: rework, max: 2 }, replan: { used: replan, max: light ? 0 : 1 } });
const none = () => {};

/** Decision 13's example (the approved mockup): field desks, three of them not assigned on this run. */
const FIELDS: Network = {
  columns: [
    [{ id: "owner", role: "Owner", kind: "person", state: "done" }],
    [{ id: "ba", role: "BA", kind: "agent", state: "done" }, { id: "sa", role: "Planner", kind: "agent", state: "done", count: { kind: "replan", used: 0, max: 1 } }],
    [
      { id: "uiux", role: "UIUX", kind: "agent", state: "unassigned" }, { id: "fe", role: "Frontend", kind: "agent", state: "done" },
      { id: "be", role: "Backend", kind: "agent", state: "done", count: { kind: "rework", used: 1, max: 2 } },
      { id: "db", role: "Database", kind: "agent", state: "unassigned" }, { id: "devops", role: "DevOps", kind: "agent", state: "unassigned" },
    ],
    [
      { id: "ci", role: "CI", kind: "system", state: "working", from: "be", count: { kind: "ci", used: 1, max: 2 } },
      { id: "qa", role: "QA", kind: "agent", state: "todo" }, { id: "verified", role: "Verified", kind: "result", state: "todo" },
      { id: "approver", role: "Approver", kind: "person", state: "todo" },
    ],
  ],
};

function Case({ title, network, now, parked = 0, initial }: { title: string; network: Network; now: string; parked?: number; initial?: string }) {
  return <Panel title={title}><NetworkView network={network} now={now} cost={{ spentUsd: 0.18, capUsd: 1 }} parked={parked} initial={initial} onSeeWork={none} onOpenDecision={none} /></Panel>;
}

/** `parkedWhat`: what stopped the parked run, already in the viewer's words (`failureWords`). */
export function NetworkSections({ parkedWhat }: { parkedWhat: string }) {
  const t = useT();
  const a = t.actor;
  return (
    <>
      <Panel title="Network view: run detail, CI retry (toggle Stepper | Network)">
        <RunFlow title="Add a date filter to the shipping report" runRef="RUN-142" project="Contoh Logistik" light={false} initial="network"
          now={`${t("line.ci")} ${t("net.count.ci", { used: 1, max: 2 })}.`} steps={flow("ci")} limits={L(1, 1, 0)} cost={{ spentUsd: 0.18, capUsd: 1 }} parked={0}
          details={{ ci: { last: "CI round 1 failed on the date validation test." }, builder: { last: "Fixed the date validation; 2 files changed." } }} onSeeWork={none} onOpenDecision={none} />
      </Panel>
      <Case title="Network: building (full path)" network={networkOf(flow("building"), L(0, 0, 0))} now={t("line.building", { actor: a("Builder") })} />
      <Case title="Network: waiting on G2, seen by someone who does not decide" network={networkOf(flow("g2"), L(1, 0, 0))} now={t("line.verified", { actor: a("Approver") })} />
      <Case title="Network: light path, building" network={networkOf(flow("building", { light: true }), L(0, 0, 0, true))} now={t("line.building", { actor: a("Builder") })} />
      <Case title="Network: parked at QA, limits used, seen by the Tech Lead who decides" network={networkOf(flow("qa", { stopped: true }), L(2, 2, 1), { decides: "Approver", mine: true })} parked={1} initial="qa"
        now={t("line.parked", { what: parkedWhat, who: t("line.waitA", { actor: a("Approver") }) })} />
      <Case title="Network: example of decision 13, desks per field (the engine reports one Software Engineer today)" network={FIELDS}
        now={`${t("line.ci")} ${t("net.count.ci", { used: 1, max: 2 })}.`} />
    </>
  );
}
